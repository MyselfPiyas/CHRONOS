import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './AuthContext';
import type { CaseSummary, HealthStatus } from '../api/types';

interface CaseContextValue {
  cases: CaseSummary[];
  activeCase: CaseSummary | null;
  activeCaseId: string | null;
  health: HealthStatus | null;
  loadingCases: boolean;
  error: string | null;
  setActiveCaseId: (caseId: string | null) => void;
  refreshCases: () => Promise<CaseSummary[]>;
  refreshHealth: () => Promise<void>;
  loadDemo: (dataset?: 'checkpoint4' | 'baseline') => Promise<CaseSummary>;
}

const CaseContext = createContext<CaseContextValue | undefined>(undefined);
const STORAGE_KEY = 'chronos_active_case_id';

export function CaseProvider({ children }: { children: React.ReactNode }) {
  const { token, loading: authLoading } = useAuth();
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [activeCaseId, setActiveCaseIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loadingCases, setLoadingCases] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setActiveCaseId = useCallback((caseId: string | null) => {
    setActiveCaseIdState(caseId);
    try {
      if (caseId) {
        localStorage.setItem(STORAGE_KEY, caseId);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
    } catch {
      setHealth({ status: 'offline', service: 'chronos-api', redis: false, storage_mode: 'unreachable' });
    }
  }, []);

  const refreshCases = useCallback(async (): Promise<CaseSummary[]> => {
    setLoadingCases(true);
    setError(null);
    try {
      const list = await api.listCases();
      setCases(list);
      setActiveCaseIdState((prev) => {
        if (prev && list.some((c) => c.case_id === prev)) return prev;
        const next = list[0]?.case_id ?? null;
        try {
          if (next) localStorage.setItem(STORAGE_KEY, next);
          else localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore
        }
        return next;
      });
      return list;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cases');
      return [];
    } finally {
      setLoadingCases(false);
    }
  }, []);

  const loadDemo = useCallback(
    async (dataset: 'checkpoint4' | 'baseline' = 'checkpoint4'): Promise<CaseSummary> => {
      const result = await api.loadDemoCase(dataset);
      await refreshCases();
      setActiveCaseId(result.case.case_id);
      return result.case;
    },
    [refreshCases, setActiveCaseId]
  );

  useEffect(() => {
    refreshHealth();
    if (authLoading) return;
    if (!token) {
      setCases([]);
      setLoadingCases(false);
      setError(null);
      return;
    }
    void refreshCases();
  }, [authLoading, refreshHealth, refreshCases, token]);

  const activeCase = cases.find((c) => c.case_id === activeCaseId) ?? null;

  return (
    <CaseContext.Provider
      value={{
        cases,
        activeCase,
        activeCaseId,
        health,
        loadingCases,
        error,
        setActiveCaseId,
        refreshCases,
        refreshHealth,
        loadDemo,
      }}
    >
      {children}
    </CaseContext.Provider>
  );
}

export function useCases() {
  const ctx = useContext(CaseContext);
  if (!ctx) throw new Error('useCases must be used inside CaseProvider');
  return ctx;
}
