jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      get hostUri() {
        return (globalThis as unknown as { __hostUri?: string }).__hostUri;
      },
    },
  },
}));

type MutableEnv = Record<string, string | undefined>;

/** Load a fresh `apiConfig` with the given environment applied. */
function loadConfig(env: MutableEnv = {}, hostUri?: string) {
  jest.resetModules();
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('EXPO_PUBLIC_')) delete (process.env as MutableEnv)[key];
  }
  Object.assign(process.env, env);
  (globalThis as unknown as { __hostUri?: string }).__hostUri = hostUri;

  return (require('../config') as typeof import('../config')).apiConfig;
}

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('baseUrl', () => {
  it('defaults to the local service port', () => {
    expect(loadConfig().baseUrl).toBe('http://localhost:3002');
  });

  it('takes the configured gateway URL, prefix included', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'https://api-dev.example.eu/plants' })
        .baseUrl,
    ).toBe('https://api-dev.example.eu/plants');
  });

  it('strips a trailing slash so paths concatenate cleanly', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'https://api.example/plants/' }).baseUrl,
    ).toBe('https://api.example/plants');
  });
});

describe('localhost rewriting for devices', () => {
  it('swaps localhost for the Expo host so a phone reaches the dev machine', () => {
    const config = loadConfig(
      { EXPO_PUBLIC_API_BASE_URL: 'http://localhost:3002' },
      '192.168.1.10:8081',
    );
    expect(config.baseUrl).toBe('http://192.168.1.10:3002');
  });

  it('rewrites 127.0.0.1 the same way', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'http://127.0.0.1:3002' }, '192.168.1.10:8081')
        .baseUrl,
    ).toBe('http://192.168.1.10:3002');
  });

  it('keeps the configured port rather than the bundler port', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'http://localhost:9999' }, '10.0.0.5:8081')
        .baseUrl,
    ).toContain(':9999');
  });

  it('leaves a real host alone', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'https://api.example/plants' }, '192.168.1.10:8081')
        .baseUrl,
    ).toBe('https://api.example/plants');
  });

  it('does nothing when the Expo host is itself localhost', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'http://localhost:3002' }, 'localhost:8081')
        .baseUrl,
    ).toBe('http://localhost:3002');
  });

  it('does nothing when there is no Expo host', () => {
    expect(
      loadConfig({ EXPO_PUBLIC_API_BASE_URL: 'http://localhost:3002' }, undefined).baseUrl,
    ).toBe('http://localhost:3002');
  });
});

describe('timeouts', () => {
  it('keeps the default short — auth and CRUD calls are quick', () => {
    expect(loadConfig().timeoutMs).toBe(15_000);
  });

  it('allows the default to be tuned', () => {
    expect(loadConfig({ EXPO_PUBLIC_API_TIMEOUT_DEFAULT_MS: '5000' }).timeoutMs).toBe(
      5_000,
    );
  });

  it('gives AI calls 90 s by default', () => {
    expect(loadConfig().aiTimeoutMs).toBe(90_000);
  });

  it('honours a longer AI timeout', () => {
    expect(loadConfig({ EXPO_PUBLIC_API_TIMEOUT_MS: '120000' }).aiTimeoutMs).toBe(
      120_000,
    );
  });

  it('enforces the contract floor of 60 s on the AI timeout', () => {
    // The AI contract requires >= 60 s; a shorter setting is a
    // misconfiguration that would abort valid slow calls.
    expect(loadConfig({ EXPO_PUBLIC_API_TIMEOUT_MS: '5000' }).aiTimeoutMs).toBe(60_000);
  });

  it('falls back to the default for an unparseable value', () => {
    expect(loadConfig({ EXPO_PUBLIC_API_TIMEOUT_MS: 'soon' }).aiTimeoutMs).toBe(90_000);
  });
});

describe('cognito and locale', () => {
  it('defaults to an unconfigured pool, which keeps the app local-only', () => {
    const config = loadConfig();
    expect(config.cognito).toEqual({
      region: 'us-east-1',
      userPoolId: '',
      clientId: '',
    });
  });

  it('reads the pool from the environment', () => {
    const config = loadConfig({
      EXPO_PUBLIC_COGNITO_REGION: 'eu-north-1',
      EXPO_PUBLIC_COGNITO_USER_POOL_ID: 'eu-north-1_abc',
      EXPO_PUBLIC_COGNITO_CLIENT_ID: 'client-1',
    });
    expect(config.cognito).toEqual({
      region: 'eu-north-1',
      userPoolId: 'eu-north-1_abc',
      clientId: 'client-1',
    });
  });

  it('defaults the locale to English', () => {
    expect(loadConfig().locale).toBe('en');
    expect(loadConfig({ EXPO_PUBLIC_API_LOCALE: 'pl' }).locale).toBe('pl');
  });
});

describe('dev bearer token', () => {
  it('is null when unset', () => {
    expect(loadConfig().devBearerToken).toBeNull();
  });

  it('is picked up in development builds', () => {
    expect(loadConfig({ EXPO_PUBLIC_DEV_BEARER_TOKEN: 'jwt' }).devBearerToken).toBe(
      'jwt',
    );
  });
});
