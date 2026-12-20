import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle.tsx';
import { Link, useRouter } from '../lib/router.tsx';

interface NavbarProps {
  userEmail: string | null;
  onSignOut: () => void;
}

export function Navbar({ userEmail, onSignOut }: NavbarProps) {
  const { pathname } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { label: 'Overview', to: '/', active: pathname === '/' || pathname === '' },
    { label: 'Projects', to: '/projects', active: pathname.startsWith('/projects') },
    { label: 'Activity', to: '/activity', active: pathname === '/activity' },
    { label: 'Changelog', to: '/changelog', active: pathname === '/changelog' },
    { label: 'Documentation', to: '/docs', active: pathname === '/docs' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/95 backdrop-blur-md">
      <div className="mx-auto max-w-[1400px] px-4 sm:px-6">
        <div className="flex h-14 items-center justify-between gap-4">
          {/* Left: Brand + Primary Developer Navigation */}
          <div className="flex items-center gap-6 min-w-0">
            <Link
              to="/"
              className="flex items-center gap-2.5 text-ink-strong whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              <img
                src="/assets/aistudio/Artboard_1_95bbe4f5.png"
                alt="Revault Build Log logo"
                className="h-7 w-7 object-contain shrink-0"
              />
              <span className="font-display text-sm font-semibold tracking-tight text-ink-strong">
                Revault Build Log
              </span>
            </Link>

            <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
              {navLinks.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  aria-current={item.active ? 'page' : undefined}
                  className={`relative px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] whitespace-nowrap shrink-0 transition-colors ${
                    item.active
                      ? 'bg-invert-bg text-invert-fg'
                      : 'text-muted hover:text-ink-strong hover:bg-bg-sunken'
                  }`}
                >
                  {item.label}
                  {item.active && (
                    <span
                      className="absolute inset-x-0 -bottom-[11px] h-[2px] bg-accent"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              ))}
            </nav>
          </div>

          {/* Right: Theme Toggle + Private Admin Session Controls */}
          <div className="hidden md:flex items-center gap-3 shrink-0">
            <ThemeToggle />
            {userEmail && (
              <>
                <Link
                  to="/adminrev"
                  className={`border px-3 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.1em] whitespace-nowrap shrink-0 transition-colors ${
                    pathname.startsWith('/admin')
                      ? 'border-accent bg-accent-bg text-accent-ink'
                      : 'border-line-strong bg-bg-raised text-ink hover:border-accent hover:text-accent-ink'
                  }`}
                >
                  Admin Workspace
                </Link>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-muted hover:text-ink-strong transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign out
                </button>
              </>
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="flex h-8 w-8 items-center justify-center border border-line bg-bg-raised text-ink hover:bg-bg-sunken"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown */}
        {mobileOpen && (
          <div className="border-t border-line py-3 md:hidden">
            <nav className="flex flex-col gap-1">
              {navLinks.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`px-3 py-2 font-mono text-xs font-medium uppercase tracking-[0.12em] ${
                    item.active
                      ? 'bg-invert-bg text-invert-fg'
                      : 'text-muted hover:text-ink-strong hover:bg-bg-sunken'
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              {userEmail && (
                <>
                  <div className="my-2 border-t border-line" />
                  <div className="flex items-center justify-between px-3 py-1">
                    <Link
                      to="/adminrev"
                      onClick={() => setMobileOpen(false)}
                      className="font-mono text-xs font-medium uppercase tracking-[0.1em] text-accent-ink"
                    >
                      Admin Workspace
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        onSignOut();
                      }}
                      className="font-mono text-xs uppercase tracking-[0.1em] text-muted hover:text-ink-strong"
                    >
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
