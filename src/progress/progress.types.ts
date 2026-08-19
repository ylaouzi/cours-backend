export interface LessonProgressState {
  id: string;
  title: string;
  position: number;
  completed: boolean;
  completedAt: Date | null;
}

export interface QuizProgressState {
  id: string;
  passScore: number;
  /** Locked quizzes are visible in the sidebar but cannot be opened. */
  unlocked: boolean;
  passed: boolean;
  bestScore: number | null;
  attemptCount: number;
}

export interface ModuleProgressState {
  id: string;
  title: string;
  position: number;
  lessons: LessonProgressState[];
  quiz: QuizProgressState | null;
  /** Every lesson done, and the module quiz passed if one exists. */
  completed: boolean;
  /** First module, or the previous module is completed. */
  unlocked: boolean;
  completedLessons: number;
  totalLessons: number;
}

/**
 * Everything the player needs to render locks, ticks and the progress bar,
 * plus the two numbers the enrollment row is derived from.
 */
export interface CourseProgressSnapshot {
  courseId: string;
  units: number;
  done: number;
  progressPct: number;
  modules: ModuleProgressState[];
  finalQuiz: QuizProgressState | null;
  allModulesCompleted: boolean;
  isComplete: boolean;
  /** Next thing to work on, for "Resume". Null once the course is finished. */
  nextUp: { kind: 'lesson' | 'quiz' | 'finalQuiz'; id: string } | null;
}
