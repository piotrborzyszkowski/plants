/**
 * Global test setup.
 *
 * Provides in-memory doubles for the two native stores the app persists
 * to, so storage-backed modules can be exercised for real (write, read
 * back, migrate) instead of being mocked call-by-call in each suite.
 *
 * Both doubles keep their data on `globalThis`, deliberately: suites use
 * `jest.resetModules()` to get a fresh copy of modules that cache the
 * session in memory, and storage that lives inside the module factory
 * would be wiped along with it — the opposite of how a real device
 * behaves across an app restart.
 */

// ── AsyncStorage ───────────────────────────────────────────────────

jest.mock('@react-native-async-storage/async-storage', () => {
  const globals = globalThis as unknown as { __asyncStore?: Record<string, string> };
  globals.__asyncStore ??= {};
  const store = () => globals.__asyncStore as Record<string, string>;

  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store()[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store()[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store()[key];
      }),
      clear: jest.fn(async () => {
        globals.__asyncStore = {};
      }),
      getAllKeys: jest.fn(async () => Object.keys(store())),
    },
  };
});

// ── expo-secure-store ──────────────────────────────────────────────

jest.mock('expo-secure-store', () => {
  const globals = globalThis as unknown as { __secureStore?: Record<string, string> };
  globals.__secureStore ??= {};
  const store = () => globals.__secureStore as Record<string, string>;

  return {
    __esModule: true,
    isAvailableAsync: jest.fn(async () => true),
    getItemAsync: jest.fn(async (key: string) => store()[key] ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store()[key] = value;
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      delete store()[key];
    }),
    /** Wipe the double between tests. */
    __reset: () => {
      globals.__secureStore = {};
    },
  };
});

// ── expo-constants ─────────────────────────────────────────────────

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { hostUri: 'localhost:8081' } },
}));

// Keep test output clean; suites that care assert on these explicitly.
jest.spyOn(console, 'error').mockImplementation(() => {});
jest.spyOn(console, 'warn').mockImplementation(() => {});
