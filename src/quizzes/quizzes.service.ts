import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProgressService } from '../progress/progress.service';
import { EnrollmentsService } from '../enrollments/enrollments.service';
import { QuizProgressState } from '../progress/progress.types';
import { gradeAttempt, validateSubmission } from './grading';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';

/**
 * STUDENT view. `Choice.isCorrect` is absent — correctness is only ever
 * revealed in the result of a submitted attempt (plan §1.4).
 */
const studentQuizSelect = {
  id: true,
  type: true,
  passScore: true,
  questions: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      text: true,
      multiple: true,
      position: true,
      choices: {
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, text: true, position: true },
      },
    },
  },
} satisfies Prisma.QuizSelect;

@Injectable()
export class QuizzesService {
  constructor(
    private prisma: PrismaService,
    private progress: ProgressService,
    private enrollments: EnrollmentsService,
  ) {}

  async findForStudent(userId: string, quizId: string) {
    const { courseId } = await this.locate(quizId);
    const state = await this.assertUnlocked(userId, courseId, quizId);

    const quiz = await this.prisma.quiz.findUniqueOrThrow({
      where: { id: quizId },
      select: studentQuizSelect,
    });

    return {
      ...quiz,
      courseId,
      passed: state.passed,
      bestScore: state.bestScore,
      attemptCount: state.attemptCount,
    };
  }

  async submit(userId: string, quizId: string, dto: SubmitAttemptDto) {
    const { courseId, passScore } = await this.locate(quizId);
    await this.assertUnlocked(userId, courseId, quizId);

    const questions = await this.prisma.question.findMany({
      where: { quizId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        text: true,
        multiple: true,
        position: true,
        choices: { select: { id: true, isCorrect: true } },
      },
    });

    if (questions.length === 0) {
      throw new BadRequestException('This quiz has no questions yet');
    }

    const problems = validateSubmission(questions, dto.answers);
    if (problems.length > 0) {
      // Array-of-strings, matching the ValidationPipe shape the client
      // already knows how to render.
      throw new BadRequestException(problems);
    }

    const graded = gradeAttempt(questions, dto.answers);
    const passed = graded.score >= passScore;

    const previous = await this.prisma.quizAttempt.aggregate({
      where: { userId, quizId },
      _max: { attemptNumber: true },
    });
    const attemptNumber = (previous._max.attemptNumber ?? 0) + 1;

    const rows = dto.answers.flatMap((a) =>
      a.choiceIds.map((choiceId) => ({
        questionId: a.questionId,
        choiceId,
      })),
    );

    try {
      const { attempt, snapshot } = await this.prisma.$transaction(
        async (tx) => {
          const attempt = await tx.quizAttempt.create({
            data: {
              userId,
              quizId,
              score: graded.score,
              passed,
              attemptNumber,
              // One row per selected choice: questions are multi-answer.
              answers: { create: rows },
            },
            select: { id: true, takenAt: true },
          });

          const snapshot = await this.progress.recomputeEnrollment(
            userId,
            courseId,
            tx,
          );

          return { attempt, snapshot };
        },
      );

      return {
        attemptId: attempt.id,
        attemptNumber,
        takenAt: attempt.takenAt,
        score: graded.score,
        passScore,
        passed,
        correctCount: graded.correctCount,
        totalQuestions: graded.totalQuestions,
        // The one place correctness is legitimately exposed.
        questions: graded.results,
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
    } catch (err) {
      // @@unique([userId, quizId, attemptNumber]) turns a double submit into a
      // constraint error rather than two attempts sharing a number.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'Another attempt for this quiz was recorded at the same moment. Please submit again.',
        );
      }
      throw err;
    }
  }

  async myAttempts(userId: string, quizId: string) {
    const { courseId } = await this.locate(quizId);
    await this.enrollments.assertEnrolled(userId, courseId);

    const attempts = await this.prisma.quizAttempt.findMany({
      where: { userId, quizId },
      orderBy: { attemptNumber: 'desc' },
      select: {
        id: true,
        attemptNumber: true,
        score: true,
        passed: true,
        takenAt: true,
        _count: { select: { answers: true } },
      },
    });

    return attempts.map(({ _count, ...a }) => ({
      ...a,
      // Zero here means an admin has since replaced the question's choices,
      // so the per-answer detail of this attempt no longer exists (B5).
      answerRows: _count.answers,
    }));
  }

  private async locate(quizId: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      select: {
        id: true,
        type: true,
        passScore: true,
        courseId: true,
        module: { select: { courseId: true } },
      },
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz ${quizId} not found`);
    }

    const courseId = quiz.courseId ?? quiz.module?.courseId;

    if (!courseId) {
      throw new NotFoundException(`Quiz ${quizId} is not attached to a course`);
    }

    return { courseId, passScore: quiz.passScore, type: quiz.type };
  }

  private async assertUnlocked(
    userId: string,
    courseId: string,
    quizId: string,
  ): Promise<QuizProgressState> {
    await this.enrollments.assertEnrolled(userId, courseId);

    const snapshot = await this.progress.snapshot(userId, courseId);

    const state =
      snapshot.modules
        .map((m) => m.quiz)
        .find((q): q is QuizProgressState => q?.id === quizId) ??
      (snapshot.finalQuiz?.id === quizId ? snapshot.finalQuiz : null);

    if (!state) {
      throw new NotFoundException(`Quiz ${quizId} not found in this course`);
    }

    if (!state.unlocked) {
      throw new ForbiddenException(
        'This quiz is locked. Complete the lessons it follows first.',
      );
    }

    return state;
  }
}
