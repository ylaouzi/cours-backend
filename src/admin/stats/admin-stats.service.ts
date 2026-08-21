import { Injectable } from '@nestjs/common';
import { CourseStatus, EnrollmentStatus, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface SignupRow {
  day: Date;
  count: number;
}

@Injectable()
export class AdminStatsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Explicit counts rather than `groupBy`: a handful of filtered COUNTs in one
   * transaction is the same round trip, reads far more plainly, and avoids
   * Prisma's groupBy generics, which do not survive being fed through a
   * generic helper.
   */
  async overview() {
    const [
      totalUsers,
      admins,
      draft,
      published,
      archived,
      totalEnrollments,
      completedEnrollments,
      totalAttempts,
      passedAttempts,
      scoreAggregate,
    ] = await this.prisma.$transaction([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: Role.ADMIN } }),
      this.prisma.course.count({ where: { status: CourseStatus.DRAFT } }),
      this.prisma.course.count({ where: { status: CourseStatus.PUBLISHED } }),
      this.prisma.course.count({ where: { status: CourseStatus.ARCHIVED } }),
      this.prisma.enrollment.count(),
      this.prisma.enrollment.count({
        where: { status: EnrollmentStatus.COMPLETED },
      }),
      this.prisma.quizAttempt.count(),
      this.prisma.quizAttempt.count({ where: { passed: true } }),
      this.prisma.quizAttempt.aggregate({ _avg: { score: true } }),
    ]);

    return {
      users: {
        total: totalUsers,
        admins,
        students: totalUsers - admins,
      },
      courses: {
        total: draft + published + archived,
        draft,
        published,
        archived,
      },
      enrollments: {
        total: totalEnrollments,
        inProgress: totalEnrollments - completedEnrollments,
        completed: completedEnrollments,
        completionRate: percent(completedEnrollments, totalEnrollments),
      },
      quizzes: {
        attempts: totalAttempts,
        passed: passedAttempts,
        passRate: percent(passedAttempts, totalAttempts),
        averageScore: Math.round(scoreAggregate._avg.score ?? 0),
      },
      signups: await this.signupsByDay(30),
      topCourses: await this.topCourses(5),
    };
  }

  /**
   * Raw SQL because Prisma cannot bucket a timestamp by day. `::int` keeps the
   * count a JS number — a BigInt would fail JSON serialisation.
   */
  private signupsByDay(days: number) {
    return this.prisma.$queryRaw<SignupRow[]>`
      SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::int AS count
      FROM "User"
      WHERE "createdAt" >= NOW() - (${days} * INTERVAL '1 day')
      GROUP BY 1
      ORDER BY 1 ASC
    `;
  }

  private async topCourses(take: number) {
    const courses = await this.prisma.course.findMany({
      where: { status: { not: CourseStatus.DRAFT } },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        _count: { select: { enrollments: true } },
        enrollments: {
          where: { status: EnrollmentStatus.COMPLETED },
          select: { id: true },
        },
      },
      orderBy: { enrollments: { _count: 'desc' } },
      take,
    });

    return courses.map(({ _count, enrollments, ...course }) => ({
      ...course,
      enrollments: _count.enrollments,
      completions: enrollments.length,
    }));
  }
}

/** One decimal place, and never NaN on an empty platform. */
function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}
