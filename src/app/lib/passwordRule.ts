/**
 * Matches Supabase Auth → Email → Password requirements: at least 8 characters with lowercase, uppercase,
 * a digit and a symbol. Checked in the form first so people see what is missing instead of a "weak password" error.
 */
export const PASSWORD_RULE = 'At least 8 characters, with upper and lower case letters, a number and a symbol.';
const SYMBOL = /[!@#$%^&*()_+\-=[\]{};':"|<>?,./`~\\]/;

/** Plain-words problem with the password, or '' when it meets the rule. */
export function passwordProblem(password: string): string {
  const missing: string[] = [];
  if (!/[a-z]/.test(password)) missing.push('a lowercase letter');
  if (!/[A-Z]/.test(password)) missing.push('a capital letter');
  if (!/[0-9]/.test(password)) missing.push('a number');
  if (!SYMBOL.test(password)) missing.push('a symbol such as ! or #');
  if (password.length < 8 && !missing.length) return 'Use at least 8 characters.';
  if (!missing.length) return '';
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0];
  return `${password.length < 8 ? 'Use at least 8 characters and add' : 'Add'} ${list}.`;
}
