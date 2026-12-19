import type { ForensicEvent } from '../api/types';

export const SOURCE_COLORS = [
  { name: 'cyan', hex: '#22d3ee', bg: 'bg-cyan-500/15', border: 'border-cyan-500/40', text: 'text-cyan-300', className: 'tl-source-0' },
  { name: 'purple', hex: '#a78bfa', bg: 'bg-violet-500/15', border: 'border-violet-500/40', text: 'text-violet-300', className: 'tl-source-1' },
  { name: 'emerald', hex: '#34d399', bg: 'bg-emerald-500/15', border: 'border-emerald-500/40', text: 'text-emerald-300', className: 'tl-source-2' },
  { name: 'amber', hex: '#fbbf24', bg: 'bg-amber-500/15', border: 'border-amber-500/40', text: 'text-amber-300', className: 'tl-source-3' },
];

export function getSourceColor(sourceFilename: string, allSources: string[]) {
  const index = Math.max(0, allSources.indexOf(sourceFilename));
  return SOURCE_COLORS[index % SOURCE_COLORS.length];
}

export function extractAction(event: ForensicEvent): string {
  const rec = event.original_record || {};
  const keys = ['action', 'activity', 'event', 'event_type', 'type', 'operation', 'status'];
  for (const key of Object.keys(rec)) {
    if (keys.includes(key.toLowerCase()) && rec[key] != null && String(rec[key]).trim() !== '') {
      return String(rec[key]);
    }
  }
  return 'record';
}

export function extractActor(event: ForensicEvent): string | null {
  const rec = event.original_record || {};
  const keys = ['user', 'username', 'account_id', 'accountid', 'account', 'user_id', 'userid', 'actor', 'principal', 'sender'];
  for (const key of Object.keys(rec)) {
    if (keys.includes(key.toLowerCase()) && rec[key] != null && String(rec[key]).trim() !== '') {
      return String(rec[key]);
    }
  }
  return null;
}

export function extractIp(event: ForensicEvent): string | null {
  const rec = event.original_record || {};
  const keys = ['ip', 'ip_address', 'source_ip', 'client_ip', 'remote_ip', 'destination_ip'];
  for (const key of Object.keys(rec)) {
    if (keys.includes(key.toLowerCase()) && rec[key] != null && String(rec[key]).trim() !== '') {
      return String(rec[key]);
    }
  }
  return null;
}

export function extractSessionId(event: ForensicEvent): string | null {
  const rec = event.original_record || {};
  const keys = ['session_id', 'sessionid', 'session', 'request_id', 'transaction_id'];
  for (const key of Object.keys(rec)) {
    if (keys.includes(key.toLowerCase()) && rec[key] != null && String(rec[key]).trim() !== '') {
      return String(rec[key]);
    }
  }
  return null;
}

export function extractDevice(event: ForensicEvent): string | null {
  const rec = event.original_record || {};
  const keys = ['device_id', 'deviceid', 'device', 'host', 'hostname', 'machine'];
  for (const key of Object.keys(rec)) {
    if (keys.includes(key.toLowerCase()) && rec[key] != null && String(rec[key]).trim() !== '') {
      return String(rec[key]);
    }
  }
  return null;
}

export function formatUtcDate(iso?: string | null): string {
  if (!iso) return 'Unresolved';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

export function formatLocalShort(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatRuleName(rule: string): string {
  return rule
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function truncateHash(hash: string, lead = 12, tail = 8): string {
  if (!hash || hash.length <= lead + tail + 3) return hash;
  return `${hash.slice(0, lead)}…${hash.slice(-tail)}`;
}
