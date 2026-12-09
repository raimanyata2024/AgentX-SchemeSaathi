import { apiClient } from './client';
import { UserProfile } from '@/types';
import { getDemoProfile, setDemoProfile } from '../demo/store';
import { logAudit } from '../demo/audit';

const merge = (data: Partial<UserProfile>): UserProfile => {
  const next = setDemoProfile({
    ...getDemoProfile(),
    ...data,
    profile_data: { ...(getDemoProfile().profile_data || {}), ...(data.profile_data || {}) },
    updated_at: new Date().toISOString(),
  });
  logAudit('profile_update', 'Citizen profile updated');
  return next;
};

export const profileService = {
  async getProfile(): Promise<UserProfile> {
    if (apiClient.isMockMode()) return getDemoProfile();
    return apiClient.get<UserProfile>('/profile');
  },

  async createProfile(data: Partial<UserProfile>): Promise<UserProfile> {
    if (apiClient.isMockMode()) return merge(data);
    return apiClient.post<UserProfile>('/profile', data);
  },

  async updateProfile(data: Partial<UserProfile>): Promise<UserProfile> {
    if (apiClient.isMockMode()) return merge(data);
    return apiClient.put<UserProfile>('/profile', data);
  },
};
