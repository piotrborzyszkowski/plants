import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  readTokens,
  writeTokens,
  clearTokens,
  resetTokenStoreForTests,
  type StoredTokens,
} from '../tokenStore';

const LEGACY_KEY = '@plantera/auth_tokens';

const secure = SecureStore as unknown as {
  isAvailableAsync: jest.Mock;
  getItemAsync: jest.Mock;
  setItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
  __reset: () => void;
};

const tokens: StoredTokens = {
  accessToken: 'access-jwt',
  idToken: 'id-jwt',
  refreshToken: 'refresh-jwt',
  expiresAt: 1_700_000_000_000,
};

beforeEach(async () => {
  secure.__reset();
  await AsyncStorage.clear();
  jest.clearAllMocks();
  secure.isAvailableAsync.mockResolvedValue(true);
  resetTokenStoreForTests();
});

describe('secure storage round-trip', () => {
  it('writes and reads back a full session', async () => {
    await writeTokens(tokens);
    await expect(readTokens()).resolves.toEqual(tokens);
  });

  it('stores each token under its own key, never as one blob', async () => {
    await writeTokens(tokens);

    const keys = secure.setItemAsync.mock.calls.map(([key]) => key);
    expect(keys).toEqual(
      expect.arrayContaining([
        'plantera.auth.accessToken',
        'plantera.auth.idToken',
        'plantera.auth.refreshToken',
        'plantera.auth.expiresAt',
      ]),
    );
    // Each value must be a single token, so none approaches the 2048-byte
    // per-value ceiling that a combined JSON blob would risk.
    for (const [, value] of secure.setItemAsync.mock.calls) {
      expect(value).not.toContain('{');
    }
  });

  it('never writes tokens to AsyncStorage when secure storage works', async () => {
    await writeTokens(tokens);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it('round-trips a session with no id or refresh token', async () => {
    await writeTokens({ ...tokens, idToken: null, refreshToken: null });
    await expect(readTokens()).resolves.toEqual({
      accessToken: 'access-jwt',
      idToken: null,
      refreshToken: null,
      expiresAt: tokens.expiresAt,
    });
  });

  it('clears a stale id token rather than leaving the old one readable', async () => {
    await writeTokens(tokens);
    await writeTokens({ ...tokens, idToken: null });
    await expect(readTokens()).resolves.toMatchObject({ idToken: null });
  });

  it('returns null when nothing is stored', async () => {
    await expect(readTokens()).resolves.toBeNull();
  });

  it('returns null when the expiry is unreadable', async () => {
    await SecureStore.setItemAsync('plantera.auth.accessToken', 'access-jwt');
    await SecureStore.setItemAsync('plantera.auth.expiresAt', 'not-a-number');
    await expect(readTokens()).resolves.toBeNull();
  });

  it('removes every key on clear', async () => {
    await writeTokens(tokens);
    await clearTokens();
    await expect(readTokens()).resolves.toBeNull();
  });
});

describe('legacy migration', () => {
  it('moves a pre-secure-store session across on first read', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(tokens));

    await expect(readTokens()).resolves.toEqual(tokens);
    // Now in the secure store...
    expect(secure.setItemAsync).toHaveBeenCalledWith(
      'plantera.auth.accessToken',
      'access-jwt',
    );
    // ...and the plaintext copy is gone.
    await expect(AsyncStorage.getItem(LEGACY_KEY)).resolves.toBeNull();
  });

  it('survives a second read after migrating', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(tokens));
    await readTokens();
    await expect(readTokens()).resolves.toEqual(tokens);
  });

  it('tolerates a legacy blob without id/refresh tokens', async () => {
    await AsyncStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({ accessToken: 'a', expiresAt: 123 }),
    );
    await expect(readTokens()).resolves.toEqual({
      accessToken: 'a',
      idToken: null,
      refreshToken: null,
      expiresAt: 123,
    });
  });

  it('discards an unparseable legacy entry instead of retrying forever', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, 'not json');

    await expect(readTokens()).resolves.toBeNull();
    await expect(AsyncStorage.getItem(LEGACY_KEY)).resolves.toBeNull();
  });

  it('discards a legacy entry missing required fields', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify({ idToken: 'only-id' }));

    await expect(readTokens()).resolves.toBeNull();
    await expect(AsyncStorage.getItem(LEGACY_KEY)).resolves.toBeNull();
  });

  it('does not consult the legacy key once a secure session exists', async () => {
    await writeTokens(tokens);
    jest.clearAllMocks();

    await readTokens();
    expect(AsyncStorage.getItem).not.toHaveBeenCalledWith(LEGACY_KEY);
  });

  it('erases the legacy copy on clear', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(tokens));
    await clearTokens();
    await expect(AsyncStorage.getItem(LEGACY_KEY)).resolves.toBeNull();
  });
});

describe('fallback when secure storage is unavailable', () => {
  beforeEach(() => {
    secure.isAvailableAsync.mockResolvedValue(false);
    resetTokenStoreForTests();
  });

  it('persists to AsyncStorage instead', async () => {
    await writeTokens(tokens);

    expect(secure.setItemAsync).not.toHaveBeenCalled();
    await expect(readTokens()).resolves.toEqual(tokens);
  });

  it('warns once so the downgrade is visible', async () => {
    await writeTokens(tokens);
    await readTokens();

    expect(console.warn).toHaveBeenCalledTimes(1);
    expect((console.warn as jest.Mock).mock.calls[0][0]).toMatch(/Secure storage/i);
  });

  it('clears from AsyncStorage', async () => {
    await writeTokens(tokens);
    await clearTokens();
    await expect(readTokens()).resolves.toBeNull();
  });

  it('falls back when the availability probe itself throws', async () => {
    secure.isAvailableAsync.mockRejectedValue(new Error('no native module'));
    resetTokenStoreForTests();

    await writeTokens(tokens);
    await expect(readTokens()).resolves.toEqual(tokens);
  });
});

describe('resilience', () => {
  it('returns null rather than throwing when reads fail', async () => {
    secure.getItemAsync.mockRejectedValue(new Error('keychain locked'));
    await expect(readTokens()).resolves.toBeNull();
  });

  it('propagates write failures so callers can react', async () => {
    secure.setItemAsync.mockRejectedValue(new Error('keychain full'));
    await expect(writeTokens(tokens)).rejects.toThrow('keychain full');
  });

  it('does not throw when clearing fails', async () => {
    secure.deleteItemAsync.mockRejectedValue(new Error('keychain locked'));
    await expect(clearTokens()).resolves.toBeUndefined();
  });
});
