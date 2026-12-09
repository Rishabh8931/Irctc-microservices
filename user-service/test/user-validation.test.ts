import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registrationValidationSchema } from '../src/utils/validations/user.validation.ts';

const validRegistration = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  password: 'correct-horse',
  confirmPassword: 'correct-horse',
};

test('validates matching registration passwords and omits confirmation from parsed data', () => {
  const result = registrationValidationSchema.parse(validRegistration);

  assert.deepEqual(result, {
    firstName: validRegistration.firstName,
    lastName: validRegistration.lastName,
    email: validRegistration.email,
    password: validRegistration.password,
  });
});

test('rejects registration when passwords do not match', () => {
  const result = registrationValidationSchema.safeParse({
    ...validRegistration,
    confirmPassword: 'different-password',
  });

  assert.equal(result.success, false);
  if (!result.success) {
    assert.ok(result.error.issues.some(
      (issue) => issue.path[0] === 'confirmPassword' && issue.message === 'Passwords do not match',
    ));
  }
});
