import { Injectable, NotFoundException } from '@nestjs/common';
import { EnrollmentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CourseProgressSnapshot,
  LessonProgressState,
  ModuleProgressState,
  QuizProgressState,
} from './progress.types';

/** Works against the client or an open interactive transaction. */
type Db = PrismaService | Prisma.TransactionClient;

const structureSelect = {
  id: true,
  modules: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      title: true,
      position: true,
      lessons: {
        orderBy: { position: 'asc' },
        select: { id: true, title: true, position: true },
      },
      quiz: { select: { id: true, passScore: true } },
    },
  },
  finalQuiz: { select: { id: true, passScore: true } },
} satisfies Prisma.CourseSelect;

/**
 * Shape of `structureSelect`, written out rather than derived:
 * `Prisma.CourseGetPayload` collapses to `any` when the select carries nested
 * `orderBy` clauses, which silently disables type checking in every helper
 * below. Declaring it also keeps the pure helpers Prisma-free.
 */
interface QuizRef {
  id: string;
  passScore: number;
}

interface LessonRef {
  id: string;
  title: string;
  position: number;
}

interface ModuleRef {
  id: string;
  title: string;
  position: number;
  lessons: LessonRef[];
  quiz: QuizRef | null;
}

export interface CourseStructure {
  id: string;
  modules: ModuleRef[];
  finalQuiz: QuizRef | null;
}

export interface QuizFacts {
  passed: boolean;
  bestScore: number | null;
  attemptCount: number;
}

@Injectable()
export class ProgressService {
  constructor(private prisma: PrismaService) {}

  /**
   * The definition of progress, in one place.
   *
   *   units = lessons + module quizzes + (1 if a final quiz exists)
   *   done  = completed lessons + passed module quizzes + (1 if final passed)
   *
   * Quizzes count as units so that a course is not 100% while its final exam
   * is still unattempted.
   */
  async snapshot(
    userId: string,
    courseId: string,
    db: Db = this.prisma,
  ): Promise<CourseProgressSnapshot> {
    const course: CourseStructure | null = await db.course.findUnique({
      where: { id: courseId },
      select: structureSelect,
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found`);
    }

    const { completedLessons, quizFacts } = await this.loadLearnerFacts(
      userId,
      course,
      db,
    );

    return buildSnapshot(course, completedLessons, quizFacts);
  }

  /**
   * Writes the snapshot onto the enrollment row. Call after anything that can
   * move the needle: lesson completion, quiz attempt, curriculum change.
   *
   * Accepts a transaction client so callers can make the mutation and the
   * recompute atomic.
   */
  async recomputeEnrollment(
    userId: string,
    courseId: string,
    db: Db = this.prisma,
  ): Promise<CourseProgressSnapshot> {
    const snapshot = await this.snapshot(userId, courseId, db);

    const enrollment = await db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true, completedAt: true },
    });

    if (!enrollment) {
      // Progress without an enrollment is meaningless; nothing to write.
      return snapshot;
    }

    await db.enrollment.update({
      where: { id: enrollment.id },
      data: {
        progressPct: snapshot.progressPct,
        status: snapshot.isComplete
          ? EnrollmentStatus.COMPLETED
          : EnrollmentStatus.IN_PROGRESS,
        // `?? new Date()` keeps the date stable across repeated recomputes
        // while the learner stays complete — retaking a quiz for a better
        // score must not bump their completion date. If progress genuinely
        // drops below 100% (an admin adds a lesson) the date clears, and
        // finishing the new material stamps a fresh one.
        completedAt: snapshot.isComplete
          ? (enrollment.completedAt ?? new Date())
          : null,
      },
    });

    return snapshot;
  }

  /**
   * Recompute every enrollment on a course. Needed after curriculum edits:
   * adding or removing a lesson changes the denominator for everyone already
   * enrolled, so their stored percentage is wrong the moment it happens.
   *
   * Three queries plus one update per learner, rather than a full snapshot
   * round trip each.
   */
  async recomputeCourse(
    courseId: string,
    db: Db = this.prisma,
  ): Promise<number> {
    const course: CourseStructure | null = await db.course.findUnique({
      where: { id: courseId },
      select: structureSelect,
    });

    if (!course) return 0;

    const enrollments = await db.enrollment.findMany({
      where: { courseId },
      select: { id: true, userId: true, completedAt: true },
    });

    if (enrollments.length === 0) return 0;

    const lessonIds = allLessonIds(course);
    const quizIds = allQuizIds(course);
    const userIds = enrollments.map((e) => e.userId);

    const progressRows = lessonIds.length
      ? await db.lessonProgress.findMany({
          where: {
            userId: { in: userIds },
            lessonId: { in: lessonIds },
            completed: true,
          },
          select: { userId: true, lessonId: true, completedAt: true },
        })
      : [];

    const attemptRows = quizIds.length
      ? await db.quizAttempt.findMany({
          where: { userId: { in: userIds }, quizId: { in: quizIds } },
          select: { userId: true, quizId: true, score: true, passed: true },
        })
      : [];

    for (const enrollment of enrollments) {
      const completedLessons = new Map(
        progressRows
          .filter((r) => r.userId === enrollment.userId)
          .map((r) => [r.lessonId, r.completedAt]),
      );

      const quizFacts = groupQuizFacts(
        attemptRows.filter((r) => r.userId === enrollment.userId),
      );

      const snapshot = buildSnapshot(course, completedLessons, quizFacts);

      await db.enrollment.update({
        where: { id: enrollment.id },
        data: {
          progressPct: snapshot.progressPct,
          status: snapshot.isComplete
            ? EnrollmentStatus.COMPLETED
            : EnrollmentStatus.IN_PROGRESS,
          // See recomputeEnrollment: stable while complete, cleared on a dip.
          completedAt: snapshot.isComplete
            ? (enrollment.completedAt ?? new Date())
            : null,
        },
      });
    }

    return enrollments.length;
  }

  /** Convenience for curriculum endpoints that only hold a module id. */
  async recomputeCourseOfModule(moduleId: string, db: Db = this.prisma) {
    const mod = await db.module.findUnique({
      where: { id: moduleId },
      select: { courseId: true },
    });

    return mod ? this.recomputeCourse(mod.courseId, db) : 0;
  }

  private async loadLearnerFacts(
    userId: string,
    course: CourseStructure,
    db: Db,
  ) {
    const lessonIds = allLessonIds(course);
    const quizIds = allQuizIds(course);

    const progressRows = lessonIds.length
      ? await db.lessonProgress.findMany({
          where: { userId, lessonId: { in: lessonIds }, completed: true },
          select: { lessonId: true, completedAt: true },
        })
      : [];

    const attemptRows = quizIds.length
      ? await db.quizAttempt.findMany({
          where: { userId, quizId: { in: quizIds } },
          select: { quizId: true, score: true, passed: true },
        })
      : [];

    return {
      completedLessons: new Map(
        progressRows.map((r) => [r.lessonId, r.completedAt]),
      ),
      quizFacts: groupQuizFacts(attemptRows),
    };
  }
}

// ---------- pure helpers ----------
// Kept free of Prisma so the unlocking rules can be reasoned about (and
// mirrored by the client sidebar) without a database in the picture.

function allLessonIds(course: CourseStructure): string[] {
  return course.modules.flatMap((m) => m.lessons.map((l) => l.id));
}

function allQuizIds(course: CourseStructure): string[] {
  const ids = course.modules
    .map((m) => m.quiz?.id)
    .filter((id): id is string => Boolean(id));

  if (course.finalQuiz) ids.push(course.finalQuiz.id);
  return ids;
}

function groupQuizFacts(
  rows: { quizId: string; score: number; passed: boolean }[],
): Map<string, QuizFacts> {
  const facts = new Map<string, QuizFacts>();

  for (const row of rows) {
    const current = facts.get(row.quizId) ?? {
      passed: false,
      bestScore: null,
      attemptCount: 0,
    };

    facts.set(row.quizId, {
      passed: current.passed || row.passed,
      bestScore: Math.max(current.bestScore ?? 0, row.score),
      attemptCount: current.attemptCount + 1,
    });
  }

  return facts;
}

function quizState(
  quiz: { id: string; passScore: number },
  facts: Map<string, QuizFacts>,
  unlocked: boolean,
): QuizProgressState {
  const f = facts.get(quiz.id);

  return {
    id: quiz.id,
    passScore: quiz.passScore,
    unlocked,
    passed: f?.passed ?? false,
    bestScore: f?.bestScore ?? null,
    attemptCount: f?.attemptCount ?? 0,
  };
}

export function buildSnapshot(
  course: CourseStructure,
  completedLessons: Map<string, Date | null>,
  quizFacts: Map<string, QuizFacts>,
): CourseProgressSnapshot {
  let units = 0;
  let done = 0;

  const modules: ModuleProgressState[] = [];
  // Module 1 is always open; every later module waits on the one before it.
  // Annotated to break a circular inference: previousCompleted <- completed
  // <- quiz <- unlocked <- previousCompleted. TypeScript resolves such a cycle
  // to `any`, which silently switches off checking for the whole loop body.
  let previousCompleted: boolean = true;

  for (const mod of course.modules) {
    const unlocked: boolean = previousCompleted;

    const lessons: LessonProgressState[] = mod.lessons.map((l) => ({
      id: l.id,
      title: l.title,
      position: l.position,
      completed: completedLessons.has(l.id),
      completedAt: completedLessons.get(l.id) ?? null,
    }));

    const completedCount: number = lessons.filter((l) => l.completed).length;
    const allLessonsDone: boolean =
      lessons.length > 0 ? completedCount === lessons.length : true;

    units += lessons.length;
    done += completedCount;

    // The module quiz opens only once its lessons are behind the learner.
    const quiz: QuizProgressState | null = mod.quiz
      ? quizState(mod.quiz, quizFacts, unlocked && allLessonsDone)
      : null;

    if (quiz) {
      units += 1;
      if (quiz.passed) done += 1;
    }

    const completed: boolean = allLessonsDone && (!quiz || quiz.passed);

    modules.push({
      id: mod.id,
      title: mod.title,
      position: mod.position,
      lessons,
      quiz,
      completed,
      unlocked,
      completedLessons: completedCount,
      totalLessons: lessons.length,
    });

    previousCompleted = completed;
  }

  const allModulesCompleted = modules.every((m) => m.completed);

  const finalQuiz = course.finalQuiz
    ? quizState(course.finalQuiz, quizFacts, allModulesCompleted)
    : null;

  if (finalQuiz) {
    units += 1;
    if (finalQuiz.passed) done += 1;
  }

  const progressPct = units > 0 ? Math.round((done / units) * 10000) / 100 : 0;

  return {
    courseId: course.id,
    units,
    done,
    progressPct,
    modules,
    finalQuiz,
    allModulesCompleted,
    isComplete: units > 0 && done === units,
    nextUp: findNextUp(modules, finalQuiz),
  };
}

function findNextUp(
  modules: ModuleProgressState[],
  finalQuiz: QuizProgressState | null,
): CourseProgressSnapshot['nextUp'] {
  for (const mod of modules) {
    if (!mod.unlocked) break; // everything past a locked module is unreachable

    const lesson = mod.lessons.find((l) => !l.completed);
    if (lesson) return { kind: 'lesson', id: lesson.id };

    if (mod.quiz && !mod.quiz.passed) {
      return { kind: 'quiz', id: mod.quiz.id };
    }
  }

  if (finalQuiz && !finalQuiz.passed) {
    return { kind: 'finalQuiz', id: finalQuiz.id };
  }

  return null;
}
