jest.mock('../httpClient', () => ({
  getJson: jest.fn(),
  postJson: jest.fn(),
  patchJson: jest.fn(),
}));

import {
  createPlant,
  listPlants,
  getPlant,
  updatePlant,
  markPlanted,
  type PlantItem,
} from '../plantsClient';
import { getJson, postJson, patchJson } from '../httpClient';

const getJsonMock = getJson as jest.Mock;
const postJsonMock = postJson as jest.Mock;
const patchJsonMock = patchJson as jest.Mock;

const plant: PlantItem = {
  plantId: 'p1',
  userId: 'u1',
  nickname: 'Ferny',
  status: 'planned',
  isArchived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  getJsonMock.mockResolvedValue(plant);
  postJsonMock.mockResolvedValue(plant);
  patchJsonMock.mockResolvedValue(plant);
});

describe('createPlant', () => {
  it('posts the input and returns the created plant', async () => {
    await expect(createPlant({ nickname: 'Ferny' })).resolves.toEqual(plant);
    expect(postJsonMock).toHaveBeenCalledWith('/v2/plants', { nickname: 'Ferny' });
  });

  it('sends the optional links when present', async () => {
    await createPlant({ nickname: 'Ferny', areaId: 'a1', speciesId: 's1' });
    expect(postJsonMock.mock.calls[0][1]).toEqual({
      nickname: 'Ferny',
      areaId: 'a1',
      speciesId: 's1',
    });
  });
});

describe('listPlants', () => {
  it('gets the whole collection by default', async () => {
    getJsonMock.mockResolvedValue([plant]);
    await expect(listPlants()).resolves.toEqual([plant]);
    expect(getJsonMock).toHaveBeenCalledWith('/v2/plants');
  });

  it.each(['planned', 'planted', 'removed'] as const)(
    'filters by status=%s',
    async (status) => {
      await listPlants({ status });
      expect(getJsonMock).toHaveBeenCalledWith(`/v2/plants?status=${status}`);
    },
  );
});

describe('getPlant', () => {
  it('returns the { plant, species } envelope, not a bare plant', async () => {
    const detail = { plant, species: null };
    getJsonMock.mockResolvedValue(detail);

    await expect(getPlant('p1')).resolves.toEqual(detail);
    expect(getJsonMock).toHaveBeenCalledWith('/v2/plants/p1');
  });

  it('carries the species when the plant has one', async () => {
    const species = { speciesId: 's1', commonName: 'Fern', scientificName: 'P.' };
    getJsonMock.mockResolvedValue({ plant, species });

    const detail = await getPlant('p1');
    expect(detail.species).toEqual(species);
  });

  it('encodes the plant id', async () => {
    await getPlant('p 1/2');
    expect(getJsonMock).toHaveBeenCalledWith('/v2/plants/p%201%2F2');
  });
});

describe('updatePlant', () => {
  it('patches partially', async () => {
    await updatePlant('p1', { notes: 'moved indoors' });
    expect(patchJsonMock).toHaveBeenCalledWith('/v2/plants/p1', {
      notes: 'moved indoors',
    });
  });

  it('can clear the area link', async () => {
    await updatePlant('p1', { areaId: undefined });
    expect(patchJsonMock).toHaveBeenCalledWith('/v2/plants/p1', { areaId: undefined });
  });
});

describe('markPlanted', () => {
  it('POSTs to the sub-resource', async () => {
    await markPlanted('p1');
    expect(postJsonMock).toHaveBeenCalledWith('/v2/plants/p1/mark-planted', {});
  });

  it('propagates the 400 for a removed plant', async () => {
    postJsonMock.mockRejectedValue(
      Object.assign(new Error('Plant has been removed'), { status: 400 }),
    );
    await expect(markPlanted('p1')).rejects.toThrow('Plant has been removed');
  });
});
