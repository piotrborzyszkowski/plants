import AsyncStorage from '@react-native-async-storage/async-storage';
import { SCHEMA_VERSION } from '../../models';
import { ensureCurrentSchema, resetSchemaGuardForTests } from '../schemaVersion';
import { createPlant, getAllPlants } from '../plantRepository';
import { readTokens, writeTokens } from '../../api/tokenStore';

const PREFIX = '@plantera/';

/** Write raw JSON at a storage key, as an older build would have. */
async function seed(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
}

async function read(key: string): Promise<unknown> {
  const raw = await AsyncStorage.getItem(PREFIX + key);
  return raw == null ? null : JSON.parse(raw);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

describe('version mismatch', () => {
  it('drops domain data written at an older version', async () => {
    await seed('schema/version', SCHEMA_VERSION - 1);
    await seed('plants', [{ id: 'old' }]);
    await seed('areas', [{ id: 'old-area' }]);
    await seed('reminders', [{ id: 'old-reminder' }]);

    await ensureCurrentSchema();

    expect(await read('plants')).toBeNull();
    expect(await read('areas')).toBeNull();
    expect(await read('reminders')).toBeNull();
    expect(await read('schema/version')).toBe(SCHEMA_VERSION);
  });

  it('drops the sync watermark in the same sweep as the domain rows it describes', async () => {
    // A watermark that survives a domain-data wipe makes the device
    // believe it already holds entities it just deleted — it never
    // re-downloads them. The watermark must go in the same sweep.
    await seed('schema/version', SCHEMA_VERSION - 1);
    await seed('plants', [{ id: 'old' }]);
    await seed('sync/meta', { lastSyncedVersion: 41, deviceId: 'd1' });
    await seed('sync/entities', { 'plant:old': { version: 41, dirty: false } });

    await ensureCurrentSchema();

    expect(await read('sync/meta')).toBeNull();
    expect(await read('sync/entities')).toBeNull();
  });

  it('drops data left by a build that recorded no version at all', async () => {
    // Pre-guard builds wrote plants without ever writing a version, so
    // "missing" has to mean "unknown shape", not "current".
    await seed('plants', [{ id: 'unversioned' }]);

    await ensureCurrentSchema();

    expect(await read('plants')).toBeNull();
  });

  it('keeps the signed-in session — a schema bump is not a sign-out', async () => {
    await writeTokens({
      accessToken: 'abc',
      idToken: null,
      refreshToken: 'refresh',
      expiresAt: Date.now() + 3_600_000,
    });
    await seed('schema/version', SCHEMA_VERSION - 1);

    await ensureCurrentSchema();

    expect(await readTokens()).not.toBeNull();
  });

  it('leaves data written at the current version alone', async () => {
    await seed('schema/version', SCHEMA_VERSION);
    await seed('plants', [{ id: 'current' }]);

    await ensureCurrentSchema();

    expect(await read('plants')).toEqual([{ id: 'current' }]);
  });
});

describe('running the check', () => {
  it('runs once however many callers ask', async () => {
    await Promise.all([
      ensureCurrentSchema(),
      ensureCurrentSchema(),
      ensureCurrentSchema(),
    ]);
    // One version write, not three — concurrent callers share the check
    // rather than racing to clear the same keys.
    const writes = (AsyncStorage.setItem as jest.Mock).mock.calls.filter(
      ([key]) => key === `${PREFIX}schema/version`,
    );
    expect(writes).toHaveLength(1);
  });

  it('is triggered by the first repository read, with no startup wiring', async () => {
    await seed('schema/version', SCHEMA_VERSION - 1);
    await seed('plants', [{ id: 'stale' }]);

    expect(await getAllPlants()).toEqual([]);
  });

  it('does not clear anything written after the check has run', async () => {
    // The clear happens on the way in to the write, not after it.
    await seed('schema/version', SCHEMA_VERSION - 1);
    await createPlant({ name: 'Fern' } as never);
    expect(await getAllPlants()).toEqual([expect.objectContaining({ name: 'Fern' })]);
  });
});
