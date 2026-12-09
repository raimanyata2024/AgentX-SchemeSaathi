import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiClient } from '@/services/api/client';

interface ApiModeContextType {
  isMockMode: boolean;
  setMockMode: (enabled: boolean) => void;
  apiBaseUrl: string;
  /** True when live mode was requested but the backend was unreachable, so demo mode took over. */
  fellBack: boolean;
}

const ApiModeContext = createContext<ApiModeContextType | undefined>(undefined);

export const ApiModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isMockMode, setIsMockModeState] = useState<boolean>(apiClient.isMockMode());
  const [fellBack, setFellBack] = useState(false);

  const setMockMode = (enabled: boolean) => {
    apiClient.setMockMode(enabled);
    setIsMockModeState(enabled);
    if (enabled) setFellBack(false);
  };

  // If the user is in live mode and the backend is down or still cold-starting, fall back to the
  // offline demo instead of leaving every page spinning or failing.
  useEffect(() => {
    if (isMockMode || import.meta.env.MODE === 'test') return;
    let cancelled = false;
    apiClient.probe(6000).then((ok) => {
      if (cancelled || ok) return;
      apiClient.setMockMode(true);
      setIsMockModeState(true);
      setFellBack(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isMockMode]);

  return (
    <ApiModeContext.Provider
      value={{
        isMockMode,
        setMockMode,
        fellBack,
        apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1',
      }}
    >
      {children}
    </ApiModeContext.Provider>
  );
};

export const useApiMode = (): ApiModeContextType => {
  const context = useContext(ApiModeContext);
  if (!context) {
    throw new Error('useApiMode must be used within an ApiModeProvider');
  }
  return context;
};
