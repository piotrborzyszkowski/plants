/**
 * Jest configuration.
 *
 * `jest-expo` supplies the React Native transform, the `__DEV__` global
 * and the Expo module mocks. Only the app's own `src/` tree is under
 * test — `plants/` and `chores/` are backend snapshots with their own
 * (uninstalled) dependencies.
 */
module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  // Anchored to rootDir: the repo directory is itself named "plants",
  // so a bare "/plants/" would ignore the entire tree.
  testPathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/plants/',
    '<rootDir>/chores/',
  ],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/index.ts',
    '!src/**/*.d.ts',
  ],
};
