import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, QuizType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertSameMembers,
  repositionSequentially,
} from '../../common/utils/positions';
import { checkQuestion } from '../../common/validation/question-rules';
import { ProgressService } from '../../progress/progress.service';
import { CreateQuizDto, UpdateQuizDto } from './dto/quiz.dto';
import {
  ChoiceInputDto,
  CreateQuestionDto,
  UpdateQuestionDto,
} from './dto/question.dto';

/** ADMIN view — carries the answer key. Never reuse this for students. */
const adminQuizSelect = {
  id: true,
  type: true,
  passScore: true,
  moduleId: true,
  courseId: true,
  questions: {
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      text: true,
      multiple: true,
      position: true,
      choices: {
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, text: true, isCorrect: true, position: true },
      },
    },
  },
  _count: { select: { attempts: true } },
} satisfies Prisma.QuizSelect;

@Injectable()
export class AdminQuizzesService {
  constructor(
    private prisma: PrismaService,
    private progress: ProgressService,
  ) {}

  // ---------- quizzes ----------

  async createForModule(moduleId: string, dto: CreateQuizDto) {
    const mod = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: { id: true, quiz: { select: { id: true } } },
    });

    if (!mod) {
      throw new NotFoundException(`Module ${moduleId} not found`);
    }

    if (mod.quiz) {
      throw new ConflictException(
        'This module already has a quiz. Update or delete the existing one.',
      );
    }

    return this.createQuiz({ type: QuizType.MODULE, moduleId }, dto);
  }

  async createForCourse(courseId: string, dto: CreateQuizDto) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, finalQuiz: { select: { id: true } } },
    });

    if (!course) {
      throw new NotFoundException(`Course ${courseId} not found`);
    }

    if (course.finalQuiz) {
      throw new ConflictException(
        'This course already has a final quiz. Update or delete the existing one.',
      );
    }

    return this.createQuiz({ type: QuizType.FINAL, courseId }, dto);
  }

  async findOne(id: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id },
      select: adminQuizSelect,
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz ${id} not found`);
    }

    return quiz;
  }

  async update(id: string, dto: UpdateQuizDto) {
    await this.ensureQuiz(id);

    return this.prisma.quiz.update({
      where: { id },
      data: { passScore: dto.passScore },
      select: adminQuizSelect,
    });
  }

  async remove(id: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id },
      select: {
        id: true,
        courseId: true,
        module: { select: { courseId: true } },
        _count: { select: { attempts: true } },
      },
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz ${id} not found`);
    }

    const courseId = quiz.courseId ?? quiz.module?.courseId;

    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.delete({ where: { id } });

      // A quiz is one progress unit. Removing it changes the denominator for
      // everyone enrolled, and drops a unit some of them had already passed.
      if (courseId) await this.progress.recomputeCourse(courseId, tx);
    });

    return {
      id,
      deleted: true,
      // Attempts cascade with the quiz: past scores for it are gone.
      deletedAttempts: quiz._count.attempts,
    };
  }

  // ---------- questions ----------

  async addQuestion(quizId: string, dto: CreateQuestionDto) {
    await this.ensureQuiz(quizId);
    this.assertValidQuestion(dto.text, dto.multiple ?? false, dto.choices);

    const last = await this.prisma.question.findFirst({
      where: { quizId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    await this.prisma.question.create({
      data: {
        quizId,
        text: dto.text,
        multiple: dto.multiple ?? false,
        position: (last?.position ?? 0) + 1,
        choices: { create: this.positionedChoices(dto.choices) },
      },
    });

    return this.findOne(quizId);
  }

  async updateQuestion(id: string, dto: UpdateQuestionDto) {
    const question = await this.prisma.question.findUnique({
      where: { id },
      select: {
        id: true,
        quizId: true,
        text: true,
        multiple: true,
        choices: { select: { isCorrect: true } },
        quiz: { select: { _count: { select: { attempts: true } } } },
      },
    });

    if (!question) {
      throw new NotFoundException(`Question ${id} not found`);
    }

    // Validate the merge, not the payload: `multiple` and `choices` can arrive
    // in separate requests and still have to agree with each other.
    const text = dto.text ?? question.text;
    const multiple = dto.multiple ?? question.multiple;
    const choices = dto.choices ?? question.choices;
    this.assertValidQuestion(text, multiple, choices);

    await this.prisma.$transaction(async (tx) => {
      await tx.question.update({
        where: { id },
        data: { text: dto.text, multiple: dto.multiple },
      });

      // Replace-the-whole-set: choice ids are not stable across an edit, which
      // is why QuizAttemptAnswer rows referencing them cascade away.
      if (dto.choices) {
        await tx.choice.deleteMany({ where: { questionId: id } });
        await tx.choice.createMany({
          data: this.positionedChoices(dto.choices).map((c) => ({
            ...c,
            questionId: id,
          })),
        });
      }
    });

    const quiz = await this.findOne(question.quizId);

    return {
      ...quiz,
      // Replacing choices discards the per-answer detail of past attempts.
      // Scores survive; the "review your answers" screen for them does not.
      answerDetailLostForAttempts: dto.choices
        ? question.quiz._count.attempts
        : 0,
    };
  }

  async removeQuestion(id: string) {
    const question = await this.prisma.question.findUnique({
      where: { id },
      select: { id: true, quizId: true },
    });

    if (!question) {
      throw new NotFoundException(`Question ${id} not found`);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.question.delete({ where: { id } });

      const remaining = await tx.question.findMany({
        where: { quizId: question.quizId },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });

      await repositionSequentially(
        remaining.map((q) => q.id),
        (questionId, position) =>
          tx.question.update({ where: { id: questionId }, data: { position } }),
      );
    });

    return this.findOne(question.quizId);
  }

  async reorderQuestions(quizId: string, orderedIds: string[]) {
    await this.ensureQuiz(quizId);

    const existing = await this.prisma.question.findMany({
      where: { quizId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });

    assertSameMembers(
      orderedIds,
      existing.map((q) => q.id),
      'question in this quiz',
    );

    await this.prisma.$transaction(async (tx) => {
      await repositionSequentially(orderedIds, (id, position) =>
        tx.question.update({ where: { id }, data: { position } }),
      );
    });

    return this.findOne(quizId);
  }

  // ---------- internals ----------

  private async createQuiz(
    link: { type: QuizType; moduleId?: string; courseId?: string },
    dto: CreateQuizDto,
  ) {
    (dto.questions ?? []).forEach((q) =>
      this.assertValidQuestion(q.text, q.multiple ?? false, q.choices),
    );

    const quiz = await this.prisma.quiz.create({
      data: {
        ...link,
        passScore: dto.passScore ?? 70,
        questions: {
          create: (dto.questions ?? []).map((q, i) => ({
            text: q.text,
            multiple: q.multiple ?? false,
            position: i + 1,
            choices: { create: this.positionedChoices(q.choices) },
          })),
        },
      },
      select: adminQuizSelect,
    });

    // The new quiz is an extra unit nobody has passed yet.
    if (link.courseId) {
      await this.progress.recomputeCourse(link.courseId);
    } else if (link.moduleId) {
      await this.progress.recomputeCourseOfModule(link.moduleId);
    }

    return quiz;
  }

  private positionedChoices(choices: ChoiceInputDto[]) {
    return choices.map((c, i) => ({
      text: c.text,
      isCorrect: c.isCorrect,
      position: i + 1,
    }));
  }

  /**
   * Same rules the publish guard enforces, applied at write time so a bad
   * question never reaches the database in the first place.
   */
  private assertValidQuestion(
    text: string,
    multiple: boolean,
    choices: { isCorrect: boolean }[],
  ) {
    const problem = checkQuestion({ text, multiple, choices });

    if (problem) {
      throw new BadRequestException(`Question ${problem}`);
    }
  }

  private async ensureQuiz(id: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz ${id} not found`);
    }
  }
}
