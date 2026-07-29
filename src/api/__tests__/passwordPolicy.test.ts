import {
  validatePassword,
  describePasswordProblems,
  PASSWORD_MIN_LENGTH,
} from '../passwordPolicy';

describe('validatePassword', () => {
  it('accepts a password meeting every rule', () => {
    expect(validatePassword('Hunter2xy')).toEqual({ valid: true, problems: [] });
  });

  it('accepts without requiring a symbol', () => {
    // The pool sets symbols as optional; requiring one locally would
    // reject passwords Cognito accepts.
    expect(validatePassword('Abcdefg1').valid).toBe(true);
  });

  it('accepts a symbol-containing password too', () => {
    expect(validatePassword('Abcdefg1!').valid).toBe(true);
  });

  it.each([
    ['Ab1cd', ['tooShort']],
    ['ABCDEFG1', ['missingLowercase']],
    ['abcdefg1', ['missingUppercase']],
    ['Abcdefgh', ['missingNumber']],
  ])('flags %s', (password, expected) => {
    const result = validatePassword(password);
    expect(result.valid).toBe(false);
    expect(result.problems).toEqual(expected);
  });

  it('reports every unmet rule at once', () => {
    expect(validatePassword('abc').problems).toEqual([
      'tooShort',
      'missingUppercase',
      'missingNumber',
    ]);
  });

  it('rejects an empty password with all four problems', () => {
    expect(validatePassword('').problems).toHaveLength(4);
  });

  it(`treats exactly ${PASSWORD_MIN_LENGTH} characters as long enough`, () => {
    expect(validatePassword('Abcdefg1')).toEqual({ valid: true, problems: [] });
    expect(validatePassword('Abcdef1').problems).toContain('tooShort');
  });

  it('counts non-ASCII characters toward the length', () => {
    expect(validatePassword('Pässwörd1').valid).toBe(true);
  });
});

describe('describePasswordProblems', () => {
  it('is empty when there is nothing to say', () => {
    expect(describePasswordProblems([])).toBe('');
  });

  it('renders a single problem as a sentence', () => {
    expect(describePasswordProblems(['missingNumber'])).toBe(
      'Password must include a number.',
    );
  });

  it('joins two problems with "and"', () => {
    expect(describePasswordProblems(['missingUppercase', 'missingNumber'])).toBe(
      'Password must include an uppercase letter and include a number.',
    );
  });

  it('comma-separates three or more, with a trailing "and"', () => {
    expect(
      describePasswordProblems(['tooShort', 'missingUppercase', 'missingNumber']),
    ).toBe(
      'Password must be at least 8 characters, include an uppercase letter and include a number.',
    );
  });
});
