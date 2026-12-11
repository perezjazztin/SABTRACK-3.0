export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;

export interface PasswordCheck {
  id: 'length' | 'uppercase' | 'lowercase' | 'number';
  label: string;
  met: boolean;
}

export interface PasswordEvaluation {
  valid: boolean;
  checks: PasswordCheck[];
  missing: string[];
  errorMessage: string | null;
  strength: {
    level: 0 | 1 | 2 | 3 | 4;
    label: '' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  };
}

/**
 * Evaluates SABTRACK's mandatory password policy and separates minimum compliance
 * from overall strength (special characters remain optional).
 */
export function evaluatePasswordPolicy(password: string): PasswordEvaluation {
  const checks: PasswordCheck[] = [
    { id: 'length', label: 'At least 6 characters', met: password.length >= MIN_PASSWORD_LENGTH },
    { id: 'uppercase', label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { id: 'lowercase', label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { id: 'number', label: 'One number', met: /[0-9]/.test(password) },
  ];

  const missing: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) missing.push('at least 6 characters');
  if (!/[A-Z]/.test(password)) missing.push('one uppercase letter');
  if (!/[a-z]/.test(password)) missing.push('one lowercase letter');
  if (!/[0-9]/.test(password)) missing.push('one number');

  const tooLong = password.length > MAX_PASSWORD_LENGTH;
  const valid = missing.length === 0 && !tooLong;

  let errorMessage: string | null = null;
  if (tooLong) {
    errorMessage = `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`;
  } else if (missing.length > 0) {
    errorMessage = `Password must include ${missing.join(', ')}.`;
  }

  let level: 0 | 1 | 2 | 3 | 4 = 0;
  let label: '' | 'Weak' | 'Fair' | 'Good' | 'Strong' = '';

  if (password.length > 0) {
    const hasSymbol = /[^A-Za-z0-9]/.test(password);
    if (!valid) {
      level = 1;
      label = 'Weak';
    } else if (password.length >= 12 || (password.length >= 10 && hasSymbol)) {
      level = 4;
      label = 'Strong';
    } else if (password.length >= 8 || hasSymbol) {
      level = 3;
      label = 'Good';
    } else {
      level = 2;
      label = 'Fair';
    }
  }

  return {
    valid,
    checks,
    missing,
    errorMessage,
    strength: { level, label },
  };
}
