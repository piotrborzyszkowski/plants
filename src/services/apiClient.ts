/**
 * HTTP client for the Plants API v2.
 *
 * Base URL is a placeholder — set API_BASE_URL in src/config/api.ts.
 * Every request attaches the Cognito IdToken from AsyncStorage.
 *
 * All functions throw on non-2xx responses; callers should catch and
 * fall back to local storage when the API is unavailable.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../config/api';

const ID_TOKEN_KEY = '@plantera/auth_id_token';

async function getIdToken(): Promise<string | null> {
  return AsyncStorage.getItem(ID_TOKEN_KEY);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await getIdToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

export const apiClient = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
};
