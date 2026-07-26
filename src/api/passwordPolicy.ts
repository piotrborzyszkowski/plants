/**
 * The Cognito user pool's password policy, mirrored on the device.
 *
 * Checking locally before calling Cognito is purely a UX decision: the
 * pool is still the authority and will reject a bad password with
 * `InvalidPasswordException`, but round-tripping to AWS to tell someone
 * their password needs a digit is a poor experience.
 *
 * Keep this in sync with the pool's configured policy:
 * min 8 characters, at least one lowercase, one uppercase and one
 * number. **Symbols are not required.**
 */

export const PASSWORD_MIN_LENGTH = 8;

export type PasswordProblem =
  | 'tooShort'
  | 'missingLowercase'
  | 'missingUppercase'
  | 'missingNumber';

export interface PasswordPolicyResult {
  valid: boolean;
  /** Every unmet rule, in the order they're listed to the user. */
  problems: PasswordProblem[];
}

/** One-line summary of the rules, for a hint under the password field. */
export const PASSWORD_RULE_HINT =
  `At least ${PASSWORD_MIN_LENGTH} characters, including an uppercase letter, ` +
  'a lowercase letter and a number.';

const PROBLEM_TEXT: Record<PasswordProblem, string> = {
  tooShort: `be at least ${PASSWORD_MIN_LENGTH} characters`,
  missingLowercase: 'include a lowercase letter',
  missingUppercase: 'include an uppercase letter',
  missingNumber: 'include a number',
};

/** Check a password against the pool policy. */
export function validatePassword(password: string): PasswordPolicyResult {
  const problems: PasswordProblem[] = [];

  if (password.length < PASSWORD_MIN_LENGTH) problems.push('tooShort');
  if (!/[a-z]/.test(password)) problems.push('missingLowercase');
  if (!/[A-Z]/.test(password)) problems.push('missingUppercase');
  if (!/[0-9]/.test(password)) problems.push('missingNumber');

  return { valid: problems.length === 0, problems };
}

/**
 * Turn unmet rules into one sentence, e.g.
 * "Password must include an uppercase letter and a number."
 */
export function describePasswordProblems(problems: PasswordProblem[]): string {
  if (problems.length === 0) return '';

  const parts = problems.map((problem) => PROBLEM_TEXT[problem]);
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;

  return `Password must ${list}.`;
}
