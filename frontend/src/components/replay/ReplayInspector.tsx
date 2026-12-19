import { AlertTriangle, ArrowUpRight, Clock, Compass, FileJson, Hash, Link2, ShieldAlert, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { AnomalyFinding, CorrelationRelationship, ForensicEvent } from '../../api/types';
import {
  extractAction,
  extractActor,
  extractDevice,
  extractIp,
  extractSessionId,
  formatRuleName,
  formatUtcDate,
} from '../../utils/eventHelpers';
import { ConfidenceBadge, SeverityBadge, TimestampStatusBadge } from '../StatusBadge';

interface ReplayInspectorProps {
  event: ForensicEvent | null;
  correlations: CorrelationRelationship[];
  anomalies: AnomalyFinding[];
  eventsMap: Map<string, ForensicEvent>;
  onJumpToEvent: (eventId: string) => void;
  onClose: () => void;
}

export function ReplayInspector({
  event,
  correlations,
  anomalies,
  eventsMap,
  onJumpToEvent,
  onClose,
}: ReplayInspectorProps) {
  if (!event) return null;

  const parsedFields = [
    { label: 'Source File', value: event.source_filename },
    { label: 'Record #', value: String(event.record_number) },
    { label: 'Action', value: extractAction(event) },
    { label: 'Actor / User', value: extractActor(event) || '—' },
    { label: 'IP Address', value: extractIp(event) || '—' },
    { label: 'Device / Host', value: extractDevice(event) || '—' },
    { label: 'Session ID', value: extractSessionId(event) || '—' },
    { label: 'Timezone', value: event.timezone || 'Unspecified' },
    { label: 'Format', value: event.detected_format || '—' },
    { label: 'Confidence', value: event.timestamp_confidence },
  ];

  return (
    <div className="panel flex h-full flex-col overflow-hidden border-cyan-500/30 animate-fade-in">
      <div className="panel-header bg-[#0d1424]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 shrink-0 text-cyan-400" />
            <span className="truncate font-mono text-xs font-semibold text-white">
              Event Inspector (Read-Only)
            </span>
          </div>
          <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
            ID: {event.event_id}
          </p>
        </div>
        <button onClick={onClose} className="btn-ghost p-1.5" aria-label="Close inspector">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Timestamps */}
        <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#070b14] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="label-caps flex items-center gap-1.5 text-cyan-400">
              <Clock className="h-3 w-3" />
              Normalized UTC
            </span>
            <TimestampStatusBadge status={event.timestamp_status} />
          </div>
          <p className="font-mono text-xs text-white">
            {formatUtcDate(event.normalized_timestamp_utc)}
          </p>
          <div className="border-t border-slate-800/80 pt-2">
            <span className="label-caps flex items-center gap-1.5 text-violet-300">
              <Hash className="h-3 w-3" />
              Original Timestamp {event.timestamp_field ? `(${event.timestamp_field})` : ''}
            </span>
            <p className="mt-0.5 break-all font-mono text-xs text-slate-300">
              {event.original_timestamp !== null && event.original_timestamp !== undefined
                ? String(event.original_timestamp)
                : 'null'}
            </p>
          </div>
        </div>

        <Link
          to={`/what-if?eventId=${encodeURIComponent(event.event_id)}`}
          className="btn-primary w-full py-2 text-xs"
        >
          <Compass className="h-3.5 w-3.5" />
          Explore Connections
        </Link>

        {/* Parsed fields */}
        <div>
          <p className="label-caps mb-2">Parsed Attributes</p>
          <dl className="grid grid-cols-2 gap-1.5">
            {parsedFields.map((item) => (
              <div
                key={item.label}
                className="rounded-md border border-slate-800/80 bg-[#0b1120] px-2.5 py-1.5"
              >
                <dt className="text-[9px] font-medium uppercase tracking-wider text-slate-500">
                  {item.label}
                </dt>
                <dd className="mt-0.5 truncate font-mono text-[11px] text-slate-200" title={item.value}>
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Anomaly info */}
        {anomalies.length > 0 && (
          <div className="space-y-2">
            <p className="label-caps flex items-center gap-1.5 text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Potential Anomalies ({anomalies.length})
            </p>
            {anomalies.map((an, idx) => (
              <div
                key={`${an.finding_id}-${idx}`}
                className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <SeverityBadge severity={an.severity} />
                  <span className="font-semibold text-white">{formatRuleName(an.rule_name)}</span>
                </div>
                <p className="mt-1.5 text-rose-100/90">{an.detection_reason}</p>
                <p className="mt-1 text-[10px] italic text-rose-300/80">
                  Potential anomaly only — not confirmed criminal activity.
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Related events */}
        <div>
          <p className="label-caps mb-2 flex items-center gap-1.5 text-violet-300">
            <Link2 className="h-3.5 w-3.5" />
            Correlated Events ({correlations.length})
          </p>
          {correlations.length === 0 ? (
            <p className="rounded-lg border border-slate-800 bg-[#0b1120] p-3 text-xs text-slate-500">
              No cross-source correlations for this event.
            </p>
          ) : (
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              {correlations.slice(0, 20).map((rel) => {
                const otherId = rel.event_ids.find((id) => id !== event.event_id);
                const other = otherId ? eventsMap.get(otherId) : undefined;
                return (
                  <div
                    key={rel.relationship_id}
                    className="rounded-lg border border-slate-800 bg-[#0b1120] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] font-medium text-cyan-300">
                        {other ? `${extractAction(other)} · ${other.source_filename}` : otherId}
                      </span>
                      {other && other.normalized_timestamp_utc && (
                        <button
                          onClick={() => onJumpToEvent(other.event_id)}
                          className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-medium text-violet-300 hover:text-violet-200"
                        >
                          Jump <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <ConfidenceBadge confidence={rel.confidence} />
                      {rel.temporal_distance_seconds !== null && (
                        <span className="font-mono text-[10px] text-slate-400">
                          Δ {Math.round(rel.temporal_distance_seconds)}s
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Raw JSON */}
        <div>
          <p className="label-caps mb-2 flex items-center gap-1.5">
            Original Evidence Record
            {event.parse_warning && <AlertTriangle className="h-3 w-3 text-amber-400" />}
          </p>
          <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-[#050810] p-3 font-mono text-[10px] leading-relaxed text-cyan-100/90">
            {JSON.stringify(event.original_record, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
