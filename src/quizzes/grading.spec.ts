import { GradableQuestion, gradeAttempt, validateSubmission } from './grading';

const single: GradableQuestion = {
  id: 'q1',
  text: 'Pick the one',
  multiple: false,
  position: 1,
  choices: [
    { id: 'a', isCorrect: true },
    { id: 'b', isCorrect: false },
    { id: 'c', isCorrect: false },
  ],
};

const multi: GradableQuestion = {
  id: 'q2',
  text: 'Pick all that apply',
  multiple: true,
  position: 2,
  choices: [
    { id: 'w', isCorrect: true },
    { id: 'x', isCorrect: true },
    { id: 'y', isCorrect: true },
    { id: 'z', isCorrect: false },
  ],
};

describe('gradeAttempt', () => {
  it('marks a correct single-answer question', () => {
    const g = gradeAttempt([single], [{ questionId: 'q1', choiceIds: ['a'] }]);

    expect(g.results[0].isCorrect).toBe(true);
    expect(g.score).toBe(100);
  });

  it('marks a wrong single-answer question', () => {
    const g = gradeAttempt([single], [{ questionId: 'q1', choiceIds: ['b'] }]);

    expect(g.results[0].isCorrect).toBe(false);
    expect(g.results[0].wronglySelectedIds).toEqual(['b']);
    expect(g.results[0].missedCorrectIds).toEqual(['a']);
    expect(g.score).toBe(0);
  });

  describe('multi-answer is exact set match', () => {
    it('accepts exactly the correct set', () => {
      const g = gradeAttempt(
        [multi],
        [{ questionId: 'q2', choiceIds: ['w', 'x', 'y'] }],
      );

      expect(g.results[0].isCorrect).toBe(true);
      expect(g.score).toBe(100);
    });

    it('ignores the order choices were sent in', () => {
      const g = gradeAttempt(
        [multi],
        [{ questionId: 'q2', choiceIds: ['y', 'w', 'x'] }],
      );

      expect(g.results[0].isCorrect).toBe(true);
    });

    it('scores zero for a partially correct answer', () => {
      const g = gradeAttempt(
        [multi],
        [{ questionId: 'q2', choiceIds: ['w', 'x'] }],
      );

      expect(g.results[0].isCorrect).toBe(false);
      expect(g.results[0].missedCorrectIds).toEqual(['y']);
      expect(g.results[0].wronglySelectedIds).toEqual([]);
    });

    it('scores zero when everything correct is ticked plus a wrong one', () => {
      const g = gradeAttempt(
        [multi],
        [{ questionId: 'q2', choiceIds: ['w', 'x', 'y', 'z'] }],
      );

      expect(g.results[0].isCorrect).toBe(false);
      expect(g.results[0].missedCorrectIds).toEqual([]);
      expect(g.results[0].wronglySelectedIds).toEqual(['z']);
    });

    it('separates missed from wrongly-selected so the UI can explain the zero', () => {
      const g = gradeAttempt(
        [multi],
        [{ questionId: 'q2', choiceIds: ['w', 'z'] }],
      );

      expect(g.results[0].missedCorrectIds).toEqual(['x', 'y']);
      expect(g.results[0].wronglySelectedIds).toEqual(['z']);
    });
  });

  describe('scoring', () => {
    it('is the share of fully correct questions, rounded', () => {
      const g = gradeAttempt(
        [single, multi],
        [
          { questionId: 'q1', choiceIds: ['a'] },
          { questionId: 'q2', choiceIds: ['w'] },
        ],
      );

      expect(g.correctCount).toBe(1);
      expect(g.totalQuestions).toBe(2);
      expect(g.score).toBe(50);
    });

    it('rounds a third to 33', () => {
      const third: GradableQuestion = { ...single, id: 'q3' };
      const other: GradableQuestion = { ...single, id: 'q4' };
      const g = gradeAttempt(
        [single, third, other],
        [{ questionId: 'q1', choiceIds: ['a'] }],
      );

      expect(g.score).toBe(33);
    });

    it('treats an omitted question as skipped, not as an error', () => {
      const g = gradeAttempt([single, multi], []);

      expect(g.score).toBe(0);
      expect(g.results).toHaveLength(2);
      expect(g.results[0].selectedChoiceIds).toEqual([]);
      expect(g.results[0].isCorrect).toBe(false);
    });

    it('never marks an empty selection correct', () => {
      // Even if a question somehow had no correct choices, silence is not
      // an answer.
      const none: GradableQuestion = {
        ...single,
        id: 'q5',
        choices: [{ id: 'a', isCorrect: false }],
      };
      const g = gradeAttempt([none], [{ questionId: 'q5', choiceIds: [] }]);

      expect(g.results[0].isCorrect).toBe(false);
    });
  });
});

describe('validateSubmission', () => {
  const questions = [single, multi];

  it('accepts a well-formed submission', () => {
    expect(
      validateSubmission(questions, [
        { questionId: 'q1', choiceIds: ['a'] },
        { questionId: 'q2', choiceIds: ['w', 'x'] },
      ]),
    ).toEqual([]);
  });

  it('rejects a question from another quiz', () => {
    const problems = validateSubmission(questions, [
      { questionId: 'not-in-quiz', choiceIds: ['a'] },
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('does not belong to this quiz');
  });

  it('rejects a choice belonging to a different question', () => {
    // 'w' is a choice of q2, sent as an answer to q1.
    const problems = validateSubmission(questions, [
      { questionId: 'q1', choiceIds: ['w'] },
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('do not belong to question');
  });

  it('rejects the same question answered twice', () => {
    const problems = validateSubmission(questions, [
      { questionId: 'q1', choiceIds: ['a'] },
      { questionId: 'q1', choiceIds: ['b'] },
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('answered twice');
  });

  it('rejects duplicate choices within one answer', () => {
    const problems = validateSubmission(questions, [
      { questionId: 'q2', choiceIds: ['w', 'w'] },
    ]);

    expect(problems[0]).toContain('same choice more than once');
  });

  it('rejects several choices on a single-answer question', () => {
    const problems = validateSubmission(questions, [
      { questionId: 'q1', choiceIds: ['a', 'b'] },
    ]);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('single-answer');
  });

  it('allows several choices on a multi-answer question', () => {
    expect(
      validateSubmission(questions, [
        { questionId: 'q2', choiceIds: ['w', 'x', 'y'] },
      ]),
    ).toEqual([]);
  });

  it('allows an empty selection', () => {
    expect(
      validateSubmission(questions, [{ questionId: 'q1', choiceIds: [] }]),
    ).toEqual([]);
  });

  it('reports every problem at once', () => {
    const problems = validateSubmission(questions, [
      { questionId: 'q1', choiceIds: ['a', 'b'] },
      { questionId: 'nope', choiceIds: [] },
    ]);

    expect(problems.length).toBeGreaterThan(1);
  });
});
