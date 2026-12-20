import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Request } from 'express';
import { getSupabaseServerConfig } from './config.ts';

let cachedAdminClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function getSupabaseAdmin(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg.isConfigured) return null;
  const key = `${cfg.url}:${cfg.serviceRoleKey.slice(0, 12)}`;
  if (!cachedAdminClient || cachedConfigKey !== key) {
    cachedAdminClient = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigKey = key;
  }
  return cachedAdminClient;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
}

export async function verifySupabaseUser(req: Request): Promise<AuthenticatedUser | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.startsWith('bl_live_')) {
    return null;
  }

  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    const email = data.user.email || `${data.user.id}@users.local`;
    const displayName =
      (data.user.user_metadata?.['display_name'] as string | undefined) ||
      (data.user.user_metadata?.['full_name'] as string | undefined) ||
      email.split('@')[0];

    await admin.from('users').upsert(
      {
        id: data.user.id,
        email,
        display_name: displayName,
        role: 'owner',
      },
      { onConflict: 'id' },
    );

    return {
      id: data.user.id,
      email,
      displayName,
    };
  } catch {
    return null;
  }
}

export async function recordAuditLog(params: {
  projectId?: string | null;
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) return;
  try {
    await admin.from('admin_audit_logs').insert({
      project_id: params.projectId ?? null,
      actor_id: params.actorId ?? null,
      action: params.action,
      resource_type: params.resourceType,
      resource_id: params.resourceId ?? null,
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
