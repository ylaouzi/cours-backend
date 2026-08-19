import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { paginated } from '../../common/dto/paginated-result';
import { uniqueSlug } from '../../common/utils/slugify';
import { checkQuestions } from '../../common/validation/question-rules';
import {
  adminCourseListSelect,
  adminCourseTreeSelect,
  publishCheckSelect,
} from './course-select';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { QueryAdminCoursesDto } from './dto/query-admin-courses.dto';

@Injectable()
export class AdminCoursesService {
  constructor(private prisma: PrismaService) {}

  async list(query: QueryAdminCoursesDto, callerId: string) {
    const where: Prisma.CourseWhereInput = {
      ...(query.status && { status: query.status }),
      ...(query.difficulty && { difficulty: query.difficulty }),
      ...(query.categoryId && { categoryId: query.categoryId }),
      ...(query.mine && { adminId: callerId }),
      ...(query.q && {
        OR: [
          { title: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.course.findMany({
        where,
        select: adminCourseListSelect,
        orderBy: { [query.sortBy]: query.sortDir },
        skip: query.skip,
        take: query.limit,
      }),
      this.prisma.course.count({ where }),
    ]);

    return paginated(items, total, query.page, query.limit);
  }

  async findOne(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      select: adminCourseTreeSelect,
    });

    if (!course) {
      throw new NotFoundException(`Course ${id} not found`);
    }

    return course;
  }

  async create(adminId: string, dto: CreateCourseDto) {
    const slug = await this.resolveSlug(dto.slug ?? dto.title);

    return this.prisma.course.create({
      data: {
        title: dto.title,
        slug,
        description: dto.description,
        difficulty: dto.difficulty,
        coverUrl: dto.coverUrl,
        categoryId: dto.categoryId,
        adminId,
        // status defaults to DRAFT; publishing goes through setStatus()
      },
      select: adminCourseTreeSelect,
    });
  }

  async update(id: string, dto: UpdateCourseDto) {
    await this.ensureExists(id);

    // A slug is a public URL. It only changes when explicitly asked for,
    // never as a side effect of renaming the course.
    const slug =
      dto.slug !== undefined ? await this.resolveSlug(dto.slug, id) : undefined;

    return this.prisma.course.update({
      where: { id },
      data: {
        title: dto.title,
        description: dto.description,
        difficulty: dto.difficulty,
        coverUrl: dto.coverUrl,
        categoryId: dto.categoryId,
        ...(slug !== undefined && { slug }),
      },
      select: adminCourseTreeSelect,
    });
  }

  async remove(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      select: { id: true, _count: { select: { enrollments: true } } },
    });

    if (!course) {
      throw new NotFoundException(`Course ${id} not found`);
    }

    // Enrollment has no cascade from Course by design: learner history should
    // not disappear because someone tidied the catalog.
    if (course._count.enrollments > 0) {
      throw new ConflictException(
        `This course has ${course._count.enrollments} enrolled learner(s) and cannot be deleted. Set its status to ARCHIVED instead.`,
      );
    }

    await this.prisma.course.delete({ where: { id } });
    return { id, deleted: true };
  }

  async setStatus(id: string, next: CourseStatus) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      select: {
        ...publishCheckSelect,
        status: true,
        publishedAt: true,
        _count: { select: { enrollments: true } },
      },
    });

    if (!course) {
      throw new NotFoundException(`Course ${id} not found`);
    }

    if (course.status === next) {
      throw new BadRequestException(`Course is already ${next}`);
    }

    if (next === CourseStatus.PUBLISHED) {
      const problems = this.collectPublishProblems(course);
      if (problems.length > 0) {
        // Same array-of-strings shape ValidationPipe produces, so the client
        // renders it with the existing error helper.
        throw new BadRequestException(problems);
      }
    }

    // Sending a live course back to DRAFT would yank it out from under the
    // people already learning it. ARCHIVED is the retire path.
    if (
      course.status === CourseStatus.PUBLISHED &&
      next === CourseStatus.DRAFT &&
      course._count.enrollments > 0
    ) {
      throw new ConflictException(
        `This course has ${course._count.enrollments} enrolled learner(s). Use ARCHIVED rather than DRAFT to retire it.`,
      );
    }

    return this.prisma.course.update({
      where: { id },
      data: {
        status: next,
        // Stamped once, on first publish, so "newest" sorting stays honest.
        ...(next === CourseStatus.PUBLISHED &&
          !course.publishedAt && { publishedAt: new Date() }),
      },
      select: adminCourseListSelect,
    });
  }

  /**
   * Dry run of the publish guard. Lets the editor show a live checklist
   * instead of making the author discover problems by clicking Publish.
   */
  async publishReadiness(id: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      select: publishCheckSelect,
    });

    if (!course) {
      throw new NotFoundException(`Course ${id} not found`);
    }

    const problems = this.collectPublishProblems(course);
    return { ready: problems.length === 0, problems };
  }

  async students(courseId: string, pagination: PaginationDto) {
    await this.ensureExists(courseId);

    const where: Prisma.EnrollmentWhereInput = { courseId };

    const [enrollments, total] = await this.prisma.$transaction([
      this.prisma.enrollment.findMany({
        where,
        select: {
          id: true,
          status: true,
          progressPct: true,
          enrolledAt: true,
          completedAt: true,
          user: {
            select: { id: true, name: true, email: true, avatarUrl: true },
          },
        },
        orderBy: { enrolledAt: pagination.sortDir },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      this.prisma.enrollment.count({ where }),
    ]);

    const userIds = enrollments.map((e) => e.user.id);

    // Last activity = most recent lesson completion inside THIS course.
    const activity = userIds.length
      ? await this.prisma.lessonProgress.groupBy({
          by: ['userId'],
          where: {
            userId: { in: userIds },
            completed: true,
            lesson: { module: { courseId } },
          },
          _max: { completedAt: true },
        })
      : [];

    const lastActivityByUser = new Map(
      activity.map((a) => [a.userId, a._max.completedAt]),
    );

    const items = enrollments.map((e) => ({
      ...e,
      lastActivityAt: lastActivityByUser.get(e.user.id) ?? null,
    }));

    return paginated(items, total, pagination.page, pagination.limit);
  }

  // ---------- internals ----------

  private collectPublishProblems(
    course: Prisma.CourseGetPayload<{ select: typeof publishCheckSelect }>,
  ): string[] {
    const problems: string[] = [];

    if (course.modules.length === 0) {
      problems.push('Course must contain at least one module');
    }

    for (const mod of course.modules) {
      const label = `Module ${mod.position} ("${mod.title}")`;

      if (mod._count.lessons === 0) {
        problems.push(`${label} has no lessons`);
      }

      if (mod.quiz) {
        if (mod.quiz.questions.length === 0) {
          problems.push(`${label} has a quiz with no questions`);
        }
        problems.push(
          ...checkQuestions(mod.quiz.questions, `${label} quiz question`),
        );
      }
    }

    if (course.finalQuiz) {
      if (course.finalQuiz.questions.length === 0) {
        problems.push('The final quiz has no questions');
      }
      problems.push(
        ...checkQuestions(course.finalQuiz.questions, 'Final quiz question'),
      );
    }

    return problems;
  }

  private async ensureExists(id: string) {
    const exists = await this.prisma.course.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!exists) {
      throw new NotFoundException(`Course ${id} not found`);
    }
  }

  private resolveSlug(base: string, exceptCourseId?: string) {
    return uniqueSlug(base, async (candidate) => {
      const found = await this.prisma.course.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      return found !== null && found.id !== exceptCourseId;
    });
  }
}
