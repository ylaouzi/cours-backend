import { Prisma } from '@prisma/client';

/**
 * ADMIN-ONLY quiz shape. Includes `Choice.isCorrect`.
 *
 * The student-facing counterpart lives in the quizzes module and must never
 * import this one (plan §1.4). Two separate selectors, on purpose — a shared
 * one with a boolean flag is exactly how the answer key leaks.
 */
const adminQuizSelect = {
  id: true,
  type: true,
  passScore: true,
  questions: {
    // position first, id as a deterministic tiebreak for equal positions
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
} satisfies Prisma.QuizSelect;

/** Row shape for the admin course list — cheap, no curriculum. */
export const adminCourseListSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  difficulty: true,
  status: true,
  coverUrl: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  admin: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, slug: true } },
  _count: { select: { modules: true, enrollments: true } },
} satisfies Prisma.CourseSelect;

/** Full curriculum tree for the course editor. */
export const adminCourseTreeSelect = {
  ...adminCourseListSelect,
  modules: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      title: true,
      position: true,
      lessons: {
        orderBy: { position: 'asc' },
        select: {
          id: true,
          title: true,
          position: true,
          contentType: true,
          content: true,
          durationMin: true,
        },
      },
      quiz: { select: adminQuizSelect },
    },
  },
  finalQuiz: { select: adminQuizSelect },
} satisfies Prisma.CourseSelect;

/** Everything the publish guard needs, and nothing else. */
export const publishCheckSelect = {
  id: true,
  title: true,
  modules: {
    orderBy: { position: 'asc' },
    select: {
      id: true,
      title: true,
      position: true,
      _count: { select: { lessons: true } },
      quiz: {
        select: {
          id: true,
          questions: {
            select: {
              text: true,
              multiple: true,
              choices: { select: { isCorrect: true } },
            },
          },
        },
      },
    },
  },
  finalQuiz: {
    select: {
      id: true,
      questions: {
        select: {
          text: true,
          multiple: true,
          choices: { select: { isCorrect: true } },
        },
      },
    },
  },
} satisfies Prisma.CourseSelect;
