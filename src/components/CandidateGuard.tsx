import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useCandidate } from '../auth/CandidateContext';

export const CandidateGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { loading: authLoading, user } = useAuth();
  const {
    student,
    loadingStudent,
    locationVerifiedThisLogin,
    needsThemePicker,
  } = useCandidate();

  if (authLoading || loadingStudent) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-tva-bg text-sm text-tva-muted">
        Loading candidate workspace…
      </div>
    );
  }

  const isSuspended = Boolean(
    student?.suspended_until && new Date(student.suspended_until) > new Date()
  );

  if (
    !user ||
    !student ||
    student.status !== 'active' ||
    isSuspended ||
    !student.consent_at ||
    !locationVerifiedThisLogin ||
    needsThemePicker
  ) {
    return <Navigate to="/candidate" replace />;
  }

  return <>{children}</>;
};
