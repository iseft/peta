// Only the password protects the data (ADR 0004), and nobody can reset it
// without the Recovery Key, so it has to be long rather than clever.
export const MIN_PASSWORD_LENGTH = 15;

export function passwordProblem(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `At least ${MIN_PASSWORD_LENGTH} characters. A short sentence works well.`;
  }
  if (confirmation && confirmation !== password) return 'The passwords do not match';
  return null;
}
