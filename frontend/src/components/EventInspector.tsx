import { AlertTriangle, Clock, Compass, FileJson, Hash, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ForensicEvent } from '../api/types';
import { extractAction, extractActor, extractDevice, extractIp, extractSessionId, formatUtcDate } from '../utils/eventHelpers';
import { TimestampStatusBadge } from './StatusBadge';

interface EventInspectorProps {
  event: ForensicEvent | null;
  onClose?: () => void;
}

export function EventInspector({ event, onClose }: EventInspectorProps) {
  if (!event) {
    return (
      <div className="panel flex h-full min-h-[260px] flex-col items-center justify-center p-6 text-center">
        <FileJson className="h-8 w-8 text-slate-600" />
        <p className="mt-3 text-sm font-medium text-slate-300">No Event Selected</p>
        <p className="mt-1 text-xs text-slate-500">
          Select an event from the timeline or table to inspect its normalized timestamp, provenance, and raw original record.
        </p>
      </div>
    );
  }

  const meta = [
    { label: 'Source File', value: event.source_filename },
    { label: 'Record #', value: String(event.record_number) },
    { label: 'Action', value: extractAction(event) },
    { label: 'Actor / Account', value: extractActor(event) || '—' },
    { label: 'IP Address', value: extractIp(event) || '—' },
    { label: 'Session ID', value: extractSessionId(event) || '—' },
    { label: 'Device / Host', value: extractDevice(event) || '—' },
    { label: 'Timezone', value: event.timezone || 'Unspecified' },
    { label: 'Detected Format', value: event.detected_format || '—' },
    { label: 'Confidence', value: event.timestamp_confidence },
  ];

  return (
    <div className="panel flex h-full flex-col overflow-hidden animate-fade-in">
      <div className="panel-header">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-mono text-xs font-semibold text-cyan-300">
              {extractAction(event)}
            </span>
            <TimestampStatusBadge status={event.timestamp_status} />
          </div>
          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
            ID: {event.event_id}
          </p>
        </div>
        {onClose && (
          <button onClick={onClose} className="btn-ghost p-1.5" aria-label="Close inspector">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {/* Timestamps */}
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-800/80 bg-[#0b1120] p-3.5">
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            <div className="min-w-0">
              <p className="label-caps">Normalized UTC Timestamp</p>
              <p className="mt-0.5 font-mono text-xs text-slate-100">
                {formatUtcDate(event.normalized_timestamp_utc)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 border-t border-slate-800/70 pt-2.5">
            <Hash className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
            <div className="min-w-0">
              <p className="label-caps">
                Original Timestamp {event.timestamp_field ? `(${event.timestamp_field})` : ''}
              </p>
              <p className="mt-0.5 break-all font-mono text-xs text-slate-300">
                {event.original_timestamp !== null && event.original_timestamp !== undefined
                  ? String(event.original_timestamp)
                  : 'null'}
              </p>
            </div>
          </div>
        </div>

        {(event.parse_warning || event.timestamp_uncertainty) && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="space-y-1 text-xs text-amber-200">
              {event.parse_warning && <p>{event.parse_warning}</p>}
              {event.timestamp_uncertainty && <p className="text-amber-300/80">{event.timestamp_uncertainty}</p>}
            </div>
          </div>
        )}

        {/* Metadata Grid */}
        <div>
          <p className="label-caps mb-2">Extracted Attributes</p>
          <dl className="grid grid-cols-2 gap-2">
            {meta.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-800/70 bg-[#0b1120]/80 px-3 py-2"
              >
                <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  {item.label}
                </dt>
                <dd className="mt-0.5 truncate font-mono text-xs text-slate-200" title={item.value}>
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Action CTA: What-If Mode */}
        <Link
          to={`/what-if?eventId=${encodeURIComponent(event.event_id)}`}
          className="btn-primary w-full py-2 text-xs"
        >
          <Compass className="h-3.5 w-3.5" />
          Explore Connections
        </Link>

        {/* Raw JSON */}
        <div>
          <p className="label-caps mb-2">Original Raw Evidence Record</p>
          <pre className="max-h-64 overflow-auto rounded-lg border border-slate-800/80 bg-[#050810] p-3.5 font-mono text-[11px] leading-relaxed text-cyan-100/90">
            {JSON.stringify(event.original_record, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
