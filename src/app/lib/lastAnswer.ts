/** The last good answer of a page's data, kept in memory so coming back shows it at once while a fresh one loads. Keys carry the account and factory. */
const answers = new Map<string, unknown>();
export const lastAnswer = <T>(key: string | null | undefined) => key ? answers.get(key) as T | undefined : undefined;
export function keepAnswer(key: string, value: unknown) {
  answers.delete(key); answers.set(key, value);
  if (answers.size > 40) answers.delete(answers.keys().next().value!);
}
export const forgetAnswers = () => answers.clear();
