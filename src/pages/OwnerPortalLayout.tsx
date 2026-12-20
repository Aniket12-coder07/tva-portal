import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  ClipboardCheck,
  FileText,
  Film,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquareQuote,
  Newspaper,
  ScrollText,
  Settings,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ThemeSwitcher } from '../components/ThemeSwitcher';

export const OwnerPortalLayout: React.FC = () => {
  const { staff, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/owner', { replace: true });
  };

  const isOwner = staff?.role === 'owner';
  const isMentor = staff?.role === 'mentor';
  const canReview = isOwner || isMentor || Boolean(staff?.can_review_submissions);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-tva-accent text-tva-accent-contrast'
        : 'text-tva-text hover:bg-tva-panel'
    }`;

  return (
    <div className="tva-grid-backdrop flex min-h-[100dvh] flex-col bg-tva-bg text-tva-text">
      <header className="border-b border-tva-border bg-tva-panel/80 px-4 py-3 backdrop-blur-md sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/tva-logo.png"
              alt="TVA Crest"
              className="h-9 w-9 rounded-full border border-tva-border object-contain"
            />
            <div>
              <p className="font-display text-sm font-bold uppercase tracking-wider sm:text-base">
                TVA Command
              </p>
              <p className="tva-label text-tva-accent">
                {staff?.role === 'owner' ? 'Owner' : staff?.role === 'mentor' ? 'Mentor' : 'Uploader'} · {staff?.email}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeSwitcher />
            <button
              type="button"
              onClick={handleSignOut}
              className="tva-glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-tva-text transition-colors hover:border-tva-accent hover:text-tva-accent"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-8 lg:grid-cols-[240px_1fr]">
        <aside aria-label="Portal navigation" className="space-y-1">
          <NavLink to="/owner/dashboard" end className={navLinkClass}>
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            <span>Overview</span>
          </NavLink>

          <NavLink to="/owner/content" className={navLinkClass}>
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>{isOwner ? 'Content & Schedule' : 'Materials & Notices'}</span>
          </NavLink>

          <NavLink to="/owner/current-affairs" className={navLinkClass}>
            <Newspaper className="h-4 w-4" aria-hidden="true" />
            <span>Current Affairs</span>
          </NavLink>

          <NavLink to="/owner/practice" className={navLinkClass}>
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            <span>Practice Tests</span>
          </NavLink>

          {canReview && (
            <NavLink to="/owner/assignments" className={navLinkClass}>
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>Assignments</span>
            </NavLink>
          )}

          {isOwner && (
            <>
              <NavLink to="/owner/videos" className={navLinkClass}>
                <Film className="h-4 w-4" aria-hidden="true" />
                <span>Video Manager</span>
              </NavLink>
              <NavLink to="/owner/batches" className={navLinkClass}>
                <Layers className="h-4 w-4" aria-hidden="true" />
                <span>Batches &amp; Codes</span>
              </NavLink>
              <NavLink to="/owner/students" className={navLinkClass}>
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Students &amp; Map</span>
              </NavLink>
              <NavLink to="/owner/results" className={navLinkClass}>
                <Award className="h-4 w-4" aria-hidden="true" />
                <span>Results Wall</span>
              </NavLink>
              <NavLink to="/owner/feedback" className={navLinkClass}>
                <MessageSquareQuote className="h-4 w-4" aria-hidden="true" />
                <span>Feedback Cards</span>
              </NavLink>
              <NavLink to="/owner/uploaders" className={navLinkClass}>
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>Mentors &amp; Uploaders</span>
              </NavLink>
              <NavLink to="/owner/deletions" className={navLinkClass}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Deletion Requests</span>
              </NavLink>
              <NavLink to="/owner/audit" className={navLinkClass}>
                <ScrollText className="h-4 w-4" aria-hidden="true" />
                <span>Audit Log</span>
              </NavLink>
              <NavLink to="/owner/settings" className={navLinkClass}>
                <Settings className="h-4 w-4" aria-hidden="true" />
                <span>Owner Settings</span>
              </NavLink>
            </>
          )}
        </aside>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
