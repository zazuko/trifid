import { match, rejects, strictEqual } from 'node:assert';

/**
 * Assert that a promise is rejected.
 *
 * @param promise The promise that should be rejected.
 * @param message If set, the expected error message: a string must be equal to
 *   it, a regular expression must match it.
 * @returns A promise that resolves when the assertion is done; it must be
 *   awaited (or returned), otherwise a failure is not reported by the test.
 */
export const assertRejection = async (
  promise: Promise<unknown>,
  message?: string | RegExp,
): Promise<void> => {
  await rejects(promise, (error: unknown) => {
    if (message !== undefined) {
      const actual = error instanceof Error ? error.message : String(error);
      if (typeof message === 'string') {
        strictEqual(actual, message);
      } else {
        match(actual, message);
      }
    }
    return true;
  });
};
