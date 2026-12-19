import type {
  AnalysisResponse,
  CorrelationRelationship,
  ForensicEvent,
  SharedIdentifier,
} from '../api/types';
import {
  extractAction,
  extractActor,
  extractDevice,
  extractIp,
  extractSessionId,
} from './eventHelpers';

export type EventCategory = 'login' | 'email' | 'server' | 'file' | 'other';

export type RelationshipTier = 'rule_based' | 'hypothesized';

export type TimeDirection = 'any' | 'before' | 'after';

export type WhatIfQuestionId =
  | 'none'
  | 'before'
  | 'after'
  | 'same_ip'
  | 'other_accounts_device'
  | 'within_10m'
  | 'other_sources'
  | 'suspicious_sequence';

export interface WhatIfFilters {
  sameIp: boolean;
  sameUser: boolean;
  sameDevice: boolean;
  sameSession: boolean;
  sameSource: boolean;
  crossSourceOnly: boolean;
  timeWindowMinutes: number | null; // null = disabled
  timeDirection: TimeDirection;
  otherAccountsSameDevice: boolean;
  inSuspiciousSequenceOnly: boolean;
}

export const DEFAULT_WHAT_IF_FILTERS: WhatIfFilters = {
  sameIp: false,
  sameUser: false,
  sameDevice: false,
  sameSession: false,
  sameSource: false,
  crossSourceOnly: false,
  timeWindowMinutes: null,
  timeDirection: 'any',
  otherAccountsSameDevice: false,
  inSuspiciousSequenceOnly: false,
};

export interface DiscoveredConnection {
  id: string;
  centralEvent: ForensicEvent;
  relatedEvent: ForensicEvent;
  sharedIdentifiers: SharedIdentifier[];
  temporalDistanceSeconds: number | null;
  signedDeltaSeconds: number | null; // related - central
  tier: RelationshipTier;
  ruleName: string;
  explanation: string;
  confidence: string;
  backendRelationshipId?: string;
}

export interface EvidencePathStep {
  event: ForensicEvent;
  stepType: 'observed' | 'rule_based' | 'hypothesized';
  reason: string;
  deltaFromPreviousSeconds: number | null;
}

export function classifyEventCategory(event: ForensicEvent): EventCategory {
  const haystack = `${event.source_filename} ${extractAction(event)}`.toLowerCase();
  if (haystack.includes('email') || haystack.includes('mail') || haystack.includes('attachment')) {
    return 'email';
  }
  if (haystack.includes('file') || haystack.includes('download') || haystack.includes('archive') || haystack.includes('copied')) {
    return 'file';
  }
  if (haystack.includes('login') || haystack.includes('auth') || haystack.includes('logout') || haystack.includes('token') || haystack.includes('session')) {
    return 'login';
  }
  if (haystack.includes('server') || haystack.includes('access') || haystack.includes('permission') || haystack.includes('audit') || haystack.includes('privilege')) {
    return 'server';
  }
  return 'other';
}

export function getCategoryStyle(category: EventCategory, isSuspicious: boolean, isUncertain: boolean) {
  if (isSuspicious) {
    return {
      label: 'Suspicious',
      border: '#f43f5e',
      badgeBg: 'rgba(244, 63, 94, 0.16)',
      text: '#fda4af',
      dashed: isUncertain,
    };
  }
  if (isUncertain) {
    return {
      label: 'Uncertain Time',
      border: '#f59e0b',
      badgeBg: 'rgba(245, 158, 11, 0.15)',
      text: '#fcd34d',
      dashed: true,
    };
  }
  switch (category) {
    case 'login':
      return { label: 'Login', border: '#22d3ee', badgeBg: 'rgba(34, 211, 238, 0.14)', text: '#67e8f9', dashed: false };
    case 'email':
      return { label: 'Email', border: '#a78bfa', badgeBg: 'rgba(167, 139, 250, 0.16)', text: '#c4b5fd', dashed: false };
    case 'server':
      return { label: 'Server', border: '#34d399', badgeBg: 'rgba(52, 211, 153, 0.14)', text: '#6ee7b7', dashed: false };
    case 'file':
      return { label: 'File Access', border: '#38bdf8', badgeBg: 'rgba(56, 189, 248, 0.14)', text: '#7dd3fc', dashed: false };
    default:
      return { label: 'Event', border: '#94a3b8', badgeBg: 'rgba(148, 163, 184, 0.14)', text: '#cbd5e1', dashed: false };
  }
}

export function computeWhatIfConnections(
  central: ForensicEvent,
  allEvents: ForensicEvent[],
  analysis: AnalysisResponse | null,
  filters: WhatIfFilters
): DiscoveredConnection[] {
  const centralIp = extractIp(central);
  const centralUser = extractActor(central);
  const centralDevice = extractDevice(central);
  const centralSession = extractSessionId(central);
  const centralTimeMs = central.normalized_timestamp_utc
    ? new Date(central.normalized_timestamp_utc).getTime()
    : null;

  // Map backend rule-based correlations touching the central event
  const backendMap = new Map<string, CorrelationRelationship>();
  analysis?.correlations?.forEach((rel) => {
    if (rel.event_ids.includes(central.event_id)) {
      const otherId = rel.event_ids.find((id) => id !== central.event_id);
      if (otherId) backendMap.set(otherId, rel);
    }
  });

  // Set of event IDs sharing any anomaly sequence with central event
  const sharedAnomalyIds = new Set<string>();
  analysis?.anomalies?.forEach((an) => {
    if (an.relevant_event_ids.includes(central.event_id)) {
      an.relevant_event_ids.forEach((id) => {
        if (id !== central.event_id) sharedAnomalyIds.add(id);
      });
    }
  });

  const anyFilterActive =
    filters.sameIp ||
    filters.sameUser ||
    filters.sameDevice ||
    filters.sameSession ||
    filters.sameSource ||
    filters.crossSourceOnly ||
    filters.timeWindowMinutes !== null ||
    filters.timeDirection !== 'any' ||
    filters.otherAccountsSameDevice ||
    filters.inSuspiciousSequenceOnly;

  const discovered: DiscoveredConnection[] = [];

  for (const candidate of allEvents) {
    if (candidate.event_id === central.event_id) continue;

    const candIp = extractIp(candidate);
    const candUser = extractActor(candidate);
    const candDevice = extractDevice(candidate);
    const candSession = extractSessionId(candidate);
    const candTimeMs = candidate.normalized_timestamp_utc
      ? new Date(candidate.normalized_timestamp_utc).getTime()
      : null;

    const signedDeltaSeconds =
      centralTimeMs !== null && candTimeMs !== null
        ? (candTimeMs - centralTimeMs) / 1000
        : null;
    const absDeltaSeconds = signedDeltaSeconds !== null ? Math.abs(signedDeltaSeconds) : null;

    const sameIpMatch = Boolean(centralIp && candIp && centralIp === candIp);
    const sameUserMatch = Boolean(centralUser && candUser && centralUser === candUser);
    const sameDeviceMatch = Boolean(centralDevice && candDevice && centralDevice === candDevice);
    const sameSessionMatch = Boolean(centralSession && candSession && centralSession === candSession);
    const sameSourceMatch = candidate.source_filename === central.source_filename;
    const backendRel = backendMap.get(candidate.event_id);

    // Apply explicit multi-select filters (AND semantics when enabled)
    if (filters.sameIp && !sameIpMatch) continue;
    if (filters.sameUser && !sameUserMatch) continue;
    if (filters.sameDevice && !sameDeviceMatch) continue;
    if (filters.sameSession && !sameSessionMatch) continue;
    if (filters.sameSource && !sameSourceMatch) continue;
    if (filters.crossSourceOnly && sameSourceMatch) continue;

    if (filters.otherAccountsSameDevice) {
      if (!sameDeviceMatch || !candUser || candUser === centralUser) continue;
    }

    if (filters.timeDirection === 'before') {
      if (signedDeltaSeconds === null || signedDeltaSeconds >= 0) continue;
    } else if (filters.timeDirection === 'after') {
      if (signedDeltaSeconds === null || signedDeltaSeconds <= 0) continue;
    }

    if (filters.timeWindowMinutes !== null) {
      if (absDeltaSeconds === null || absDeltaSeconds > filters.timeWindowMinutes * 60) continue;
    }

    if (filters.inSuspiciousSequenceOnly && !sharedAnomalyIds.has(candidate.event_id)) {
      continue;
    }

    // If NO filter is active, show backend rule-based correlations ONLY (never invent unrelated links)
    if (!anyFilterActive && !backendRel) {
      continue;
    }

    const sharedIdentifiers: SharedIdentifier[] = [];
    if (sameIpMatch && centralIp) sharedIdentifiers.push({ field: 'ip_address', value: centralIp });
    if (sameUserMatch && centralUser) sharedIdentifiers.push({ field: 'account/user', value: centralUser });
    if (sameDeviceMatch && centralDevice) sharedIdentifiers.push({ field: 'device_id', value: centralDevice });
    if (sameSessionMatch && centralSession) sharedIdentifiers.push({ field: 'session_id', value: centralSession });

    const tier: RelationshipTier = backendRel ? 'rule_based' : 'hypothesized';

    const reasons: string[] = [];
    if (sharedIdentifiers.length > 0) {
      reasons.push(
        `share ${sharedIdentifiers.map((s) => `${s.field} (${s.value})`).join(', ')}`
      );
    }
    if (filters.otherAccountsSameDevice && sameDeviceMatch && candUser !== centralUser) {
      reasons.push(`involve a different account (${candUser}) on device ${centralDevice}`);
    }
    if (absDeltaSeconds !== null) {
      const dir = signedDeltaSeconds !== null && signedDeltaSeconds < 0 ? 'before' : 'after';
      reasons.push(`occurred ${Math.round(absDeltaSeconds)}s ${dir} the selected event`);
    }
    if (filters.inSuspiciousSequenceOnly && sharedAnomalyIds.has(candidate.event_id)) {
      reasons.push('belong to the same previously detected suspicious sequence');
    }

    const explanation = backendRel
      ? `Rule-based correlation: ${backendRel.explanation} Note: shared identifiers or temporal proximity do not establish causation.`
      : `These two events are potentially related because they ${reasons.join(' and ') || 'match your active exploration filters'}. Note: temporal proximity or shared identifiers do not establish causation.`;

    discovered.push({
      id: backendRel ? backendRel.relationship_id : `hyp-${central.event_id.slice(0, 6)}-${candidate.event_id.slice(0, 6)}`,
      centralEvent: central,
      relatedEvent: candidate,
      sharedIdentifiers: backendRel?.shared_identifiers?.length ? backendRel.shared_identifiers : sharedIdentifiers,
      temporalDistanceSeconds: backendRel?.temporal_distance_seconds ?? absDeltaSeconds,
      signedDeltaSeconds,
      tier,
      ruleName: backendRel ? 'CrossSourceEventCorrelationEngine' : 'Investigator What-If Filter Match',
      explanation,
      confidence: backendRel?.confidence ?? (sharedIdentifiers.length > 0 ? 'medium' : 'low'),
      backendRelationshipId: backendRel?.relationship_id,
    });
  }

  // Sort: rule-based first, then closest in time
  discovered.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === 'rule_based' ? -1 : 1;
    const da = a.temporalDistanceSeconds ?? Number.MAX_SAFE_INTEGER;
    const db = b.temporalDistanceSeconds ?? Number.MAX_SAFE_INTEGER;
    return da - db;
  });

  return discovered;
}

export function buildEvidencePath(
  central: ForensicEvent,
  connections: DiscoveredConnection[]
): EvidencePathStep[] {
  const byId = new Map<string, { event: ForensicEvent; stepType: 'observed' | 'rule_based' | 'hypothesized'; reason: string }>();

  byId.set(central.event_id, {
    event: central,
    stepType: 'observed',
    reason: 'Selected focal evidence record (directly observed).',
  });

  connections.slice(0, 14).forEach((conn) => {
    if (!byId.has(conn.relatedEvent.event_id)) {
      byId.set(conn.relatedEvent.event_id, {
        event: conn.relatedEvent,
        stepType: conn.tier === 'rule_based' ? 'rule_based' : 'hypothesized',
        reason: conn.sharedIdentifiers.length > 0
          ? `Shares ${conn.sharedIdentifiers.map((s) => `${s.field}=${s.value}`).join(', ')}`
          : conn.explanation,
      });
    }
  });

  const sorted = Array.from(byId.values()).sort((a, b) => {
    const ta = a.event.normalized_timestamp_utc || '9999';
    const tb = b.event.normalized_timestamp_utc || '9999';
    return ta.localeCompare(tb);
  });

  return sorted.map((item, idx) => {
    let delta: number | null = null;
    if (idx > 0 && sorted[idx - 1].event.normalized_timestamp_utc && item.event.normalized_timestamp_utc) {
      delta =
        (new Date(item.event.normalized_timestamp_utc).getTime() -
          new Date(sorted[idx - 1].event.normalized_timestamp_utc!).getTime()) /
        1000;
    }
    return { ...item, deltaFromPreviousSeconds: delta };
  });
}

export const WHAT_IF_QUESTIONS: Array<{
  id: WhatIfQuestionId;
  label: string;
  filters: Partial<WhatIfFilters>;
}> = [
  { id: 'before', label: 'What happened before this event?', filters: { timeDirection: 'before' } },
  { id: 'after', label: 'What happened after this event?', filters: { timeDirection: 'after' } },
  { id: 'same_ip', label: 'Which events share the same IP address?', filters: { sameIp: true } },
  { id: 'other_accounts_device', label: 'Which other accounts interacted with this device?', filters: { otherAccountsSameDevice: true } },
  { id: 'within_10m', label: 'Which events occurred within 10 minutes?', filters: { timeWindowMinutes: 10 } },
  { id: 'other_sources', label: 'Are there related events from other sources?', filters: { crossSourceOnly: true } },
  { id: 'suspicious_sequence', label: 'Does this belong to a suspicious sequence?', filters: { inSuspiciousSequenceOnly: true } },
];
