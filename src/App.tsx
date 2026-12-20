import React, { useCallback, useEffect, useState } from 'react';
import { Navbar } from './components/Navbar.tsx';
import { SetupBanner } from './components/SetupBanner.tsx';
import { apiFetch } from './lib/api.ts';
import { Link, RouterProvider, useRouter } from './lib/router.tsx';
import { getSupabaseClient } from './lib/supabaseClient.ts';
import { ActivityPage } from './pages/ActivityPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { ChangelogPage } from './pages/ChangelogPage.tsx';
import { DocsPage } from './pages/DocsPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { ProjectDashboardPage } from './pages/ProjectDashboardPage.tsx';
import { ProjectsDirectoryPage } from './pages/ProjectsDirectoryPage.tsx';
import { SignInPage } from './pages/SignInPage.tsx';
import type { PlatformHealth } from './types/buildlog.ts';

function AppShell() {
  const { pathname, navigate } = useRouter();
  const [health, setHealth] = useState<PlatformHealth | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  const syncAuth = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb) {
      setUserEmail(null);
      return;
    }
    const { data } = await sb.auth.getSession();
    setUserEmail(data.session?.user?.email ?? null);
  }, []);

  useEffect(() => {
    apiFetch<PlatformHealth>('/api/health')
      .then(setHealth)
      .catch(() => {});

    syncAuth();
    const sb = getSupabaseClient();
    if (!sb) return;
    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
    });
    return () => subscription.unsubscribe();
  }, [syncAuth]);

  const handleSignOut = async () => {
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    setUserEmail(null);
    if (pathname.startsWith('/admin')) {
      navigate('/');
    }
  };

  const isPrivateRoute = pathname.startsWith('/admin');

  const notFoundView = (
    <main className="mx-auto max-w-[700px] px-4 py-20 text-center">
      <h1 className="font-display text-2xl font-semibold text-ink-strong">Page not found</h1>
      <p className="mt-2 text-sm text-muted">
        The requested route does not exist on Revault Build Log.
      </p>
      <Link
        to="/"
        className="mt-6 inline-block bg-invert-bg hover:bg-accent hover:text-white px-5 py-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-invert-fg transition-colors"
      >
        Return to Overview
      </Link>
    </main>
  );

  let pageView: React.ReactNode;
  if (pathname === '/' || pathname === '') {
    pageView = <HomePage />;
  } else if (pathname === '/projects') {
    pageView = <ProjectsDirectoryPage />;
  } else if (pathname.startsWith('/projects/')) {
    const slug = decodeURIComponent(pathname.slice('/projects/'.length).replace(/\/+$/, ''));
    pageView = <ProjectDashboardPage slug={slug} />;
  } else if (pathname === '/activity') {
    pageView = <ActivityPage />;
  } else if (pathname === '/changelog') {
    pageView = <ChangelogPage />;
  } else if (pathname === '/docs') {
    pageView = <DocsPage health={health} />;
  } else if (pathname === '/adminrev' || pathname.startsWith('/adminrev/')) {
    pageView = userEmail ? (
      <AdminPage userEmail={userEmail} />
    ) : (
      <SignInPage onAuthenticated={syncAuth} />
    );
  } else if (pathname.startsWith('/admin') && userEmail) {
    pageView = <AdminPage userEmail={userEmail} />;
  } else {
    pageView = notFoundView;
  }

  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      <Navbar userEmail={userEmail} onSignOut={handleSignOut} />
      {isPrivateRoute && <SetupBanner health={health} />}
      <div className="flex-1">{pageView}</div>
      <footer className="border-t border-line bg-bg-raised py-6 px-4 sm:px-6">
        <div className="mx-auto max-w-[1400px] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted">
          <div className="flex items-center gap-2 font-mono">
            <img
              src="/assets/aistudio/Artboard_1_95bbe4f5.png"
              alt=""
              className="h-4 w-4 object-contain"
              aria-hidden="true"
            />
            <span className="text-ink-strong font-semibold">Revault Build Log</span>
            <span className="text-faint">·</span>
            <span>Public Live Development Platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 font-mono text-[11px] uppercase tracking-[0.1em]">
            <Link to="/" className="hover:text-ink-strong transition-colors">
              Overview
            </Link>
            <Link to="/projects" className="hover:text-ink-strong transition-colors">
              Projects
            </Link>
            <Link to="/activity" className="hover:text-ink-strong transition-colors">
              Activity
            </Link>
            <Link to="/changelog" className="hover:text-ink-strong transition-colors">
              Changelog
            </Link>
            <Link to="/docs" className="hover:text-ink-strong transition-colors">
              Documentation
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <AppShell />
    </RouterProvider>
  );
}
