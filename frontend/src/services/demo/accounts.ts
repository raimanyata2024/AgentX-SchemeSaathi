import type { UserProfile } from '@/types';
import { MOCK_USER_PROFILE } from '../mock/mockData';
import { load, save, setDemoProfile } from './store';
import { logAudit } from './audit';

/** Browser-local accounts for demo mode. No passwords are stored or checked. */
type Accounts = Record<string, UserProfile>;

const persona = (id: string, details: Partial<UserProfile>): UserProfile => ({
  ...MOCK_USER_PROFILE,
  id: `prof-${id}`,
  user_id: `user-${id}`,
  ...details,
});

const PERSONAS: Accounts = {
  'ramesh.farmer@example.gov.in': { ...MOCK_USER_PROFILE },
  'priya.student@example.gov.in': persona('priya', {
    full_name: 'Priya Sharma',
    date_of_birth: '2006-03-10',
    gender: 'female',
    state: 'Rajasthan',
    district: 'Jaipur',
    residence_type: 'urban',
    occupation: 'student',
    annual_family_income: 250000,
    profile_data: { caste_category: 'General' },
  }),
  'anita.artisan@example.gov.in': persona('anita', {
    full_name: 'Anita Devi',
    date_of_birth: '1990-08-22',
    gender: 'female',
    state: 'Bihar',
    district: 'Patna',
    residence_type: 'rural',
    occupation: 'artisan',
    annual_family_income: 90000,
    profile_data: { caste_category: 'SC' },
  }),
};

const key = (email: string) => email.trim().toLowerCase();
const accounts = () => load<Accounts>('accounts', {});

function activate(email: string, profile: UserProfile): UserProfile {
  save('active_account', email);
  return setDemoProfile(profile);
}

export function demoSignIn(email: string): UserProfile {
  const id = key(email);
  const profile = accounts()[id] ?? PERSONAS[id];
  if (!profile) {
    throw new Error('No account found for this email or number. Please use "New Registration" first.');
  }
  logAudit('profile_update', 'Signed in to a demo account');
  return activate(id, profile);
}

export function demoRegister(email: string, fullName: string): UserProfile {
  const id = key(email);
  if (accounts()[id] || PERSONAS[id]) {
    throw new Error('An account with this email or number already exists. Please log in instead.');
  }
  const now = new Date().toISOString();
  logAudit('profile_update', 'Demo account created');
  return activate(id, {
    id: `prof-${now}`,
    user_id: `user-${now}`,
    full_name: fullName,
    preferred_language: 'hi',
    created_at: now,
    updated_at: now,
  });
}

/** Back to the guest view, which browses with the sample profile. */
export function demoSignOut(): void {
  save('active_account', null);
  setDemoProfile({ ...MOCK_USER_PROFILE });
}
