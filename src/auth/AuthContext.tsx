import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type StaffRole = 'owner' | 'uploader' | 'mentor';

export interface StaffProfile {
  user_id: string;
  email: string;
  role: StaffRole;
  can_review_submissions: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  staff: StaffProfile | null;
  loading: boolean;
  configured: boolean;
  refreshStaff: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);

  const loadStaff = useCallback(async (userId: string | undefined) => {
    if (!supabase || !userId) {
      setStaff(null);
      return;
    }
    const { data, error } = await supabase
      .from('staff')
      .select('user_id, email, role, can_review_submissions')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) {
      setStaff(null);
      return;
    }
    setStaff(data as StaffProfile);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      loadStaff(data.session?.user?.id).finally(() => {
        if (mounted) setLoading(false);
      });
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      loadStaff(nextSession?.user?.id);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadStaff]);

  const refreshStaff = useCallback(async () => {
    await loadStaff(session?.user?.id);
  }, [loadStaff, session?.user?.id]);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setStaff(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        staff,
        loading,
        configured: isSupabaseConfigured,
        refreshStaff,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
