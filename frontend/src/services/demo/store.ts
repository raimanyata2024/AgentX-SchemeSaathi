import type { UserProfile } from '@/types';
import { MOCK_USER_PROFILE } from '../mock/mockData';

/** Small persisted key/value store so demo data survives page reloads. */
const PREFIX = 'scheme_saathi_demo_';

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: demo continues in-memory */
  }
}

export function getDemoProfile(): UserProfile {
  return load<UserProfile>('profile', { ...MOCK_USER_PROFILE });
}

export function setDemoProfile(p: UserProfile): UserProfile {
  save('profile', p);
  return p;
}

export function resetDemoData(): void {
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}
