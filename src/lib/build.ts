/**
 * The deployed commit, for the one line in the footer that says which build is
 * on screen. Vite replaces `__COMMIT__` at build time; under the test runner the
 * identifier does not exist, so it reads `dev`.
 */
export const COMMIT: string = typeof __COMMIT__ === 'undefined' ? 'dev' : __COMMIT__
