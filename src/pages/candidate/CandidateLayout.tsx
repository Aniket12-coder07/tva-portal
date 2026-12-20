import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  BookOpen,
  ClipboardCheck,
  Compass,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Newspaper,
  PlaySquare,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../auth/CandidateContext';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';

const NAV_ITEMS = [
  { to: '/candidate/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/candidate/recordings', label: 'Recordings', icon: PlaySquare },
  { to: '/candidate/materials', label: 'Study Material', icon: BookOpen },
  { to: '/candidate/assignments', label: 'Assignments', icon: ClipboardCheck },
  { to: '/candidate/practice', label: 'Practice Tests', icon: ListChecks },
  { to: '/candidate/current-affairs', label: 'Current Affairs', icon: Newspaper },
  { to: '/candidate/notifications', label: 'Notifications', icon: Bell },
  { to: '/candidate/about', label: 'About TVA & Lakshya', icon: Compass },
  { to: '/candidate/results', label: 'Results & Feedback', icon: Award },
  { to: '/candidate/settings', label: 'Settings', icon: Settings },
];

interface SearchResult {
  type: string;
  title: string;
  to: string;
}

export const CandidateLayout: React.FC = () => {
  const { signOut } = useAuth();
  const { student, clearCandidateState } = useCandidate();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  useEffect(() => {
    if (!supabase || !student) return;
    Promise.all([
      supabase.from('notifications').select('id'),
      supabase.from('notification_reads').select('notification_id').eq('user_id', student.user_id),
    ]).then(([nRes, rRes]) => {
      const readSet = new Set(
        (rRes.data ?? []).map((r: { notification_id: string }) => r.notification_id)
      );
      const count = (nRes.data ?? []).filter((n: { id: string }) => !readSet.has(n.id)).length;
      setUnreadCount(count);
    });
  }, [student]);

  useEffect(() => {
    if (!searchOpen || !supabase) return;
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const pattern = `%${q}%`;
      const [vRes, mRes, tRes, aRes, cRes] = await Promise.all([
        supabase!.from('batch_videos').select('id, title').ilike('title', pattern).limit(5),
        supabase!.from('materials').select('id, title').ilike('title', pattern).limit(5),
        supabase!.from('practice_tests').select('id, title').ilike('title', pattern).limit(5),
        supabase!.from('assignments').select('id, title').ilike('title', pattern).limit(5),
        supabase!.from('current_affairs').select('id, title').ilike('title', pattern).limit(5),
      ]);
      const merged: SearchResult[] = [
        ...(vRes.data ?? []).map((r) => ({ type: 'Lecture', title: r.title, to: `/candidate/recordings?video=${r.id}` })),
        ...(mRes.data ?? []).map((r) => ({ type: 'Material', title: r.title, to: '/candidate/materials' })),
        ...(tRes.data ?? []).map((r) => ({ type: 'Test', title: r.title, to: `/candidate/practice/${r.id}` })),
        ...(aRes.data ?? []).map((r) => ({ type: 'Assignment', title: r.title, to: `/candidate/assignments/${r.id}` })),
        ...(cRes.data ?? []).map((r) => ({ type: 'News', title: r.title, to: '/candidate/current-affairs' })),
      ];
      setSearchResults(merged);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  const handleSignOut = async () => {
    await signOut();
    clearCandidateState();
    navigate('/candidate', { replace: true });
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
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
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Global search"
              className="tva-glass rounded-full p-2 text-tva-text hover:border-tva-accent"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            <Link
              to="/candidate/notifications"
              aria-label="Notifications"
              className="tva-glass relative rounded-full p-2 text-tva-text hover:border-tva-accent"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-tva-accent px-1 text-[10px] font-bold text-tva-accent-contrast">
                  {unreadCount}
                </span>
              )}
            </Link>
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

        {/* Global Search Bar */}
        {searchOpen && (
          <div className="mx-auto mt-3 max-w-2xl">
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search lectures, study materials, assignments, tests, current affairs…"
              className="w-full rounded-xl border border-tva-accent bg-tva-bg px-4 py-2 text-xs text-tva-text"
            />
            {searchResults.length > 0 && (
              <div className="tva-glass mt-2 max-h-60 space-y-1 overflow-y-auto rounded-xl p-2 text-xs">
                {searchResults.map((r, i) => (
                  <Link
                    key={`${r.type}-${i}`}
                    to={r.to}
                    onClick={() => {
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-tva-panel"
                  >
                    <span className="truncate text-tva-text">{r.title}</span>
                    <span className="tva-label ml-2 text-tva-accent">{r.type}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-5 sm:px-8 lg:grid-cols-[240px_1fr]">
        <aside
          aria-label="Candidate navigation"
          className={`${mobileMenuOpen ? 'block' : 'hidden'} space-y-1 lg:block`}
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
