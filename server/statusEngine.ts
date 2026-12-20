import { getHeartbeatTimeoutSeconds } from './config.ts';
import type {
  Build,
  ComputedStatusInfo,
  DevelopmentEvent,
  DevelopmentSession,
  EffectiveStatus,
  Milestone,
  Project,
} from '../src/types/buildlog.ts';

export function computeProjectStatus(params: {
  project: Project;
  sessions: DevelopmentSession[];
  builds: Build[];
  latestEvent: DevelopmentEvent | null;
}): ComputedStatusInfo {
  const { project, sessions, builds, latestEvent } = params;
  const now = Date.now();
  const timeoutSec = project.heartbeat_timeout_seconds || getHeartbeatTimeoutSeconds();
  const timeoutMs = timeoutSec * 1000;

  const activeSession =
    sessions.find((s) => s.status === 'active' || s.status === 'paused') ?? null;

  const activeBuild =
    builds.find((b) => b.status === 'running' || b.status === 'queued') ?? null;

  const lastHeartbeatMs = activeSession
    ? new Date(activeSession.last_heartbeat_at).getTime()
    : 0;
  const heartbeatFresh = Boolean(
    activeSession &&
      activeSession.status === 'active' &&
      now - lastHeartbeatMs <= timeoutMs,
  );
  const heartbeatExpired = Boolean(
    activeSession &&
      activeSession.status === 'active' &&
      now - lastHeartbeatMs > timeoutMs,
  );

  const lastActivityAt =
    project.last_activity_at ||
    activeSession?.last_heartbeat_at ||
    latestEvent?.occurred_at ||
    null;

  const lastActivityMs = lastActivityAt ? new Date(lastActivityAt).getTime() : 0;
  const isRecentlyActive = Boolean(lastActivityMs && now - lastActivityMs <= 24 * 60 * 60 * 1000);

  // Honor explicit manual status overrides set by the admin (other than AUTO)
  if (project.development_status !== 'AUTO') {
    const manualStatus = project.development_status as EffectiveStatus;
    if (manualStatus === 'LIVE' && !heartbeatFresh && !activeSession) {
      return {
        status: 'LIVE',
        reason: 'Manually set to LIVE by project owner',
        isAgentActive: false,
        isRecentlyActive,
        heartbeatExpired: false,
        activeSession,
        activeBuild,
        lastActivityAt,
      };
    }
    return {
      status: manualStatus,
      reason: `Manual status: ${manualStatus}`,
      isAgentActive: heartbeatFresh,
      isRecentlyActive,
      heartbeatExpired,
      activeSession,
      activeBuild,
      lastActivityAt,
    };
  }

  // Automatic computation from real sessions, builds, and events
  if (activeSession?.status === 'paused') {
    return {
      status: 'PAUSED',
      reason: `Session paused (${activeSession.agent_name})`,
      isAgentActive: false,
      isRecentlyActive,
      heartbeatExpired: false,
      activeSession,
      activeBuild,
      lastActivityAt,
    };
  }

  if (activeBuild && activeBuild.status === 'running') {
    const isDeploy = Boolean(activeBuild.deployment_environment);
    return {
      status: isDeploy ? 'DEPLOYING' : 'BUILDING',
      reason: isDeploy
        ? `Deploying to ${activeBuild.deployment_environment}`
        : `Running CI build on ${activeBuild.branch}`,
      isAgentActive: heartbeatFresh,
      isRecentlyActive: true,
      heartbeatExpired,
      activeSession,
      activeBuild,
      lastActivityAt,
    };
  }

  if (latestEvent && now - new Date(latestEvent.occurred_at).getTime() <= timeoutMs) {
    if (latestEvent.event_type === 'deployment_started') {
      return {
        status: 'DEPLOYING',
        reason: latestEvent.message,
        isAgentActive: heartbeatFresh,
        isRecentlyActive: true,
        heartbeatExpired,
        activeSession,
        activeBuild,
        lastActivityAt,
      };
    }
    if (latestEvent.event_type === 'test_started') {
      return {
        status: 'TESTING',
        reason: latestEvent.message,
        isAgentActive: heartbeatFresh,
        isRecentlyActive: true,
        heartbeatExpired,
        activeSession,
        activeBuild,
        lastActivityAt,
      };
    }
    if (latestEvent.event_type === 'build_started') {
      return {
        status: 'BUILDING',
        reason: latestEvent.message,
        isAgentActive: heartbeatFresh,
        isRecentlyActive: true,
        heartbeatExpired,
        activeSession,
        activeBuild,
        lastActivityAt,
      };
    }
  }

  if (heartbeatFresh && activeSession) {
    return {
      status: 'LIVE',
      reason: `Active session: ${activeSession.agent_name} on ${activeSession.branch}`,
      isAgentActive: true,
      isRecentlyActive: true,
      heartbeatExpired: false,
      activeSession,
      activeBuild,
      lastActivityAt,
    };
  }

  if (heartbeatExpired) {
    return {
      status: isRecentlyActive ? 'IDLE' : 'OFFLINE',
      reason: `Session heartbeat expired (${timeoutSec}s timeout)`,
      isAgentActive: false,
      isRecentlyActive,
      heartbeatExpired: true,
      activeSession,
      activeBuild,
      lastActivityAt,
    };
  }

  if (isRecentlyActive) {
    return {
      status: 'IDLE',
      reason: 'Recently active within the last 24 hours',
      isAgentActive: false,
      isRecentlyActive: true,
      heartbeatExpired: false,
      activeSession,
      activeBuild,
      lastActivityAt,
    };
  }

  return {
    status: 'OFFLINE',
    reason: lastActivityAt ? 'No active development session' : 'No recorded development activity yet',
    isAgentActive: false,
    isRecentlyActive: false,
    heartbeatExpired: false,
    activeSession,
    activeBuild,
    lastActivityAt,
  };
}

export function computeRoadmapProgress(milestones: Milestone[]): {
  overallProgress: number;
  completedCount: number;
  totalCount: number;
} {
  const activeMilestones = milestones.filter((m) => m.status !== 'cancelled');
  if (activeMilestones.length === 0) {
    return { overallProgress: 0, completedCount: 0, totalCount: 0 };
  }
  const completedCount = activeMilestones.filter((m) => m.status === 'completed').length;
  const totalProgress = activeMilestones.reduce((sum, m) => {
    if (m.status === 'completed') return sum + 100;
    return sum + Math.max(0, Math.min(100, m.progress || 0));
  }, 0);
  return {
    overallProgress: Math.round(totalProgress / activeMilestones.length),
    completedCount,
    totalCount: activeMilestones.length,
  };
}
