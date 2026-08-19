import { Injectable, NotFoundException } from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { paginated } from '../common/dto/paginated-result';
import {
  publicCourseCardSelect,
  publicCourseDetailSelect,
} from './course-public-select';
import { CatalogSort, QueryCoursesDto } from './dto/query-courses.dto';

const ORDER_BY: Record<CatalogSort, Prisma.CourseOrderByWithRelationInput> = {
  newest: { publishedAt: 'desc' },
  title: { title: 'asc' },
  popular: { enrollments: { _count: 'desc' } },
};

@Injectable()
export class CoursesService {
  constructor(private prisma: PrismaService) {}

  async list(query: QueryCoursesDto, viewerId?: string) {
    const where: Prisma.CourseWhereInput = {
      // ARCHIVED and DRAFT never appear in the catalog.
      status: CourseStatus.PUBLISHED,
      ...(query.difficulty && { difficulty: query.difficulty }),
      ...(query.categoryId && { categoryId: query.categoryId }),
      ...(query.category && { category: { slug: query.category } }),
      ...(query.q && {
        OR: [
          { title: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.course.findMany({
        where,
        select: publicCourseCardSelect,
        orderBy: [ORDER_BY[query.sort], { id: 'asc' }],
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.course.count({ where }),
    ]);

    const enrolledIds = await this.enrolledCourseIds(
      viewerId,
      rows.map((r) => r.id),
    );

    const items = rows.map(({ modules, _count, ...course }) => ({
      ...course,
      lessonCount: modules.reduce((n, m) => n + m.lessons.length, 0),
      moduleCount: _count.modules,
      totalDurationMin: sumDurations(modules),
      enrollmentCount: _count.enrollments,
      // undefined for anonymous visitors, so the client can tell
      // "not enrolled" apart from "not signed in".
      enrolled: viewerId ? enrolledIds.has(course.id) : undefined,
    }));

    return paginated(items, total, query.page, query.limit);
  }

  async findOne(idOrSlug: string, viewerId?: string) {
    const course = await this.prisma.course.findFirst({
      where: isUuid(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug },
      select: publicCourseDetailSelect,
    });

    if (!course) {
      throw new NotFoundException(`Course "${idOrSlug}" not found`);
    }

    const myEnrollment = viewerId
      ? await this.prisma.enrollment.findUnique({
          where: { userId_courseId: { userId: viewerId, courseId: course.id } },
          select: {
            id: true,
            status: true,
            progressPct: true,
            enrolledAt: true,
            completedAt: true,
            lastLessonId: true,
          },
        })
      : null;

    // A course archived after someone enrolled must stay reachable for them,
    // otherwise every link from their dashboard 404s. DRAFT is never visible:
    // it has never had learners.
    const visible =
      course.status === CourseStatus.PUBLISHED ||
      (course.status === CourseStatus.ARCHIVED && myEnrollment !== null);

    if (!visible) {
      throw new NotFoundException(`Course "${idOrSlug}" not found`);
    }

    const { modules, _count, ...rest } = course;

    return {
      ...rest,
      modules: modules.map((m) => ({
        id: m.id,
        title: m.title,
        position: m.position,
        lessons: m.lessons,
        lessonCount: m.lessons.length,
        durationMin: m.lessons.reduce((n, l) => n + (l.durationMin ?? 0), 0),
        quiz: m.quiz
          ? {
              id: m.quiz.id,
              passScore: m.quiz.passScore,
              questionCount: m.quiz._count.questions,
            }
          : null,
      })),
      finalQuiz: course.finalQuiz
        ? {
            id: course.finalQuiz.id,
            passScore: course.finalQuiz.passScore,
            questionCount: course.finalQuiz._count.questions,
          }
        : null,
      moduleCount: modules.length,
      lessonCount: modules.reduce((n, m) => n + m.lessons.length, 0),
      totalDurationMin: sumDurations(modules),
      enrollmentCount: _count.enrollments,
      myEnrollment,
    };
  }

  private async enrolledCourseIds(
    viewerId: string | undefined,
    courseIds: string[],
  ): Promise<Set<string>> {
    if (!viewerId || courseIds.length === 0) return new Set();

    const rows = await this.prisma.enrollment.findMany({
      where: { userId: viewerId, courseId: { in: courseIds } },
      select: { courseId: true },
    });

    return new Set(rows.map((r) => r.courseId));
  }
}

function sumDurations(
  modules: { lessons: { durationMin: number | null }[] }[],
): number {
  return modules.reduce(
    (total, m) =>
      total + m.lessons.reduce((n, l) => n + (l.durationMin ?? 0), 0),
    0,
  );
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
