import { Prisma } from '@prisma/client';

/**
 * PUBLIC selectors. Two things must never appear here:
 *
 *   1. `Lesson.content`  — the course body is what enrollment buys.
 *   2. `Choice.isCorrect` — the answer key (plan §1.4).
 *
 * Questions are not selected at all: the outline reports how many there are,
 * nothing more. Deliberately separate from `adminCourseTreeSelect`, never a
 * shared selector with a flag — that is exactly how an answer key leaks.
 */

/** Catalog card. */
export const publicCourseCardSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  difficulty: true,
  coverUrl: true,
  publishedAt: true,
  admin: { select: { id: true, name: true, avatarUrl: true } },
  category: { select: { id: true, name: true, slug: true } },
  _count: { select: { enrollments: true, modules: true } },
  // Only the ints needed to total up duration and lesson count.
  modules: { select: { lessons: { select: { durationMin: true } } } },
} satisfies Prisma.CourseSelect;

/** Course detail page: curriculum outline, no bodies, no answers. */
export const publicCourseDetailSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  difficulty: true,
  status: true,
  coverUrl: true,
  publishedAt: true,
  createdAt: true,
  admin: { select: { id: true, name: true, avatarUrl: true, bio: true } },
  category: { select: { id: true, name: true, slug: true } },
  _count: { select: { enrollments: true } },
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
          durationMin: true,
          // content: NEVER
        },
      },
      quiz: {
        select: {
          id: true,
          passScore: true,
          _count: { select: { questions: true } },
          // questions: NEVER
        },
      },
    },
  },
  finalQuiz: {
    select: {
      id: true,
      passScore: true,
      _count: { select: { questions: true } },
    },
  },
} satisfies Prisma.CourseSelect;
