/**
 * The switch that decides whether billing is served by the on-device
 * fake — the one simulated backend this app allows.
 *
 * Its default is deliberately narrow (dev, no base URL), so the escape
 * hatch is EXPO_PUBLIC_BILLING_MOCK. That variable was read through a
 * computed index into an object that never declared it, which is
 * `undefined` however the build is configured: the override silently did
 * nothing and an internal build showed "the billing API is not
 * configured" instead of the mocked flow. These pin the override down in
 * both directions.
 */

const VAR = 'EXPO_PUBLIC_BILLING_MOCK';
const BASE_URL_VAR = 'EXPO_PUBLIC_BILLING_API_BASE_URL';

const original = {
  mock: process.env[VAR],
  baseUrl: process.env[BASE_URL_VAR],
};

/** Re-import `config` with the environment as set, since it reads at import. */
function loadEnvironment(): typeof import('..')['environment'] {
  let loaded!: typeof import('..')['environment'];
  jest.isolateModules(() => {
    loaded = require('..').environment;
  });
  return loaded;
}

function setVar(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

beforeEach(() => {
  setVar(VAR, undefined);
  setVar(BASE_URL_VAR, undefined);
});

afterAll(() => {
  setVar(VAR, original.mock);
  setVar(BASE_URL_VAR, original.baseUrl);
});

describe('mockBilling', () => {
  it('is on by default in dev with no billing base URL', () => {
    expect(loadEnvironment().api.mockBilling).toBe(true);
  });

  it('is off by default once a billing base URL is configured', () => {
    setVar(BASE_URL_VAR, 'https://billing.example.com');

    expect(loadEnvironment().api.mockBilling).toBe(false);
  });

  it('is turned on by EXPO_PUBLIC_BILLING_MOCK even with a base URL set', () => {
    setVar(BASE_URL_VAR, 'https://billing.example.com');
    setVar(VAR, 'true');

    expect(loadEnvironment().api.mockBilling).toBe(true);
  });

  it('is turned off by EXPO_PUBLIC_BILLING_MOCK against the default', () => {
    setVar(VAR, 'false');

    expect(loadEnvironment().api.mockBilling).toBe(false);
  });

  it('accepts "1" as well as "true"', () => {
    setVar(BASE_URL_VAR, 'https://billing.example.com');
    setVar(VAR, '1');

    expect(loadEnvironment().api.mockBilling).toBe(true);
  });

  it('falls back to the default when the variable is set but empty', () => {
    setVar(VAR, '');

    expect(loadEnvironment().api.mockBilling).toBe(true);
  });
});
