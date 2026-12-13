import Constants from 'expo-constants';
import { Platform } from 'react-native';

const metroHost = Constants.expoConfig?.hostUri?.split(':')[0];
const configuredApi = process.env.EXPO_PUBLIC_API_URL;
const sameOrigin = configuredApi === 'same-origin' && Platform.OS === 'web';
export const apiBase = ((sameOrigin ? globalThis.location?.origin : configuredApi) ||
  (Platform.OS !== 'web' && metroHost ? 'http://' + metroHost + ':4000' : 'http://127.0.0.1:4000')).replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T>(path: string, options: {
  token?: string; method?: string; body?: unknown;
} = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiBase + '/api' + path, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.token ? { Authorization: 'Bearer ' + options.token } : {}),
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('Cannot reach the rideit API. Start the backend and check the network address.', 0);
  }
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError(body?.error ?? 'rideit could not complete this request.', response.status);
  return body as T;
}

export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

