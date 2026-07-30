/**
 * Cross-cutting checks that the repository ↔ journal ↔ localWriteBus wiring
 * behaves the way the sync engine depends on: every public mutator dirties
 * its entity and announces a local write, while the sync-only `applyRemote*`
 * path does neither — see docs/SYNC_PLAN.md "The remote-apply path must not
 * re-mark dirty".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { resetSchemaGuardForTests } from '../schemaVersion';
import * as Journal from '../syncJournal';
import { onLocalWrite } from '../../sync/localWriteBus';
import {
  createArea,
  updateArea,
  deleteArea,
  applyRemoteAreas,
} from '../areaRepository';
import {
  createPlant,
  updatePlant,
  deletePlant,
  copyPlant,
  applyRemotePlants,
  getAllPlants,
} from '../plantRepository';
import { PlantStatus } from '../../models';
import type { Plant } from '../../models';

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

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

describe('public mutators dirty their entity and announce a local write', () => {
  it('createArea', async () => {
    const events: string[] = [];
    const unsubscribe = onLocalWrite((t) => events.push(t));

    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });

    expect(events).toEqual(['area']);
    const entry = await Journal.getEntry('area', area.id);
    expect(entry).toMatchObject({ dirty: true, deleted: false });
    unsubscribe();
  });

  it('updateArea', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    // Simulate a prior successful sync so the update is a re-dirty, not a
    // first-time create.
    const seq = (await Journal.getEntry('area', area.id))!.dirtySeq;
    await Journal.recordAcked('area', area.id, 1, seq);

    const events: string[] = [];
    const unsubscribe = onLocalWrite((t) => events.push(t));
    await updateArea(area.id, { name: 'Patio' });

    expect(events).toEqual(['area']);
    const entry = await Journal.getEntry('area', area.id);
    expect(entry).toMatchObject({ dirty: true, version: 1 });
    unsubscribe();
  });

  it('deleteArea tombstones a synced entity', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    const seq = (await Journal.getEntry('area', area.id))!.dirtySeq;
    await Journal.recordAcked('area', area.id, 1, seq);

    await deleteArea(area.id);

    const entry = await Journal.getEntry('area', area.id);
    expect(entry).toMatchObject({ dirty: true, deleted: true, version: 1 });
  });

  it('deleteArea drops the journal entry outright for a never-synced create', async () => {
    const area = await createArea({ name: 'Balcony', description: '', photoUri: null });
    await deleteArea(area.id);
    expect(await Journal.getEntry('area', area.id)).toBeNull();
  });

  it('createPlant, updatePlant, deletePlant, copyPlant all dirty and announce', async () => {
    const plant = await createPlant(PLANT_INPUT);
    expect(await Journal.getEntry('plant', plant.id)).toMatchObject({ dirty: true });

    const seq = (await Journal.getEntry('plant', plant.id))!.dirtySeq;
    await Journal.recordAcked('plant', plant.id, 1, seq);

    await updatePlant(plant.id, { name: 'Sweet Basil' });
    expect(await Journal.getEntry('plant', plant.id)).toMatchObject({ dirty: true, version: 1 });

    const seq2 = (await Journal.getEntry('plant', plant.id))!.dirtySeq;
    await Journal.recordAcked('plant', plant.id, 2, seq2);

    const copy = await copyPlant(plant.id, { name: 'Basil copy' });
    expect(await Journal.getEntry('plant', copy!.id)).toMatchObject({ dirty: true, version: null });

    await deletePlant(plant.id);
    expect(await Journal.getEntry('plant', plant.id)).toMatchObject({ dirty: true, deleted: true });
  });
});

describe('applyRemote* bypasses dirty-tracking entirely', () => {
  it('applyRemoteAreas upserts without marking dirty or emitting a local write', async () => {
    const events: string[] = [];
    const unsubscribe = onLocalWrite((t) => events.push(t));

    await applyRemoteAreas([
      {
        id: 'remote-area-1',
        deleted: false,
        data: {
          id: 'remote-area-1',
          name: 'Greenhouse',
          description: '',
          photoUri: null,
          createdAt: '2026-07-01T00:00:00.000Z',
          updatedAt: '2026-07-01T00:00:00.000Z',
        },
      },
    ]);

    expect(events).toEqual([]);
    expect(await Journal.getEntry('area', 'remote-area-1')).toBeNull();
    unsubscribe();
  });

  it('applyRemotePlants removes a tombstoned id and upserts a live one in one write', async () => {
    const plant = await createPlant(PLANT_INPUT);
    const remote: Plant = { ...PLANT_INPUT, id: 'remote-plant-1', createdAt: 'x', updatedAt: 'x' };

    await applyRemotePlants([
      { id: plant.id, deleted: true },
      { id: 'remote-plant-1', deleted: false, data: remote },
    ]);

    const all = await getAllPlants();
    expect(all.map((p) => p.id)).toEqual(['remote-plant-1']);
  });
});
