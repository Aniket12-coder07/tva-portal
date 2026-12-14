import React from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { StaffRole, useAuth } from '../auth/AuthContext';

interface RoleGuardProps {
  allowedRoles: StaffRole[];
  children: React.ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({ allowedRoles, children }) => {
  const { loading, user, staff } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-tva-muted">
        Verifying session…
      </div>
    );
  }

  if (!user || !staff) {
    return <Navigate to="/owner" replace />;
  }

  if (!allowedRoles.includes(staff.role)) {
    return (
      <div className="tva-glass mx-auto my-12 max-w-md rounded-2xl p-6 text-center">
        <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-tva-accent" aria-hidden="true" />
        <h2 className="font-display text-xl font-bold text-tva-text">Access Restricted</h2>
        <p className="mt-2 text-sm text-tva-muted">
          Your role ({staff.role}) does not have permission to view this section.
        </p>
      </div>
    );
  }

  return <>{children}</>;
};
