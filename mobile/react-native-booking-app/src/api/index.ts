import { BookingApi } from './client';
import { createMockApi } from './mockApi';
import { createRestApi } from './restApi';

/**
 * Set EXPO_PUBLIC_API_URL to point the app at a real backend. Without it the app
 * runs on the built-in mock API with demo data, so it works fully offline.
 */
export function createApi(): BookingApi {
  const url = process.env.EXPO_PUBLIC_API_URL;
  return url ? createRestApi(url) : createMockApi();
}

export type { BookingApi, Session } from './client';
export * from './types';
