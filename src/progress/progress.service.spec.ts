import { buildSnapshot, CourseStructure, QuizFacts } from './progress.service';

/**
 * These cover the pure rules — units, percentage, unlocking, completion.
 * No database: the whole point of keeping buildSnapshot pure is that the
 * rules the client mirrors can be pinned down here.
 */

const quiz = (id: string) => ({ id, passScore: 70 });

const lesson = (id: string, position: number) => ({
  id,
  title: `Lesson ${id}`,
  position,
});

/** Two modules of two lessons, each with a quiz, plus a final quiz. */
function course(): CourseStructure {
  return {
    id: 'course-1',
    modules: [
      {
        id: 'm1',
        title: 'Module 1',
        position: 1,
        lessons: [lesson('l1', 1), lesson('l2', 2)],
        quiz: quiz('q1'),
      },
      {
        id: 'm2',
        title: 'Module 2',
        position: 2,
        lessons: [lesson('l3', 1), lesson('l4', 2)],
        quiz: quiz('q2'),
      },
    ],
    finalQuiz: quiz('final'),
  };
}

const done = (...ids: string[]) =>
  new Map<string, Date | null>(ids.map((id) => [id, new Date()]));

const passed = (...ids: string[]) =>
  new Map<string, QuizFacts>(
    ids.map((id) => [id, { passed: true, bestScore: 90, attemptCount: 1 }]),
  );

describe('buildSnapshot', () => {
  it('counts lessons, module quizzes and the final quiz as units', () => {
    const s = buildSnapshot(course(), new Map(), new Map());

    // 4 lessons + 2 module quizzes + 1 final
    expect(s.units).toBe(7);
    expect(s.done).toBe(0);
    expect(s.progressPct).toBe(0);
    expect(s.isComplete).toBe(false);
  });

  it('is not complete while the final quiz is unattempted', () => {
    const s = buildSnapshot(
      course(),
      done('l1', 'l2', 'l3', 'l4'),
      passed('q1', 'q2'),
    );

    expect(s.done).toBe(6);
    expect(s.units).toBe(7);
    expect(s.allModulesCompleted).toBe(true);
    expect(s.isComplete).toBe(false);
    expect(s.nextUp).toEqual({ kind: 'finalQuiz', id: 'final' });
  });

  it('reaches 100% and complete only when everything is passed', () => {
    const s = buildSnapshot(
      course(),
      done('l1', 'l2', 'l3', 'l4'),
      passed('q1', 'q2', 'final'),
    );

    expect(s.progressPct).toBe(100);
    expect(s.isComplete).toBe(true);
    expect(s.nextUp).toBeNull();
  });

  it('rounds the percentage to two decimals', () => {
    const s = buildSnapshot(course(), done('l1'), new Map());

    // 1 of 7
    expect(s.progressPct).toBe(14.29);
  });

  describe('unlocking', () => {
    it('opens module 1 and locks module 2 until module 1 is finished', () => {
      const s = buildSnapshot(course(), new Map(), new Map());

      expect(s.modules[0].unlocked).toBe(true);
      expect(s.modules[1].unlocked).toBe(false);
    });

    it('keeps the module quiz locked until its lessons are done', () => {
      const partial = buildSnapshot(course(), done('l1'), new Map());
      expect(partial.modules[0].quiz?.unlocked).toBe(false);

      const all = buildSnapshot(course(), done('l1', 'l2'), new Map());
      expect(all.modules[0].quiz?.unlocked).toBe(true);
    });

    it('still locks module 2 when module 1 lessons are done but its quiz is not passed', () => {
      const s = buildSnapshot(course(), done('l1', 'l2'), new Map());

      expect(s.modules[0].completed).toBe(false);
      expect(s.modules[1].unlocked).toBe(false);
      expect(s.nextUp).toEqual({ kind: 'quiz', id: 'q1' });
    });

    it('unlocks module 2 once module 1 lessons and quiz are both done', () => {
      const s = buildSnapshot(course(), done('l1', 'l2'), passed('q1'));

      expect(s.modules[0].completed).toBe(true);
      expect(s.modules[1].unlocked).toBe(true);
      expect(s.nextUp).toEqual({ kind: 'lesson', id: 'l3' });
    });

    it('locks the final quiz until every module is complete', () => {
      const partway = buildSnapshot(course(), done('l1', 'l2'), passed('q1'));
      expect(partway.finalQuiz?.unlocked).toBe(false);

      const ready = buildSnapshot(
        course(),
        done('l1', 'l2', 'l3', 'l4'),
        passed('q1', 'q2'),
      );
      expect(ready.finalQuiz?.unlocked).toBe(true);
    });
  });

  describe('edge cases', () => {
    it('treats a module with no lessons as done once its quiz is passed', () => {
      const structure: CourseStructure = {
        id: 'c',
        modules: [
          {
            id: 'm1',
            title: 'Quiz only',
            position: 1,
            lessons: [],
            quiz: quiz('q1'),
          },
        ],
        finalQuiz: null,
      };

      expect(buildSnapshot(structure, new Map(), new Map()).isComplete).toBe(
        false,
      );
      expect(buildSnapshot(structure, new Map(), passed('q1')).isComplete).toBe(
        true,
      );
    });

    it('never divides by zero on an empty course', () => {
      const empty: CourseStructure = { id: 'c', modules: [], finalQuiz: null };
      const s = buildSnapshot(empty, new Map(), new Map());

      expect(s.units).toBe(0);
      expect(s.progressPct).toBe(0);
      // Zero of zero is not an achievement.
      expect(s.isComplete).toBe(false);
    });

    it('completes a course that has no quizzes at all', () => {
      const structure: CourseStructure = {
        id: 'c',
        modules: [
          {
            id: 'm1',
            title: 'Reading only',
            position: 1,
            lessons: [lesson('l1', 1)],
            quiz: null,
          },
        ],
        finalQuiz: null,
      };

      expect(buildSnapshot(structure, done('l1'), new Map()).isComplete).toBe(
        true,
      );
    });

    it('reports the best score across attempts', () => {
      const facts = new Map<string, QuizFacts>([
        ['q1', { passed: true, bestScore: 95, attemptCount: 3 }],
      ]);
      const s = buildSnapshot(course(), done('l1', 'l2'), facts);

      expect(s.modules[0].quiz?.bestScore).toBe(95);
      expect(s.modules[0].quiz?.attemptCount).toBe(3);
    });

    it('does not suggest anything beyond a locked module', () => {
      // l3 is complete but module 2 is locked, so nextUp stays in module 1.
      const s = buildSnapshot(course(), done('l1', 'l3'), new Map());

      expect(s.nextUp).toEqual({ kind: 'lesson', id: 'l2' });
    });
  });
});
