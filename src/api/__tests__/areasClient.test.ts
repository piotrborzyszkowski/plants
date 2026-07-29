jest.mock('../httpClient', () => ({
  getJson: jest.fn(),
  postJson: jest.fn(),
  patchJson: jest.fn(),
}));

import {
  createArea,
  listAreas,
  getArea,
  updateArea,
  archiveArea,
  type AreaItem,
} from '../areasClient';
import { getJson, postJson, patchJson } from '../httpClient';

const getJsonMock = getJson as jest.Mock;
const postJsonMock = postJson as jest.Mock;
const patchJsonMock = patchJson as jest.Mock;

const area: AreaItem = {
  areaId: 'a1',
  userId: 'u1',
  name: 'Balcony',
  isArchived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  getJsonMock.mockResolvedValue(area);
  postJsonMock.mockResolvedValue(area);
  patchJsonMock.mockResolvedValue(area);
});

describe('createArea', () => {
  it('posts the input and returns the created area', async () => {
    await expect(createArea({ name: 'Balcony' })).resolves.toEqual(area);
    expect(postJsonMock).toHaveBeenCalledWith('/v2/areas', { name: 'Balcony' });
  });

  it('passes optional fields straight through', async () => {
    await createArea({ name: 'Balcony', phMin: 6, phMax: 7, lightCondition: 'part shade' });
    expect(postJsonMock.mock.calls[0][1]).toEqual({
      name: 'Balcony',
      phMin: 6,
      phMax: 7,
      lightCondition: 'part shade',
    });
  });

  it('never sends a user id — the token owns the record', async () => {
    await createArea({ name: 'Balcony' });
    expect(Object.keys(postJsonMock.mock.calls[0][1])).not.toContain('userId');
  });
});

describe('listAreas', () => {
  it('gets the collection', async () => {
    getJsonMock.mockResolvedValue([area]);
    await expect(listAreas()).resolves.toEqual([area]);
    expect(getJsonMock).toHaveBeenCalledWith('/v2/areas');
  });
});

describe('getArea', () => {
  it('fetches a bare area by default', async () => {
    await getArea('a1');
    expect(getJsonMock).toHaveBeenCalledWith('/v2/areas/a1');
  });

  it('asks for embedded plants when requested', async () => {
    await getArea('a1', { includePlants: true });
    expect(getJsonMock).toHaveBeenCalledWith('/v2/areas/a1?includePlants=true');
  });

  it('filters the embedded plants by status', async () => {
    await getArea('a1', { includePlants: true, plantStatus: 'planted' });
    expect(getJsonMock).toHaveBeenCalledWith(
      '/v2/areas/a1?includePlants=true&plantStatus=planted',
    );
  });

  it('encodes the area id', async () => {
    await getArea('a/1 2');
    expect(getJsonMock).toHaveBeenCalledWith('/v2/areas/a%2F1%202');
  });
});

describe('updateArea', () => {
  it('patches only what it is given', async () => {
    await updateArea('a1', { name: 'Terrace' });
    expect(patchJsonMock).toHaveBeenCalledWith('/v2/areas/a1', { name: 'Terrace' });
  });

  it('supports an empty patch', async () => {
    await updateArea('a1', {});
    expect(patchJsonMock).toHaveBeenCalledWith('/v2/areas/a1', {});
  });
});

describe('archiveArea', () => {
  it('POSTs to the archive sub-resource — there is no hard delete', async () => {
    await archiveArea('a1');
    expect(postJsonMock).toHaveBeenCalledWith('/v2/areas/a1/archive', {});
  });

  it('encodes the id', async () => {
    await archiveArea('a 1');
    expect(postJsonMock).toHaveBeenCalledWith('/v2/areas/a%201/archive', {});
  });
});
