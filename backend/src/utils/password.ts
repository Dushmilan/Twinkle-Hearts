import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function comparePassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }

  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }

  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }

  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number');
  }

  // Note: `\/` is required — an unescaped `/` would terminate the regex literal
  // (no-useless-escape does not account for this inside character classes).
  // eslint-disable-next-line no-useless-escape
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function generateRandomPassword(length: number = 12): string {
  const charset =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+';
  let password = '';

  password += 'A';
  password += 'a';
  password += '1';
  password += '!';

  const randomValues = new Uint32Array(length - password.length);
  crypto.getRandomValues(randomValues);

  for (let i = 0; i < randomValues.length; i++) {
    password += charset.charAt(randomValues[i] % charset.length);
  }

  const shuffleArray = password.split('');
  const shuffleValues = new Uint32Array(shuffleArray.length);
  crypto.getRandomValues(shuffleValues);

  for (let i = shuffleArray.length - 1; i > 0; i--) {
    const j = shuffleValues[i] % (i + 1);
    [shuffleArray[i], shuffleArray[j]] = [shuffleArray[j], shuffleArray[i]];
  }

  return shuffleArray.join('');
}
