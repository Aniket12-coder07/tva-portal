import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { callEdgeFunction } from '../lib/edgeFunctions';
import { useAuth } from './AuthContext';
import { TvaMode, TvaTheme, useTheme } from '../theme/ThemeContext';

export interface StudentProfile {
  user_id: string;
  student_code?: string | null;
  email: string;
  name: string;
  phone?: string | null;
  bio?: string | null;
  batch_id: string;
  status: 'active' | 'pending' | 'banned' | 'suspended';
  ban_reason: string | null;
  suspended_until: string | null;
  consent_at: string | null;
  theme: TvaTheme;
  mode: TvaMode;
  last_login_at: string | null;
  batches?: {
    id: string;
    name: string;
    require_approval: boolean;
  } | null;
}

interface CandidateContextValue {
  student: StudentProfile | null;
  loadingStudent: boolean;
  needsBatchCode: boolean;
  enrollError: string | null;
  locationVerifiedThisLogin: boolean;
  needsThemePicker: boolean;
  markLocationVerified: () => void;
  completeThemePicker: () => void;
  refreshStudent: (batchId?: string) => Promise<void>;
  saveThemeToProfile: (theme: TvaTheme, mode: TvaMode) => Promise<void>;
  clearCandidateState: () => void;
}

const CandidateContext = createContext<CandidateContextValue | null>(null);

const PENDING_BATCH_STORAGE_KEY = 'tva_verified_batch';

export const CandidateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, staff, loading: authLoading } = useAuth();
  const { setTheme, setMode } = useTheme();

  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [loadingStudent, setLoadingStudent] = useState<boolean>(false);
  const [needsBatchCode, setNeedsBatchCode] = useState<boolean>(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [locationVerifiedThisLogin, setLocationVerifiedThisLogin] = useState<boolean>(false);
  const [needsThemePicker, setNeedsThemePicker] = useState<boolean>(false);

  const syncThemeFromStudent = useCallback(
    (profile: StudentProfile) => {
      if (profile.theme) setTheme(profile.theme);
      if (profile.mode) setMode(profile.mode);
    },
    [setTheme, setMode]
  );

  const refreshStudent = useCallback(
    async (explicitBatchId?: string) => {
      if (!user || !supabase || staff) {
        setStudent(null);
        setLoadingStudent(false);
        return;
      }

      setLoadingStudent(true);
      setEnrollError(null);
      setNeedsBatchCode(false);

      try {
        let batchId = explicitBatchId;
        if (!batchId) {
          try {
            const urlBatch = new URLSearchParams(window.location.search).get('batch');
            if (urlBatch) batchId = urlBatch;
          } catch {
            // ignore
          }
        }
        if (!batchId) {
          try {
            const raw =
              localStorage.getItem(PENDING_BATCH_STORAGE_KEY) ??
              sessionStorage.getItem(PENDING_BATCH_STORAGE_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as { batchId?: string };
              batchId = parsed.batchId;
            }
          } catch {
            // ignore
          }
        }

        const res = await callEdgeFunction<{ student?: StudentProfile; needsCode?: boolean }>(
          'enroll-student',
          batchId ? { batchId } : {},
          { requireAuth: true }
        );

        if (!res.ok || !res.data?.student) {
          if (res.data?.needsCode) {
            setNeedsBatchCode(true);
          } else {
            setEnrollError(res.error ?? 'Unable to load candidate profile.');
          }
          setStudent(null);
          return;
        }

        try {
          localStorage.removeItem(PENDING_BATCH_STORAGE_KEY);
          sessionStorage.removeItem(PENDING_BATCH_STORAGE_KEY);
          const url = new URL(window.location.href);
          if (url.searchParams.has('batch')) {
            url.searchParams.delete('batch');
            window.history.replaceState({}, '', url.pathname + url.search + url.hash);
          }
        } catch {
          // ignore
        }

        const loaded = res.data.student;
        setStudent(loaded);
        syncThemeFromStudent(loaded);
        if (!loaded.consent_at) {
          setNeedsThemePicker(true);
        }
      } finally {
        setLoadingStudent(false);
      }
    },
    [user, staff, syncThemeFromStudent]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user || staff) {
      setStudent(null);
      setNeedsBatchCode(false);
      setLocationVerifiedThisLogin(false);
      setNeedsThemePicker(false);
      setLoadingStudent(false);
      return;
    }
    refreshStudent();
  }, [user, staff, authLoading, refreshStudent]);

  const saveThemeToProfile = useCallback(
    async (nextTheme: TvaTheme, nextMode: TvaMode) => {
      setTheme(nextTheme);
      setMode(nextMode);
      if (!supabase || !user || !student || student.status !== 'active') return;
      await supabase
        .from('students')
        .update({ theme: nextTheme, mode: nextMode })
        .eq('user_id', user.id);
      setStudent((prev) => (prev ? { ...prev, theme: nextTheme, mode: nextMode } : prev));
    },
    [setTheme, setMode, user, student]
  );

  const clearCandidateState = useCallback(() => {
    setStudent(null);
    setLocationVerifiedThisLogin(false);
    setNeedsThemePicker(false);
    setNeedsBatchCode(false);
  }, []);

  return (
    <CandidateContext.Provider
      value={{
        student,
        loadingStudent,
        needsBatchCode,
        enrollError,
        locationVerifiedThisLogin,
        needsThemePicker,
        markLocationVerified: () => setLocationVerifiedThisLogin(true),
        completeThemePicker: () => setNeedsThemePicker(false),
        refreshStudent,
        saveThemeToProfile,
        clearCandidateState,
      }}
    >
      {children}
    </CandidateContext.Provider>
  );
};

export function useCandidate(): CandidateContextValue {
  const ctx = useContext(CandidateContext);
  if (!ctx) {
    throw new Error('useCandidate must be used within CandidateProvider');
  }
  return ctx;
}
