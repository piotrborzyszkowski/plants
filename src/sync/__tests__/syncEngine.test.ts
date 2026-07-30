import { FakeSyncServer } from '../testSupport/fakeSyncServer';

const mockServerHolder: { current: FakeSyncServer } = { current: new FakeSyncServer() };

jest.mock('../../api/syncClient', () => ({
  __esModule: true,
  checkin: (...args: unknown[]) =>
    (mockServerHolder.current.checkin as (...a: unknown[]) => unknown)(...args),
  getChanges: (...args: unknown[]) =>
    (mockServerHolder.current.getChanges as (...a: unknown[]) => unknown)(...args),
  getSyncState: (...args: unknown[]) =>
    (mockServerHolder.current.getSyncState as (...a: unknown[]) => unknown)(...args),
}));

jest.mock('../../api', () => {
  const actual = jest.requireActual('../../api');
  return { ...actual, isCognitoConfigured: () => true, isSignedIn: async () => true };
});

import { sync, onSyncStateChanged, onRemoteApplied } from '../syncEngine';
import { syncConfig } from '../config';
import * as Journal from '../../storage/syncJournal';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
import { createArea, getAllAreas, updateArea, deleteArea } from '../../storage/areaRepository';
import { createPlant, getAllPlants, updatePlant } from '../../storage/plantRepository';
import { PlantStatus, SCHEMA_VERSION } from '../../models';
import { ApiError } from '../../api/errors';

/** Swap the AsyncStorage mock's backing store to simulate a different device. */
function switchToDevice(store: Record<string, string>): void {
  (globalThis as unknown as { __asyncStore: Record<string, string> }).__asyncStore = store;
  resetSchemaGuardForTests();
}

const PLANT_INPUT = {
  name: 'Basil',
  species: 'Ocimum basilicum',
  status: PlantStatus.EXISTING,
  areaId: null,
  notes: '',
  quantityMode: 'single' as const,
  quantity: null,
  plantedAt: null,
  photoUris: [],
  voiceNoteUris: [],
};

beforeEach(() => {
  mockServerHolder.current = new FakeSyncServer();
  syncConfig.enabled = true;
  switchToDevice({});
});

afterAll(() => {
  syncConfig.enabled = false;
});

describe('cold start', () => {
  it('an empty account syncs to head 0 with nothing applied', async () => {
    const outcome = await sync();
    expect(outcome).toEqual({ status: 'synced' });
    expect((await Journal.getMeta()).lastSyncedVersion).toBe(0);
  });
});

describe('offline burst and push', () => {
  it('pushes a create in one check-in and records the assigned version', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });

    await sync();

    const entry = await Journal.getEntry('area', area.id);
    expect(entry).toMatchObject({ dirty: false, version: 1 });
    expect((await Journal.getMeta()).lastSyncedVersion).toBe(1);
  });

  it('pushes several offline edits in one check-in, contiguous versions in edit order', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    const plant1 = await createPlant(PLANT_INPUT);
    const plant2 = await createPlant({ ...PLANT_INPUT, name: 'Mint' });

    await sync();

    const areaEntry = await Journal.getEntry('area', area.id);
    const p1Entry = await Journal.getEntry('plant', plant1.id);
    const p2Entry = await Journal.getEntry('plant', plant2.id);
    expect([areaEntry!.version, p1Entry!.version, p2Entry!.version]).toEqual([1, 2, 3]);
  });
});

describe('compaction', () => {
  it('collapses five edits to one entity into a single pushed version', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    await sync(); // baseline push so subsequent edits are updates, not the create

    for (let i = 0; i < 5; i++) {
      await updateArea(area.id, { name: `Balcony ${i}` });
    }
    await sync();

    const entry = await Journal.getEntry('area', area.id);
    // One create + one update version, not one version per edit.
    expect(entry!.version).toBe(2);
  });
});

describe('two devices, sequential', () => {
  it('device B sees device A’s pushed change after its own sync', async () => {
    const deviceA: Record<string, string> = {};
    const deviceB: Record<string, string> = {};

    switchToDevice(deviceA);
    await createArea({ name: 'Greenhouse', description: '', photoUri: null });
    await sync();

    switchToDevice(deviceB);
    await sync();

    const areasOnB = await getAllAreas();
    expect(areasOnB).toHaveLength(1);
    expect(areasOnB[0].name).toBe('Greenhouse');
  });

  it('device A pulls device B’s edit, then pushes its own — nothing lost', async () => {
    const deviceA: Record<string, string> = {};
    const deviceB: Record<string, string> = {};

    switchToDevice(deviceA);
    const areaOnA = await createArea({ name: 'Greenhouse', description: '', photoUri: null });
    await sync();

    switchToDevice(deviceB);
    await sync(); // adopt A's area
    const [areaOnB] = await getAllAreas();
    await updateArea(areaOnB.id, { description: 'Glass roof' });
    await sync();

    switchToDevice(deviceA);
    await createPlant(PLANT_INPUT); // A has its own pending edit
    await sync(); // pulls B's edit (behind), then pushes the plant

    const [areaFinal] = await getAllAreas();
    const plantsFinal = await getAllPlants();
    expect(areaFinal.description).toBe('Glass roof');
    expect(plantsFinal).toHaveLength(1);
    void areaOnA;
  });
});

describe('refused push (pushApplied: false)', () => {
  it('merges the behind response and re-pushes — nothing lost', async () => {
    // Force "behind" by seeding a change the local watermark doesn't know about.
    mockServerHolder.current.seed('area', 'server-area', { name: 'Server Garden' });

    const localArea = await createArea({ name: 'Mine', description: '', photoUri: null });
    const outcome = await sync();

    expect(outcome).toEqual({ status: 'synced' });
    const areas = await getAllAreas();
    expect(areas.map((a) => a.name).sort()).toEqual(['Mine', 'Server Garden']);
    const entry = await Journal.getEntry('area', localArea.id);
    expect(entry).toMatchObject({ dirty: false, version: 2 });
  });
});

describe('delete propagation and restore', () => {
  it('a delete on one device removes the entity on the other, and a restore brings it back', async () => {
    const deviceA: Record<string, string> = {};
    const deviceB: Record<string, string> = {};

    switchToDevice(deviceA);
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    await sync();

    switchToDevice(deviceB);
    await sync();
    expect(await getAllAreas()).toHaveLength(1);

    switchToDevice(deviceA);
    await deleteArea(area.id);
    await sync();

    switchToDevice(deviceB);
    await sync();
    expect(await getAllAreas()).toHaveLength(0);

    switchToDevice(deviceA);
    await createArea({ name: 'Balcony', description: '', photoUri: null }); // "restore" = push a fresh create at the same conceptual spot
    await sync();

    switchToDevice(deviceB);
    await sync();
    expect(await getAllAreas()).toHaveLength(1);
  });
});

describe('413 too many entities', () => {
  it('splits an oversized batch and completes', async () => {
    mockServerHolder.current.maxPushEntities = 5;
    for (let i = 0; i < 12; i++) {
      await createArea({ name: `Area ${i}`, description: '', photoUri: null });
    }

    const outcome = await sync();

    expect(outcome).toEqual({ status: 'synced' });
    expect(await getAllAreas()).toHaveLength(12);
    expect((await Journal.listDirty())).toHaveLength(0);
  });
});

describe('single-flight', () => {
  it('five concurrent triggers produce one run and one push', async () => {
    await createArea({ name: 'Balcony', description: '', photoUri: null });

    const results = await Promise.all([sync(), sync(), sync(), sync(), sync()]);

    for (const outcome of results) {
      expect(outcome).toEqual({ status: 'synced' });
    }
    expect(mockServerHolder.current.head).toBe(1);
  });
});

describe('403 entitlement', () => {
  it('parks the dirty set and every local row survives', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    mockServerHolder.current.queueError(() => {
      throw new ApiError(403, 'Not entitled', { required: 'plants-backup' });
    });

    const outcome = await sync();

    expect(outcome).toEqual({ status: 'skipped', reason: 'backup-unavailable' });
    expect(await getAllAreas()).toHaveLength(1);
    const entry = await Journal.getEntry('area', area.id);
    expect(entry).toMatchObject({ dirty: true });
  });
});

describe('crash mid-pull', () => {
  it('resumes an interrupted multi-page pull without skipping or duplicating', async () => {
    mockServerHolder.current.pullPageSize = 1;
    mockServerHolder.current.seed('area', 'r1', { name: 'Remote One' });
    mockServerHolder.current.seed('area', 'r2', { name: 'Remote Two' });
    // Call #1 is the checkin (succeeds, returns page 1 of the "behind"
    // response); call #2 is the getChanges for page 2 — simulate the app
    // dying right there, after page 1 was already applied.
    mockServerHolder.current.failOnCallNumber(2, () => {
      throw new ApiError(0, 'network request failed');
    });

    const first = await sync();
    expect(first.status).toBe('error');
    // A partial page must never look committed — the watermark stays put.
    expect((await Journal.getMeta()).lastSyncedVersion).toBe(0);
    expect((await Journal.getMeta()).pendingPage).toEqual({ since: 0 });

    const second = await sync();

    expect(second).toEqual({ status: 'synced' });
    const areas = await getAllAreas();
    expect(areas.map((a) => a.name).sort()).toEqual(['Remote One', 'Remote Two']);
    expect((await Journal.getMeta()).lastSyncedVersion).toBe(2);
    expect((await Journal.getMeta()).pendingPage).toBeNull();
  });
});

describe('lost response', () => {
  it('converges without duplicating when the push landed but the response was lost', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    await sync();
    expect(mockServerHolder.current.head).toBe(1);

    // Edit locally, then simulate the response to the push being lost:
    // the server-side effect happens (seeded directly, as the real
    // server would have done), but the client sees a timeout instead of
    // the 200. Per the handoff, a timeout backs off and retries same as
    // a network failure — so this resolves within the one sync() call:
    // the retry's lastSyncedVersion is now behind, and the device gets
    // its own change echoed back as an ordinary pull rather than pushing
    // a duplicate.
    await updateArea(area.id, { name: 'Patio' });
    const serverSideHead = mockServerHolder.current.head;
    mockServerHolder.current.resetCallCount();
    mockServerHolder.current.failOnCallNumber(1, () => {
      mockServerHolder.current.seed('area', area.id, { name: 'Patio' });
      throw new ApiError(0, 'timed out', { isTimeout: true });
    });

    const outcome = await sync();

    expect(outcome).toEqual({ status: 'synced' });
    const areas = await getAllAreas();
    expect(areas).toHaveLength(1);
    expect(areas[0].name).toBe('Patio');
    expect(await Journal.listDirty()).toHaveLength(0);
    // Not pushed again as a "new" version on top of the echoed one.
    expect(mockServerHolder.current.head).toBe(serverSideHead + 1);
  }, 10_000);
});

describe('unknown-field preservation', () => {
  it('round-trips a field this build does not model, through a pull then a push', async () => {
    mockServerHolder.current.seed('area', 'r1', {
      name: 'Greenhouse',
      description: '',
      // Fields our local Area model has no concept of — mirroring the
      // server's own CRUD area fields (handoff §5.2) or a newer build's
      // private keys. Must survive this build editing and re-pushing it.
      soilType: 'loam',
      isArchived: false,
    });

    await sync(); // pull it down
    const [area] = await getAllAreas();
    await updateArea(area.id, { description: 'Now with a greenhouse' });
    await sync(); // push the edit back

    const stored = mockServerHolder.current.entities.get('area:r1')!;
    expect(stored.data).toMatchObject({
      description: 'Now with a greenhouse',
      soilType: 'loam',
      isArchived: false,
    });
  });
});

describe('plant status translation', () => {
  it('translates PLANNED/EXISTING to the wire vocabulary and back', async () => {
    const plant = await createPlant({
      name: 'Basil',
      species: 'Ocimum basilicum',
      status: PlantStatus.PLANNED,
      areaId: null,
      notes: '',
      quantityMode: 'single',
      quantity: null,
      plantedAt: null,
      photoUris: [],
      voiceNoteUris: [],
    });
    await sync();

    expect(mockServerHolder.current.entities.get(`plant:${plant.id}`)!.data).toMatchObject({
      status: 'planned',
      nickname: 'Basil',
      speciesName: 'Ocimum basilicum',
    });

    await updatePlant(plant.id, { status: PlantStatus.EXISTING });
    await sync();
    expect(mockServerHolder.current.entities.get(`plant:${plant.id}`)!.data).toMatchObject({
      status: 'planted',
    });

    // A second device pulls it and reads back the local vocabulary.
    switchToDevice({});
    await sync();
    const [pulled] = await getAllPlants();
    expect(pulled.status).toBe(PlantStatus.EXISTING);
    expect(pulled.species).toBe('Ocimum basilicum');
  });
});

describe('schemaVersion guard', () => {
  it('quarantines a pulled entity from a schema newer than this build understands', async () => {
    mockServerHolder.current.seed('area', 'future', { name: 'From the future' });
    mockServerHolder.current.entities.get('area:future')!.schemaVersion = SCHEMA_VERSION + 1;

    const outcome = await sync();

    expect(outcome).toEqual({ status: 'synced' });
    expect(await getAllAreas()).toHaveLength(0);
    expect(await Journal.getEntry('area', 'future')).toBeNull();
  });
});

describe('409 RESEED_REQUIRED', () => {
  it('keeps unsynced local edits and re-establishes them after a fresh pull', async () => {
    // Seed server-side history so a fresh pull has something to bring down.
    mockServerHolder.current.seed('area', 'remote-1', { name: 'Remote garden' });
    mockServerHolder.current.oldestRetainedVersion = 1; // our watermark of 0 is now too old

    const local = await createArea({ name: 'Mine', description: '', photoUri: null });

    const outcome = await sync();

    expect(outcome).toEqual({ status: 'synced' });
    const areas = await getAllAreas();
    expect(areas.map((a) => a.name).sort()).toEqual(['Mine', 'Remote garden']);
    const entry = await Journal.getEntry('area', local.id);
    expect(entry).toMatchObject({ dirty: false });
    expect(entry!.version).toEqual(expect.any(Number));
  });
});

// ─────────────────────────────────────────────────────────────────
// Regression tests for the self-review pass. Each of these describes a
// bug that was actually present and shipped-adjacent, found by probing
// the engine rather than by reading it.
// ─────────────────────────────────────────────────────────────────

describe('reporting honestly (never claim success it did not achieve)', () => {
  it('reports incomplete — not synced — when the server keeps failing', async () => {
    await createArea({ name: 'Balcony', description: '', photoUri: null });
    mockServerHolder.current.checkin = (async () => {
      throw new ApiError(502, 'bad gateway');
    }) as unknown as typeof mockServerHolder.current.checkin;

    const outcome = await sync();

    expect(outcome).toMatchObject({ status: 'incomplete', pending: 1 });
    expect((outcome as { lastError: ApiError }).lastError).toBeInstanceOf(ApiError);
  }, 20_000);

  it('gives up on a failing server quickly enough for a person to be waiting on it', async () => {
    // A manual "Sync now" awaits this promise behind a spinner. The
    // original 1/2/4/8/16 schedule spent ~31s before admitting defeat.
    await createArea({ name: 'Balcony', description: '', photoUri: null });
    mockServerHolder.current.checkin = (async () => {
      throw new ApiError(502, 'bad gateway');
    }) as unknown as typeof mockServerHolder.current.checkin;

    const started = Date.now();
    await sync();

    expect(Date.now() - started).toBeLessThan(10_000);
  }, 20_000);

  it('reports incomplete when the bounded loop runs out with work still queued', async () => {
    mockServerHolder.current.maxPushEntities = 1;
    for (let i = 0; i < 12; i++) {
      await createArea({ name: `Area ${i}`, description: '', photoUri: null });
    }

    const outcome = await sync();

    expect(outcome).toMatchObject({ status: 'incomplete' });
    expect((outcome as { pending: number }).pending).toBeGreaterThan(0);
    // Nothing was lost — the leftovers are still dirty for the next trigger.
    expect(await Journal.listDirty()).not.toHaveLength(0);
  });

  it('still reports synced when it genuinely finished', async () => {
    await createArea({ name: 'Balcony', description: '', photoUri: null });
    expect(await sync()).toEqual({ status: 'synced' });
  });
});

describe('sync-state notifications', () => {
  it('announces a push-only cycle, which applies no remote changes at all', async () => {
    // The Account screen's "N changes waiting to upload" is driven by this.
    // Subscribing it to `remoteApplied` instead left it permanently stale
    // after a successful upload, since a pure push applies nothing.
    await createArea({ name: 'Balcony', description: '', photoUri: null });
    const stateChanges: number[] = [];
    const remoteApplied: string[][] = [];
    const unsubState = onSyncStateChanged(() => stateChanges.push(1));
    const unsubRemote = onRemoteApplied((types) => remoteApplied.push(types));

    await sync();

    expect(stateChanges.length).toBeGreaterThan(0);
    expect(remoteApplied).toEqual([]); // nothing was pulled — the point of the test
    unsubState();
    unsubRemote();
  });
});

describe('the entitlement latch is re-armable', () => {
  it('a forced sync clears backupUnavailable, so subscribing can bring sync back', async () => {
    await createArea({ name: 'Balcony', description: '', photoUri: null });
    mockServerHolder.current.queueError(() => {
      throw new ApiError(403, 'Not entitled', { required: 'plants-backup' });
    });
    expect(await sync()).toEqual({ status: 'skipped', reason: 'backup-unavailable' });
    expect((await Journal.getMeta()).backupUnavailable).toBe(true);

    // Without `force`, every later sync is a no-op forever — there is no
    // other code path in the app that clears this.
    expect(await sync()).toEqual({ status: 'skipped', reason: 'backup-unavailable' });

    const outcome = await sync({ force: true });

    expect(outcome).toEqual({ status: 'synced' });
    expect((await Journal.getMeta()).backupUnavailable).toBe(false);
    expect(await Journal.listDirty()).toHaveLength(0);
  });
});
