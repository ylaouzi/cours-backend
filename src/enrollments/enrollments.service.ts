import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { paginated } from '../common/dto/paginated-result';
import { ProgressService } from '../progress/progress.service';
import { QueryEnrollmentsDto } from './dto/query-enrollments.dto';

/** Card shown on "My courses" — enough to render without a second request. */
const enrolledCourseSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  difficulty: true,
  status: true,
  coverUrl: true,
  category: { select: { id: true, name: true, slug: true } },
  admin: { select: { id: true, name: true } },
} satisfies Prisma.CourseSelect;

@Injectable()
export class EnrollmentsService {
  constructor(
    private prisma: PrismaService,
    private progress: ProgressService,
  ) {}

  async enroll(userId: string, courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, status: true, title: true },
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found`);
    }

    // You can keep learning an archived course you already joined, but you
    // cannot join one — and a DRAFT is not a course yet.
    if (course.status !== CourseStatus.PUBLISHED) {
      throw new BadRequestException(
        `"${course.title}" is not open for enrollment (status: ${course.status})`,
      );
    }

    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('You are already enrolled in this course');
    }

    await this.prisma.enrollment.create({ data: { userId, courseId } });

    // Lesson progress survives un-enrolling, so someone rejoining a course
    // comes back to the percentage they left at rather than to zero.
    await this.progress.recomputeEnrollment(userId, courseId);

    return this.findOneRaw(userId, courseId);
  }

  async unenroll(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true },
    });

    if (!enrollment) {
      throw new NotFoundException('You are not enrolled in this course');
    }

    await this.prisma.enrollment.delete({ where: { id: enrollment.id } });

    return {
      courseId,
      unenrolled: true,
      // Deliberate: LessonProgress and QuizAttempt are keyed on the user, not
      // the enrollment, so re-enrolling resumes instead of starting over.
      progressRetained: true,
    };
  }

  async listMine(userId: string, query: QueryEnrollmentsDto) {
    const where: Prisma.EnrollmentWhereInput = {
      userId,
      ...(query.status && { status: query.status }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.enrollment.findMany({
        where,
        select: {
          id: true,
          status: true,
          progressPct: true,
          enrolledAt: true,
          completedAt: true,
          lastLessonId: true,
          course: { select: enrolledCourseSelect },
        },
        orderBy: [{ completedAt: 'asc' }, { enrolledAt: 'desc' }],
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.enrollment.count({ where }),
    ]);

    return paginated(items, total, query.page, query.limit);
  }

  /**
   * The player payload: the curriculum with per-item progress, locks and quiz
   * results merged in. Lesson bodies are NOT here — the content pane fetches
   * one lesson at a time through GET /lessons/:id.
   */
  async playerPayload(userId: string, courseId: string) {
    const enrollment = await this.assertEnrolled(userId, courseId);

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: enrolledCourseSelect,
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found`);
    }

    const snapshot = await this.progress.snapshot(userId, courseId);

    // The snapshot carries completion and locking but not presentation detail.
    // One flat query fills in what the sidebar needs to draw each row.
    const lessons = await this.prisma.lesson.findMany({
      where: { module: { courseId } },
      select: { id: true, contentType: true, durationMin: true },
    });

    const lessonMeta = new Map(
      lessons.map((l) => [
        l.id,
        { contentType: l.contentType, durationMin: l.durationMin },
      ]),
    );

    return {
      course,
      enrollment: {
        id: enrollment.id,
        status: enrollment.status,
        progressPct: snapshot.progressPct,
        enrolledAt: enrollment.enrolledAt,
        completedAt: enrollment.completedAt,
        lastLessonId: enrollment.lastLessonId,
      },
      progress: {
        units: snapshot.units,
        done: snapshot.done,
        progressPct: snapshot.progressPct,
        isComplete: snapshot.isComplete,
        allModulesCompleted: snapshot.allModulesCompleted,
        nextUp: snapshot.nextUp,
      },
      modules: snapshot.modules.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => ({ ...l, ...lessonMeta.get(l.id) })),
      })),
      finalQuiz: snapshot.finalQuiz,
    };
  }

  /** Shared gate: everything under /me/enrollments and /lessons needs it. */
  async assertEnrolled(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: {
        id: true,
        status: true,
        progressPct: true,
        enrolledAt: true,
        completedAt: true,
        lastLessonId: true,
      },
    });

    if (!enrollment) {
      throw new ForbiddenException('You are not enrolled in this course');
    }

    return enrollment;
  }

  private findOneRaw(userId: string, courseId: string) {
    return this.prisma.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId, courseId } },
      select: {
        id: true,
        status: true,
        progressPct: true,
        enrolledAt: true,
        completedAt: true,
        lastLessonId: true,
        course: { select: enrolledCourseSelect },
      },
    });
  }
}
