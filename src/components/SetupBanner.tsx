import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Link } from '../lib/router.tsx';
import type { PlatformHealth } from '../types/buildlog.ts';

export function SetupBanner({
  health,
  schemaError,
}: {
  health: PlatformHealth | null;
  schemaError?: string | null;
}) {
  if (!health) return null;
  const missingSupabase = !health.supabaseConfigured || !health.supabaseClientConfigured;
  if (!missingSupabase && !schemaError) return null;

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 pt-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-danger/40 bg-danger-bg px-4 py-3 text-sm">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-danger mt-0.5 shrink-0" />
          <div>
            <p className="font-medium text-ink-strong">
              {missingSupabase
                ? 'External Supabase connection required'
                : 'Supabase database migration needed'}
            </p>
            <p className="text-xs text-muted mt-0.5">
              {missingSupabase
                ? 'Configure SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, and VITE_SUPABASE_ANON_KEY in Settings > Secrets to enable live persistence and authentication.'
                : `Database query returned: ${schemaError}. Apply supabase/migrations/0001_initial_schema.sql in your Supabase SQL Editor.`}
            </p>
          </div>
        </div>
        <Link
          to="/docs"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-accent-ink hover:underline whitespace-nowrap shrink-0"
        >
          <span>Setup guide</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
