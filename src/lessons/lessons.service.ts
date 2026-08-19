import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProgressService } from '../progress/progress.service';
import { EnrollmentsService } from '../enrollments/enrollments.service';

@Injectable()
export class LessonsService {
  constructor(
    private prisma: PrismaService,
    private progress: ProgressService,
    private enrollments: EnrollmentsService,
  ) {}

  /**
   * The only endpoint that returns `Lesson.content`. Enrollment is what buys
   * access to it, and the module has to be unlocked — otherwise the sequence
   * enforced by the sidebar could be skipped by guessing a lesson id.
   */
  async read(userId: string, lessonId: string) {
    const { lesson, courseId } = await this.locate(lessonId);

    await this.enrollments.assertEnrolled(userId, courseId);
    await this.assertUnlocked(userId, courseId, lesson.moduleId);

    // "Resume where you left off" tracks what you last opened, not what you
    // last finished — you may have left a lesson half-read.
    await this.prisma.enrollment.update({
      where: { userId_courseId: { userId, courseId } },
      data: { lastLessonId: lessonId },
    });

    const progress = await this.prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId } },
      select: { completed: true, completedAt: true },
    });

    return {
      ...lesson,
      courseId,
      completed: progress?.completed ?? false,
      completedAt: progress?.completedAt ?? null,
    };
  }

  async setCompleted(userId: string, lessonId: string, completed: boolean) {
    const { lesson, courseId } = await this.locate(lessonId);

    await this.enrollments.assertEnrolled(userId, courseId);
    await this.assertUnlocked(userId, courseId, lesson.moduleId);

    const snapshot = await this.prisma.$transaction(async (tx) => {
      await tx.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId } },
        update: { completed, completedAt: completed ? new Date() : null },
        create: {
          userId,
          lessonId,
          completed,
          completedAt: completed ? new Date() : null,
        },
      });

      if (completed) {
        await tx.enrollment.update({
          where: { userId_courseId: { userId, courseId } },
          data: { lastLessonId: lessonId },
        });
      }

      // Same transaction: the enrollment percentage must never disagree with
      // the lesson rows it is derived from.
      return this.progress.recomputeEnrollment(userId, courseId, tx);
    });

    return {
      lessonId,
      completed,
      // Returned so the client can update the sidebar and the progress bar
      // without a second round trip.
      progress: {
        units: snapshot.units,
        done: snapshot.done,
        progressPct: snapshot.progressPct,
        isComplete: snapshot.isComplete,
        nextUp: snapshot.nextUp,
      },
      modules: snapshot.modules,
      finalQuiz: snapshot.finalQuiz,
    };
  }

  private async locate(lessonId: string) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        title: true,
        position: true,
        contentType: true,
        content: true,
        durationMin: true,
        moduleId: true,
        module: {
          select: { id: true, title: true, position: true, courseId: true },
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException(`Lesson ${lessonId} not found`);
    }

    return { lesson, courseId: lesson.module.courseId };
  }

  private async assertUnlocked(
    userId: string,
    courseId: string,
    moduleId: string,
  ) {
    const snapshot = await this.progress.snapshot(userId, courseId);
    const mod = snapshot.modules.find((m) => m.id === moduleId);

    if (!mod?.unlocked) {
      throw new ForbiddenException(
        'This module is locked. Finish the previous module and pass its quiz first.',
      );
    }
  }
}
