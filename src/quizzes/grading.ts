/**
 * Multi-answer grading, kept pure so the rules can be unit-tested and reasoned
 * about without a database (plan §3b).
 *
 * Verdict per question is EXACT SET MATCH — all or nothing. Ticking 2 of 3
 * correct choices scores zero, and so does ticking all 3 correct plus a wrong
 * one. It is the standard behaviour and the only one that is honestly
 * describable in the UI as "select all that apply".
 *
 * Partial credit would be `(hits - falsePositives) / correctCount`; it lives
 * in one place either way, so switching later is a small change.
 */

export interface GradableChoice {
  id: string;
  isCorrect: boolean;
}

export interface GradableQuestion {
  id: string;
  text: string;
  multiple: boolean;
  position: number;
  choices: GradableChoice[];
}

export interface SubmittedAnswer {
  questionId: string;
  choiceIds: string[];
}

export interface QuestionResult {
  questionId: string;
  text: string;
  multiple: boolean;
  position: number;
  selectedChoiceIds: string[];
  correctChoiceIds: string[];
  /** Correct answers the learner did not tick. */
  missedCorrectIds: string[];
  /** Ticked answers that were wrong. */
  wronglySelectedIds: string[];
  isCorrect: boolean;
}

export interface GradeResult {
  score: number;
  correctCount: number;
  totalQuestions: number;
  results: QuestionResult[];
}

/**
 * Structural problems that make the whole submission invalid. Returned as a
 * list rather than thrown so the caller can surface them all at once, in the
 * same string-array shape ValidationPipe uses.
 */
export function validateSubmission(
  questions: GradableQuestion[],
  answers: SubmittedAnswer[],
): string[] {
  const problems: string[] = [];
  const byId = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();

  for (const answer of answers) {
    const question = byId.get(answer.questionId);

    // Guards against pointing an answer at a question in a different quiz.
    if (!question) {
      problems.push(
        `Question ${answer.questionId} does not belong to this quiz`,
      );
      continue;
    }

    if (seen.has(answer.questionId)) {
      problems.push(`Question ${answer.questionId} was answered twice`);
      continue;
    }
    seen.add(answer.questionId);

    const unique = new Set(answer.choiceIds);
    if (unique.size !== answer.choiceIds.length) {
      problems.push(
        `Question ${answer.questionId} lists the same choice more than once`,
      );
    }

    const validChoiceIds = new Set(question.choices.map((c) => c.id));
    const foreign = [...unique].filter((id) => !validChoiceIds.has(id));
    if (foreign.length > 0) {
      // Same guard one level down: a choice from another question would
      // otherwise be stored as an answer to this one.
      problems.push(
        `Choices ${foreign.join(', ')} do not belong to question ${answer.questionId}`,
      );
    }

    if (!question.multiple && unique.size > 1) {
      problems.push(
        `Question ${answer.questionId} is single-answer but ${unique.size} choices were selected`,
      );
    }
  }

  return problems;
}

export function gradeAttempt(
  questions: GradableQuestion[],
  answers: SubmittedAnswer[],
): GradeResult {
  const submitted = new Map(answers.map((a) => [a.questionId, a.choiceIds]));

  const results = questions.map<QuestionResult>((question) => {
    // A question left out of the payload counts as an empty selection rather
    // than an error, so a learner can deliberately skip one.
    const selected = new Set(submitted.get(question.id) ?? []);
    const correct = new Set(
      question.choices.filter((c) => c.isCorrect).map((c) => c.id),
    );

    const missedCorrectIds = [...correct].filter((id) => !selected.has(id));
    const wronglySelectedIds = [...selected].filter((id) => !correct.has(id));

    return {
      questionId: question.id,
      text: question.text,
      multiple: question.multiple,
      position: question.position,
      selectedChoiceIds: [...selected],
      correctChoiceIds: [...correct],
      missedCorrectIds,
      wronglySelectedIds,
      // Exact set match: nothing missed and nothing extra.
      isCorrect:
        selected.size > 0 &&
        missedCorrectIds.length === 0 &&
        wronglySelectedIds.length === 0,
    };
  });

  const correctCount = results.filter((r) => r.isCorrect).length;

  return {
    score:
      questions.length > 0
        ? Math.round((correctCount / questions.length) * 100)
        : 0,
    correctCount,
    totalQuestions: questions.length,
    results,
  };
}
