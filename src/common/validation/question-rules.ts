/**
 * The single definition of a well-formed question, shared by the quiz admin
 * endpoints (B5) and the course publish guard (B3) so a course can never be
 * published with a quiz the editor would have rejected.
 *
 * Questions are multi-answer (plan §7.0), which is why `multiple` and the
 * number of correct choices have to agree.
 */
export interface QuestionShape {
  text: string;
  multiple: boolean;
  choices: { isCorrect: boolean }[];
}

/** Returns a human-readable problem, or null when the question is valid. */
export function checkQuestion(question: QuestionShape): string | null {
  const { choices, multiple } = question;
  const correct = choices.filter((c) => c.isCorrect).length;

  if (choices.length < 2) {
    return 'must offer at least 2 choices';
  }

  if (correct === 0) {
    return 'must have at least one correct choice';
  }

  // Every choice correct means the question grades trivially.
  if (correct === choices.length) {
    return 'cannot have every choice marked correct';
  }

  if (!multiple && correct !== 1) {
    return `is single-answer but has ${correct} correct choices — set "multiple": true or fix the choices`;
  }

  if (multiple && correct < 2) {
    return 'is multi-answer but has only one correct choice — set "multiple": false';
  }

  return null;
}

export function checkQuestions(
  questions: QuestionShape[],
  labelPrefix = 'Question',
): string[] {
  return questions
    .map((q, i) => {
      const problem = checkQuestion(q);
      return problem
        ? `${labelPrefix} ${i + 1} ("${truncate(q.text)}") ${problem}`
        : null;
    })
    .filter((m): m is string => m !== null);
}

function truncate(text: string, max = 50): string {
  return text.length > max ? `${text.slice(0, max)}...` : text;
}
