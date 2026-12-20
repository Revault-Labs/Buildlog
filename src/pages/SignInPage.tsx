import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { Link, useRouter } from '../lib/router.tsx';
import { getSupabaseClient, isBrowserSupabaseConfigured } from '../lib/supabaseClient.ts';

export function SignInPage({ onAuthenticated }: { onAuthenticated: () => void }) {
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabaseClient();
    if (!sb) {
      setError('Supabase client credentials are not configured yet.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { error: signInErr } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) throw signInErr;
      onAuthenticated();
      navigate('/adminrev');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-[460px] px-4 py-16">
      <div className="rounded-none border border-line bg-bg-raised p-6 sm:p-8">
        <div className="flex items-center gap-2.5 text-accent-ink mb-4">
          <Lock className="h-4 w-4" />
          <span className="font-mono text-xs uppercase tracking-wider">Admin Authentication</span>
        </div>

        <h1 className="text-2xl font-semibold text-ink-strong">
          Sign in to Revault Build Log
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Restricted to authorized administrators. Public registration is disabled.
        </p>

        {!isBrowserSupabaseConfigured ? (
          <div className="mt-6 rounded-none border border-accent/50 bg-bg-sunken p-4 text-xs text-muted space-y-2">
            <p className="font-medium text-ink-strong">Supabase is not configured yet</p>
            <p>
              Set <code className="text-accent-ink">VITE_SUPABASE_URL</code>,{' '}
              <code className="text-accent-ink">VITE_SUPABASE_ANON_KEY</code>, and server keys in
              your environment configuration, then apply the SQL migration.
            </p>
            <Link to="/docs" className="inline-block text-accent-ink underline pt-1">
              Open setup guide
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-mono text-muted mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@company.com"
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-muted mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-none border border-line-strong bg-bg-sunken px-3.5 py-2.5 text-sm text-ink-strong placeholder:text-faint focus:outline-none focus:border-accent"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-none border border-danger/40 bg-danger-bg p-3 text-xs text-danger">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-none bg-invert-bg py-2.5 text-sm font-semibold text-invert-fg hover:bg-accent hover:text-white transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Authenticating...' : 'Sign in'}
            </button>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-line text-center text-xs text-muted">
          Admin accounts are provisioned manually in Supabase Auth and allowlisted via{' '}
          <code className="font-mono text-ink">ADMIN_EMAILS</code>.
        </div>
      </div>
    </main>
  );
}

