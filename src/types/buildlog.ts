export type ProjectVisibility = 'public' | 'private' | 'archived';

export type ProjectStatusValue =
  | 'AUTO'
  | 'LIVE'
  | 'BUILDING'
  | 'TESTING'
  | 'DEPLOYING'
  | 'PAUSED'
  | 'IDLE'
  | 'OFFLINE';

export type EffectiveStatus =
  | 'LIVE'
  | 'BUILDING'
  | 'TESTING'
  | 'DEPLOYING'
  | 'PAUSED'
  | 'IDLE'
  | 'OFFLINE';

export type EventLedStatus = 'success' | 'in_progress' | 'failed' | 'neutral';

export type MilestoneStatus =
  | 'planned'
  | 'in_progress'
  | 'completed'
  | 'blocked'
  | 'cancelled';

export type MilestonePriority = 'low' | 'medium' | 'high' | 'critical';

export type BuildStatus =
  | 'queued'
  | 'running'
  | 'successful'
  | 'failed'
  | 'cancelled';

export type CodeChangeType = 'added' | 'modified' | 'deleted' | 'renamed';

export type IntegrationProvider =
  | 'github'
  | 'github_actions'
  | 'coding_agent'
  | 'terminal_agent'
  | 'manual';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string | null;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  created_at: string;
}

export interface Project {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  description: string;
  logo_url: string | null;
  cover_url: string | null;
  repository_url: string | null;
  repository_full_name: string | null;
  default_branch: string;
  visibility: ProjectVisibility;
  development_status: ProjectStatusValue;
  current_agent: string | null;
  terminal_public: boolean;
  code_diffs_public: boolean;
  heartbeat_timeout_seconds: number;
  watchers_count: number;
  is_sample?: boolean;
  last_activity_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DevelopmentSession {
  id: string;
  project_id: string;
  agent_name: string;
  branch: string;
  cwd?: string | null;
  task_description: string;
  status: 'active' | 'paused' | 'ended';
  started_at: string;
  ended_at: string | null;
  last_heartbeat_at: string;
}

export interface DevelopmentEvent {
  id: string;
  project_id: string;
  source: string;
  event_type: string;
  message: string;
  metadata: Record<string, unknown>;
  external_delivery_id: string | null;
  is_manual: boolean;
  is_public: boolean;
  occurred_at: string;
  created_at: string;
  led_status?: EventLedStatus;
}

export interface TerminalLog {
  id: string;
  project_id: string;
  session_id: string | null;
  output: string;
  visibility: 'public' | 'private';
  occurred_at: string;
}

export interface CodeChange {
  id: string;
  project_id: string;
  file_path: string;
  change_type: CodeChangeType;
  commit_sha: string;
  commit_message: string | null;
  author_name: string | null;
  branch: string;
  diff_summary: string | null;
  additions?: number;
  deletions?: number;
  is_public: boolean;
  occurred_at: string;
}

export interface CommitSummary {
  sha: string;
  message: string;
  author: string;
  branch: string;
  occurred_at: string;
  github_url: string | null;
  files_count: number;
  additions: number;
  deletions: number;
  files: CodeChange[];
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface MilestoneTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Milestone {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: MilestoneStatus;
  priority: MilestonePriority;
  progress: number;
  related_tasks: MilestoneTask[];
  start_date: string | null;
  target_date: string | null;
  completed_at: string | null;
  sort_order: number;
  created_at: string;
}

export interface DevelopmentLog {
  id: string;
  project_id: string;
  author_id: string | null;
  author_name: string | null;
  title: string;
  summary: string;
  content: string;
  images: string[];
  related_commits: string[];
  related_milestone_ids: string[];
  tags: string[];
  status: 'draft' | 'published';
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Build {
  id: string;
  project_id: string;
  provider: string;
  external_build_id: string;
  branch: string;
  commit_sha: string;
  status: BuildStatus;
  deployment_environment: string | null;
  test_summary: string | null;
  started_at: string;
  completed_at: string | null;
  metadata: Record<string, unknown>;
}

export interface Announcement {
  id: string;
  project_id: string;
  title: string;
  content: string;
  status: 'draft' | 'published';
  published_at: string | null;
  created_at: string;
}

export interface Integration {
  id: string;
  project_id: string;
  provider: IntegrationProvider;
  configuration: Record<string, unknown>;
  connection_status: 'connected' | 'disconnected' | 'error' | 'pending';
  last_synced_at: string | null;
  created_at: string;
  has_credentials?: boolean;
}

export interface ProjectApiKey {
  id: string;
  project_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface AdminAuditLog {
  id: string;
  project_id: string | null;
  actor_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ComputedStatusInfo {
  status: EffectiveStatus;
  reason: string;
  isAgentActive: boolean;
  isRecentlyActive: boolean;
  heartbeatExpired: boolean;
  activeSession: DevelopmentSession | null;
  activeBuild: Build | null;
  lastActivityAt: string | null;
}

export interface PublicProjectSummary extends Project {
  owner_name: string | null;
  status_info: ComputedStatusInfo;
  overall_progress: number;
  milestones_completed: number;
  milestones_total: number;
  latest_event: DevelopmentEvent | null;
  latest_commit: { sha: string; message: string; author: string; occurred_at: string } | null;
}

export interface PublicProjectDetail {
  project: Project;
  owner_name: string | null;
  status_info: ComputedStatusInfo;
  overall_progress: number;
  milestones: Milestone[];
  events: DevelopmentEvent[];
  events_total: number;
  commits: CommitSummary[];
  code_changes: CodeChange[];
  development_logs: DevelopmentLog[];
  builds: Build[];
  announcements: Announcement[];
  terminal_logs: TerminalLog[];
  sessions: DevelopmentSession[];
  heatmap: HeatmapDay[];
  latest_commit: CommitSummary | null;
  integrations_summary: Array<{
    provider: IntegrationProvider;
    connection_status: string;
    last_synced_at: string | null;
  }>;
  is_watching: boolean;
  preview_mode?: boolean;
}

export interface PlatformHealth {
  supabaseConfigured: boolean;
  supabaseClientConfigured: boolean;
  githubOAuthConfigured: boolean;
  githubWebhookConfigured: boolean;
  appUrl: string;
  heartbeatTimeoutSeconds: number;
}
