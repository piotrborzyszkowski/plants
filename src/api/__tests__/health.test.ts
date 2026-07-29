jest.mock('../httpClient', () => ({
  getJson: jest.fn(),
  postJson: jest.fn(),
  patchJson: jest.fn(),
}));

import { getHealth } from '../health';
import { getJson } from '../httpClient';

const getJsonMock = getJson as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  getJsonMock.mockResolvedValue({ status: 'ok', timestamp: '2026-07-26T00:00:00.000Z' });
});

describe('getHealth', () => {
  it('probes the unauthenticated route outside /v2', async () => {
    await getHealth();
    expect(getJsonMock).toHaveBeenCalledWith('/health', {
      skipAuth: true,
      retries: 0,
    });
  });

  it('returns the service status', async () => {
    await expect(getHealth()).resolves.toEqual({
      status: 'ok',
      timestamp: '2026-07-26T00:00:00.000Z',
    });
  });

  it('reports the first failure rather than retrying behind a backoff', async () => {
    // A probe that hides an outage for 7 seconds defeats its purpose.
    getJsonMock.mockRejectedValue(new Error('offline'));
    await expect(getHealth()).rejects.toThrow('offline');
    expect(getJsonMock).toHaveBeenCalledTimes(1);
  });
});
