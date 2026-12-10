import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '@/types';
import { apiClient } from '@/services/api/client';
import { isAuthenticationError } from '@/utils/errors';
import { profileService } from '@/services/api/profileService';
import { authService, RegisterRequest } from '@/services/api/authService';
import { getDemoProfile } from '@/services/demo/store';
import { demoRegister, demoSignIn, demoSignOut } from '@/services/demo/accounts';

interface AuthCredentials {
  email?: string;
  password?: string;
  token?: string;
}

interface AuthContextType {
  user: { id: string; email?: string } | null;
  profile: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials?: AuthCredentials | string) => Promise<UserProfile | null>;
  register: (data: RegisterRequest) => Promise<UserProfile | null>;
  logout: () => void;
  refreshProfile: () => Promise<UserProfile | null>;
  updateProfileState: (updated: UserProfile) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(apiClient.getToken());
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshProfile = async (): Promise<UserProfile | null> => {
    try {
      const p = await profileService.getProfile();
      setProfile(p);
      if (p) {
        setUser({ id: p.user_id, email: `${p.full_name?.toLowerCase().replace(/\s+/g, '') || 'citizen'}@example.gov.in` });
      }
      return p;
    } catch (err) {
      if (apiClient.isMockMode()) {
        const demo = getDemoProfile();
        setProfile(demo);
        setUser({ id: demo.user_id, email: 'ramesh.farmer@example.com' });
        return demo;
      } else {
        if (isAuthenticationError(err)) {
          // Clear expired/invalid token so isAuthenticated reflects real session validity
          apiClient.setToken(null);
          setToken(null);
        }
        setProfile(null);
        setUser(null);
        return null;
      }
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      setIsLoading(true);
      if (token || apiClient.isMockMode()) {
        await refreshProfile();
      } else {
        setProfile(null);
        setUser(null);
      }
      setIsLoading(false);
    };
    initAuth();
  }, [token]);

  const login = async (credentials?: AuthCredentials | string): Promise<UserProfile | null> => {
    if (typeof credentials === 'string') {
      const activeToken = credentials || 'mock-demo-jwt-token-scheme-saathi';
      apiClient.setToken(activeToken);
      setToken(activeToken);
      return await refreshProfile();
    }

    if (apiClient.isMockMode()) {
      if (credentials?.email) demoSignIn(credentials.email);
      const activeToken = credentials?.token || 'mock-demo-jwt-token-scheme-saathi';
      apiClient.setToken(activeToken);
      setToken(activeToken);
      return await refreshProfile();
    }

    const email = credentials?.email || 'ramesh.farmer@example.gov.in';
    const password = credentials?.password || 'SecureCitizenPassword123!';
    const res = await authService.login({ email, password });
    apiClient.setToken(res.access_token);
    setToken(res.access_token);
    return await refreshProfile();
  };

  const register = async (data: RegisterRequest): Promise<UserProfile | null> => {
    if (apiClient.isMockMode()) {
      const newProfile = demoRegister(data.email, data.full_name || '');
      const activeToken = 'mock-new-citizen-token';
      apiClient.setToken(activeToken);
      setToken(activeToken);
      setProfile(newProfile);
      setUser({ id: newProfile.user_id, email: data.email });
      return newProfile;
    }

    const res = await authService.register(data);
    apiClient.setToken(res.access_token);
    setToken(res.access_token);
    return await refreshProfile();
  };

  const logout = () => {
    if (apiClient.isMockMode()) demoSignOut();
    apiClient.setToken(null);
    setToken(null);
    setUser(null);
    setProfile(null);
  };

  const updateProfileState = (updated: UserProfile) => {
    setProfile(updated);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        token,
        isAuthenticated: !!token || apiClient.isMockMode(),
        isLoading,
        login,
        register,
        logout,
        refreshProfile,
        updateProfileState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
