jest.mock('../httpClient', () => ({
  getJson: jest.fn(),
  postJson: jest.fn(),
  patchJson: jest.fn(),
}));

import { listSpecies, getSpecies, SPECIES_PAGE_LIMIT_MAX } from '../speciesClient';
import { getJson } from '../httpClient';

const getJsonMock = getJson as jest.Mock;

const item = {
  speciesId: 's1',
  commonName: 'Fern',
  scientificName: 'Polypodiopsida',
};

beforeEach(() => {
  jest.clearAllMocks();
  getJsonMock.mockResolvedValue({ items: [item], nextCursor: null });
});

describe('listSpecies', () => {
  it('is a public route — no bearer token', async () => {
    await listSpecies();
    expect(getJsonMock).toHaveBeenCalledWith('/v2/species', { skipAuth: true });
  });

  it('sends no query string when unfiltered', async () => {
    await listSpecies();
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species');
  });

  it('url-encodes the search term', async () => {
    await listSpecies({ search: 'spider plant & friends' });
    expect(getJsonMock.mock.calls[0][0]).toBe(
      '/v2/species?search=spider%20plant%20%26%20friends',
    );
  });

  it('ignores a blank search term', async () => {
    await listSpecies({ search: '   ' });
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species');
  });

  it('passes the cursor through, encoded', async () => {
    await listSpecies({ cursor: 'abc/def==' });
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species?cursor=abc%2Fdef%3D%3D');
  });

  it('omits a null cursor', async () => {
    await listSpecies({ cursor: null });
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species');
  });

  it('combines every parameter', async () => {
    await listSpecies({ search: 'fern', limit: 5, cursor: 'c1' });
    expect(getJsonMock.mock.calls[0][0]).toBe(
      '/v2/species?search=fern&limit=5&cursor=c1',
    );
  });

  it(`clamps the limit to the server maximum of ${SPECIES_PAGE_LIMIT_MAX}`, async () => {
    await listSpecies({ limit: 5_000 });
    expect(getJsonMock.mock.calls[0][0]).toBe(
      `/v2/species?limit=${SPECIES_PAGE_LIMIT_MAX}`,
    );
  });

  it('clamps a nonsensical limit up to 1', async () => {
    await listSpecies({ limit: 0 });
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species?limit=1');
  });

  it('truncates a fractional limit', async () => {
    await listSpecies({ limit: 7.9 });
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species?limit=7');
  });

  it('returns the page and its cursor', async () => {
    getJsonMock.mockResolvedValue({ items: [item], nextCursor: 'next-1' });
    await expect(listSpecies()).resolves.toEqual({
      items: [item],
      nextCursor: 'next-1',
    });
  });

  it('normalises a bare array into a single complete page', async () => {
    // Tolerance for the older envelope; see the note in speciesClient.
    getJsonMock.mockResolvedValue([item]);
    await expect(listSpecies()).resolves.toEqual({ items: [item], nextCursor: null });
  });

  it('normalises a page missing its fields', async () => {
    getJsonMock.mockResolvedValue({});
    await expect(listSpecies()).resolves.toEqual({ items: [], nextCursor: null });
  });

  it('treats an absent nextCursor as the last page', async () => {
    getJsonMock.mockResolvedValue({ items: [item] });
    await expect(listSpecies()).resolves.toMatchObject({ nextCursor: null });
  });
});

describe('getSpecies', () => {
  it('fetches one species without auth', async () => {
    getJsonMock.mockResolvedValue(item);
    await expect(getSpecies('s1')).resolves.toEqual(item);
    expect(getJsonMock).toHaveBeenCalledWith('/v2/species/s1', { skipAuth: true });
  });

  it('encodes an id with path-unsafe characters', async () => {
    await getSpecies('genus/species #2');
    expect(getJsonMock.mock.calls[0][0]).toBe('/v2/species/genus%2Fspecies%20%232');
  });
});
