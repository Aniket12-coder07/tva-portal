import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  BookOpen,
  ClipboardCheck,
  Compass,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PlaySquare,
  Settings,
  X,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../auth/CandidateContext';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';

const NAV_ITEMS = [
  { to: '/candidate/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/candidate/recordings', label: 'Recordings', icon: PlaySquare },
  { to: '/candidate/materials', label: 'Study Material', icon: BookOpen },
  { to: '/candidate/assignments', label: 'Assignments', icon: ClipboardCheck },
  { to: '/candidate/practice', label: 'Practice Tests', icon: ListChecks },
  { to: '/candidate/about', label: 'About TVA & Lakshya', icon: Compass },
  { to: '/candidate/results', label: 'Results & Feedback', icon: Award },
  { to: '/candidate/settings', label: 'Settings', icon: Settings },
];

export const CandidateLayout: React.FC = () => {
  const { signOut } = useAuth();
  const { student, clearCandidateState } = useCandidate();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    clearCandidateState();
    navigate('/candidate', { replace: true });
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-tva-accent text-tva-accent-contrast'
        : 'text-tva-text hover:bg-tva-panel'
    }`;

  return (
    <div className="tva-grid-backdrop flex min-h-[100dvh] flex-col bg-tva-bg text-tva-text">
      <header className="sticky top-0 z-30 border-b border-tva-border bg-tva-panel/85 px-4 py-3 backdrop-blur-md sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-lg border border-tva-border p-1.5 text-tva-text lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to="/candidate/dashboard" className="flex items-center gap-2.5">
              <img
                src="/tva-logo.png"
                alt="TVA Crest"
                className="h-9 w-9 rounded-full border border-tva-border object-contain"
              />
              <div>
                <p className="font-display text-sm font-bold uppercase tracking-wider sm:text-base">
                  Trisha Victory Academy
                </p>
                <p className="tva-label text-tva-accent">
                  {student?.batches?.name ?? 'Batch'} · {student?.name}
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden md:block">
              <ThemeSwitcher />
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="tva-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-tva-text hover:border-tva-accent hover:text-tva-accent"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-5 sm:px-8 lg:grid-cols-[240px_1fr]">
        <aside
          aria-label="Candidate navigation"
          className={`${mobileMenuOpen ? 'block' : 'hidden'} space-y-1.5 lg:block`}
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkClass}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </aside>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
