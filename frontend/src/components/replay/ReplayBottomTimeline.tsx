import { useEffect, useRef } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import type { ForensicEvent } from '../../api/types';
import { extractAction, formatLocalShort, getSourceColor } from '../../utils/eventHelpers';

interface ReplayBottomTimelineProps {
  events: ForensicEvent[];
  allSources: string[];
  currentIndex: number;
  correlatedIds: Set<string>;
  anomalousIds: Set<string>;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  onSelectIndex: (index: number) => void;
}

export function ReplayBottomTimeline({
  events,
  allSources,
  currentIndex,
  correlatedIds,
  anomalousIds,
  zoom,
  onZoomChange,
  onSelectIndex,
}: ReplayBottomTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeMarkerRef = useRef<HTMLButtonElement>(null);

  // Auto-scroll smoothly to keep active playhead marker centered in view
  useEffect(() => {
    const marker = activeMarkerRef.current;
    const container = scrollRef.current;
    if (!marker || !container) return;

    const targetLeft = marker.offsetLeft - container.clientWidth / 2 + marker.offsetWidth / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [currentIndex, zoom]);

  const itemGapPx = Math.round(78 * zoom);

  return (
    <div className="panel overflow-hidden">
      {/* Header & Zoom */}
      <div className="panel-header py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="label-caps text-cyan-400">Replay Timeline</span>
          <div className="hidden flex-wrap items-center gap-2 sm:flex">
            {allSources.map((src) => {
              const color = getSourceColor(src, allSources);
              return (
                <span key={src} className="inline-flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color.hex }} />
                  <span className="font-mono">{src}</span>
                </span>
              );
            })}
            <span className="inline-flex items-center gap-1.5 text-[10px] text-rose-300">
              <span className="h-2 w-2 rotate-45 bg-rose-500" />
              Anomaly
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onZoomChange(Math.max(0.6, Number((zoom - 0.25).toFixed(2))))}
            className="btn-ghost p-1.5"
            title="Zoom out timeline"
            aria-label="Zoom out timeline"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-10 text-center font-mono text-[10px] text-slate-400">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => onZoomChange(Math.min(2.5, Number((zoom + 0.25).toFixed(2))))}
            className="btn-ghost p-1.5"
            title="Zoom in timeline"
            aria-label="Zoom in timeline"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onZoomChange(1)}
            className="btn-ghost p-1.5"
            title="Reset timeline zoom"
            aria-label="Reset timeline zoom"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Horizontal Track */}
      <div
        ref={scrollRef}
        className="relative overflow-x-auto bg-[#070b14] px-6 py-6"
      >
        <div
          className="relative flex min-h-[104px] items-center"
          style={{ width: `${Math.max(events.length * itemGapPx + 80, 600)}px` }}
        >
          {/* Base rail line */}
          <div className="pointer-events-none absolute inset-x-4 top-1/2 h-[2px] -translate-y-1/2 bg-slate-800" />

          {/* Played progress rail */}
          <div
            className="pointer-events-none absolute left-4 top-1/2 h-[2px] -translate-y-1/2 bg-gradient-to-r from-cyan-500 to-violet-500 transition-all duration-300"
            style={{
              width: events.length > 1 ? `${Math.max(0, currentIndex * itemGapPx + 8)}px` : '0px',
            }}
          />

          {/* Event Markers */}
          {events.map((ev, idx) => {
            const isCurrent = idx === currentIndex;
            const isPast = idx < currentIndex;
            const isCorrelated = correlatedIds.has(ev.event_id);
            const isAnomaly = anomalousIds.has(ev.event_id);
            const srcColor = getSourceColor(ev.source_filename, allSources);
            const action = extractAction(ev);

            return (
              <button
                key={ev.event_id}
                ref={isCurrent ? activeMarkerRef : null}
                onClick={() => onSelectIndex(idx)}
                style={{ left: `${idx * itemGapPx + 24}px` }}
                title={`#${idx + 1} · ${action} (${ev.source_filename})\n${ev.normalized_timestamp_utc || 'Unresolved'}`}
                className="group absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center focus:outline-none"
              >
                {/* Playhead vertical beam */}
                {isCurrent && (
                  <span className="pointer-events-none absolute -top-11 h-24 w-[2px] bg-gradient-to-b from-cyan-400/0 via-cyan-400 to-cyan-400/0" />
                )}

                {/* Top label for current / correlated / periodic */}
                <span
                  className={`mb-2 max-w-[74px] truncate font-mono text-[9px] transition ${
                    isCurrent
                      ? 'font-semibold text-cyan-200'
                      : isCorrelated
                        ? 'text-violet-300'
                        : 'text-slate-500 opacity-80 group-hover:text-slate-200'
                  }`}
                >
                  {action}
                </span>

                {/* Marker Shape */}
                <span
                  className={`relative flex items-center justify-center transition-transform duration-200 ${
                    isAnomaly ? 'rotate-45 rounded-[3px]' : 'rounded-full'
                  } ${
                    isCurrent
                      ? 'h-5 w-5 scale-110 border-2 border-white animate-replay-glow'
                      : isCorrelated
                        ? 'h-4 w-4 border-2 border-violet-300 ring-2 ring-violet-500/40'
                        : isPast
                          ? 'h-3.5 w-3.5 border border-slate-900 opacity-90'
                          : 'h-3 w-3 border border-slate-700 opacity-50 group-hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: isAnomaly ? '#f43f5e' : srcColor.hex,
                  }}
                />

                {/* Bottom timestamp */}
                <span
                  className={`mt-2 whitespace-nowrap font-mono text-[9px] ${
                    isCurrent ? 'text-cyan-300' : 'text-slate-600 group-hover:text-slate-400'
                  }`}
                >
                  {formatLocalShort(ev.normalized_timestamp_utc).split(', ').pop()}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
