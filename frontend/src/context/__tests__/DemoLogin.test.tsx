import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoRegister, demoSignIn, demoSignOut } from '@/services/demo/accounts';
import { getDemoProfile, setDemoProfile } from '@/services/demo/store';

describe('demo accounts', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
      removeItem: (k: string) => data.delete(k),
    });
    Object.defineProperty(window, 'localStorage', { value: globalThis.localStorage, configurable: true });
  });

  it('signs each sample citizen into their own profile', () => {
    demoSignIn('priya.student@example.gov.in');
    expect(getDemoProfile().full_name).toBe('Priya Sharma');
    demoSignIn('anita.artisan@example.gov.in');
    expect(getDemoProfile().full_name).toBe('Anita Devi');
  });

  it('keeps a registered account and its edits across logout', () => {
    demoRegister('new@example.com', 'New Person');
    setDemoProfile({ ...getDemoProfile(), district: 'Pune' });
    demoSignOut();
    expect(getDemoProfile().full_name).toBe('Ramesh Kumar Patel');
    demoSignIn('NEW@example.com');
    expect(getDemoProfile().district).toBe('Pune');
  });

  it('rejects unknown logins and duplicate registrations', () => {
    expect(() => demoSignIn('nobody@example.com')).toThrow(/No account/);
    demoRegister('new@example.com', 'New Person');
    expect(() => demoRegister('new@example.com', 'Again')).toThrow(/already exists/);
  });
});
