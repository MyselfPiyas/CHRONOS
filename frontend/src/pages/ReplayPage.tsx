import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Clock,
  FileJson,
  GitFork,
  Laptop,
  Link2,
  MapPin,
  ShieldAlert,
  User,
} from 'lucide-react';
import { api } from '../api/client';
import type { AnalysisResponse, CorrelationRelationship, ForensicEvent } from '../api/types';
import { EmptyState, ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { ConfidenceBadge, SeverityBadge, TimestampStatusBadge } from '../components/StatusBadge';
import { ReplayBottomTimeline } from '../components/replay/ReplayBottomTimeline';
import { type PlaybackSpeed, ReplayControls } from '../components/replay/ReplayControls';
import { ReplayInspector } from '../components/replay/ReplayInspector';
import { ReplaySummaryModal } from '../components/replay/ReplaySummaryModal';
import { useCases } from '../context/CaseContext';
import {
  extractAction,
  extractActor,
  extractDevice,
  extractIp,
  extractSessionId,
  formatRuleName,
  formatUtcDate,
  getSourceColor,
} from '../utils/eventHelpers';

function formatDuration(events: ForensicEvent[]): string {
  if (events.length < 2) return events.length === 1 ? '0s' : '—';
  const start = new Date(events[0].normalized_timestamp_utc!).getTime();
  const end = new Date(events[events.length - 1].normalized_timestamp_utc!).getTime();
  const diffSec = Math.max(0, Math.round((end - start) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}

export function ReplayPage() {
  const { activeCase, loadDemo } = useCases();
  const navigate = useNavigate();

  const [allEvents, setAllEvents] = useState<ForensicEvent[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Playback state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [zoom, setZoom] = useState(1);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectedEventId, setInspectedEventId] = useState<string | null>(null);
  const [showUnresolved, setShowUnresolved] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  const fetchData = useCallback(async () => {
    if (!activeCase) return;
    setLoading(true);
    setError(null);
    setIsPlaying(false);
    setCurrentIndex(0);
    setShowSummary(false);
    try {
      const [tlRes, anRes] = await Promise.all([
        api.getTimeline(activeCase.case_id),
        api.getAnalysis(activeCase.case_id),
      ]);
      setAllEvents(tlRes.events);
      setAnalysis(anRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load replay data');
    } finally {
      setLoading(false);
    }
  }, [activeCase]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Separate valid chronological UTC events from unresolved timestamps (never invent timestamps!)
  const orderedEvents = useMemo(() => {
    return allEvents
      .filter((e) => Boolean(e.normalized_timestamp_utc))
      .sort((a, b) => a.normalized_timestamp_utc!.localeCompare(b.normalized_timestamp_utc!));
  }, [allEvents]);

  const unresolvedEvents = useMemo(
    () => allEvents.filter((e) => !e.normalized_timestamp_utc),
    [allEvents]
  );

  const eventsMap = useMemo(() => {
    const map = new Map<string, ForensicEvent>();
    allEvents.forEach((e) => map.set(e.event_id, e));
    return map;
  }, [allEvents]);

  const orderedIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    orderedEvents.forEach((e, idx) => map.set(e.event_id, idx));
    return map;
  }, [orderedEvents]);

  const allSources = useMemo(
    () => Array.from(new Set(allEvents.map((e) => e.source_filename))).sort(),
    [allEvents]
  );

  const anomalousIds = useMemo(() => {
    const set = new Set<string>();
    analysis?.anomalies?.forEach((a) => a.relevant_event_ids.forEach((id) => set.add(id)));
    return set;
  }, [analysis]);

  const currentEvent = orderedEvents[currentIndex] ?? null;

  // Correlated relationships involving current event
  const currentCorrelations = useMemo<CorrelationRelationship[]>(() => {
    if (!currentEvent || !analysis?.correlations) return [];
    return analysis.correlations.filter((rel) => rel.event_ids.includes(currentEvent.event_id));
  }, [currentEvent, analysis]);

  const correlatedEventIds = useMemo(() => {
    const set = new Set<string>();
    if (!currentEvent) return set;
    currentCorrelations.forEach((rel) => {
      rel.event_ids.forEach((id) => {
        if (id !== currentEvent.event_id) set.add(id);
      });
    });
    return set;
  }, [currentEvent, currentCorrelations]);

  // Anomalies involving current event
  const currentAnomalies = useMemo(() => {
    if (!currentEvent || !analysis?.anomalies) return [];
    return analysis.anomalies.filter((a) => a.relevant_event_ids.includes(currentEvent.event_id));
  }, [currentEvent, analysis]);

  // Summary counts computed from actual backend data
  const summaryStats = useMemo(() => {
    const encounteredAnomalyIds = new Set<string>();
    const encounteredRelIds = new Set<string>();
    const maxIdx = Math.min(currentIndex, orderedEvents.length - 1);
    for (let i = 0; i <= maxIdx; i++) {
      const ev = orderedEvents[i];
      if (!ev) continue;
      analysis?.anomalies?.forEach((a) => {
        if (a.relevant_event_ids.includes(ev.event_id)) {
          encounteredAnomalyIds.add(`${a.finding_id}-${a.rule_name}`);
        }
      });
      analysis?.correlations?.forEach((r) => {
        if (r.event_ids.includes(ev.event_id)) {
          encounteredRelIds.add(r.relationship_id);
        }
      });
    }
    return {
      totalReplayed: orderedEvents.length,
      sourceCount: new Set(orderedEvents.map((e) => e.source_filename)).size,
      anomaliesEncountered: encounteredAnomalyIds.size,
      correlationsEncountered: encounteredRelIds.size,
      uncertainTimestamps: unresolvedEvents.length,
      durationText: formatDuration(orderedEvents),
    };
  }, [currentIndex, orderedEvents, unresolvedEvents, analysis]);

  // Playback timer — independent of real-world wall-clock spacing
  useEffect(() => {
    if (!isPlaying || orderedEvents.length === 0) return;

    const intervalMs = Math.max(180, Math.round(1600 / speed));
    const timer = window.setTimeout(() => {
      if (currentIndex < orderedEvents.length - 1) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        setIsPlaying(false);
        setShowSummary(true);
      }
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, currentIndex, orderedEvents.length, speed]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space' && orderedEvents.length > 0) {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentIndex((prev) => Math.min(orderedEvents.length - 1, prev + 1));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [orderedEvents.length]);

  const handlePlay = () => {
    if (orderedEvents.length === 0) return;
    setShowSummary(false);
    if (currentIndex >= orderedEvents.length - 1) {
      setCurrentIndex(0);
    }
    setIsPlaying(true);
  };

  const handlePause = () => setIsPlaying(false);

  const handleStop = () => {
    setIsPlaying(false);
    setCurrentIndex(0);
    setShowSummary(false);
  };

  const handlePrev = () => {
    setIsPlaying(false);
    setShowSummary(false);
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  const handleNext = () => {
    setIsPlaying(false);
    if (currentIndex < orderedEvents.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else if (orderedEvents.length > 0) {
      setShowSummary(true);
    }
  };

  const handleSeek = (idx: number) => {
    setIsPlaying(false);
    setShowSummary(false);
    setCurrentIndex(Math.max(0, Math.min(orderedEvents.length - 1, idx)));
  };

  const handleJumpToEvent = (eventId: string) => {
    const idx = orderedIndexMap.get(eventId);
    if (idx !== undefined) {
      setIsPlaying(false);
      setShowSummary(false);
      setCurrentIndex(idx);
      setInspectedEventId(eventId);
    } else {
      setInspectedEventId(eventId);
      setInspectorOpen(true);
    }
  };

  const inspectedEvent = inspectedEventId
    ? eventsMap.get(inspectedEventId) ?? currentEvent
    : currentEvent;

  const inspectedCorrelations = useMemo(() => {
    if (!inspectedEvent || !analysis?.correlations) return [];
    return analysis.correlations.filter((r) => r.event_ids.includes(inspectedEvent.event_id));
  }, [inspectedEvent, analysis]);

  const inspectedAnomalies = useMemo(() => {
    if (!inspectedEvent || !analysis?.anomalies) return [];
    return analysis.anomalies.filter((a) => a.relevant_event_ids.includes(inspectedEvent.event_id));
  }, [inspectedEvent, analysis]);

  if (!activeCase) {
    return (
      <NoCaseSelected
        onLoadDemo={async () => {
          await loadDemo('checkpoint4');
        }}
      />
    );
  }

  const currentColor = currentEvent
    ? getSourceColor(currentEvent.source_filename, allSources)
    : null;
  const isCurrentAnomaly = currentAnomalies.length > 0;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Top Bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            to="/timeline"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Full Timeline
          </Link>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Investigation Replay Mode
          </h2>
          <p className="text-xs text-slate-400">
            {activeCase.name} · Replaying <span className="font-mono text-cyan-300">{orderedEvents.length}</span> normalized UTC events chronologically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unresolvedEvents.length > 0 && (
            <button
              onClick={() => setShowUnresolved((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                showUnresolved
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {unresolvedEvents.length} Unresolved Timestamp{unresolvedEvents.length > 1 ? 's' : ''}
            </button>
          )}
          <button
            onClick={() => {
              if (currentEvent) setInspectedEventId(currentEvent.event_id);
              setInspectorOpen((prev) => !prev);
            }}
            className="btn-secondary py-1.5 text-xs"
          >
            <FileJson className="h-3.5 w-3.5 text-cyan-400" />
            {inspectorOpen ? 'Hide Inspector' : 'Inspect Event'}
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchData} />}

      {loading ? (
        <LoadingView message="Preparing chronological replay sequence..." />
      ) : orderedEvents.length === 0 ? (
        <EmptyState
          title="No Normalized UTC Events Available to Replay"
          description="Chronological replay only plays events with valid UTC timestamps. Upload evidence with resolvable timestamps (or specify source timezones) without assigning fake times to unknown records."
        />
      ) : (
        <>
          {/* Unresolved Timestamps Drawer */}
          {showUnresolved && unresolvedEvents.length > 0 && (
            <div className="panel border-amber-500/35 bg-amber-500/5 p-4 animate-fade-in">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Excluded from Chronological Playback ({unresolvedEvents.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-amber-100/80">
                    These events have missing, ambiguous, or invalid timestamps. CHRONOS never silently invents timestamps for them.
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {unresolvedEvents.map((ev) => (
                  <button
                    key={ev.event_id}
                    onClick={() => {
                      setInspectedEventId(ev.event_id);
                      setInspectorOpen(true);
                    }}
                    className="rounded-lg border border-amber-500/25 bg-[#0b1120] p-2.5 text-left transition hover:border-amber-400/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-medium text-white">
                        {extractAction(ev)}
                      </span>
                      <TimestampStatusBadge status={ev.timestamp_status} />
                    </div>
                    <p className="mt-1 truncate font-mono text-[10px] text-slate-400">
                      {ev.source_filename} #{ev.record_number} · raw: {String(ev.original_timestamp ?? 'null')}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Replay Control Panel */}
          <ReplayControls
            total={orderedEvents.length}
            currentIndex={currentIndex}
            isPlaying={isPlaying}
            speed={speed}
            currentTimestamp={currentEvent?.normalized_timestamp_utc}
            onPlay={handlePlay}
            onPause={handlePause}
            onStop={handleStop}
            onPrev={handlePrev}
            onNext={handleNext}
            onSeek={handleSeek}
            onSpeedChange={setSpeed}
          />

          {/* Main Replay Stage + Optional Side Inspector */}
          <div className={`grid grid-cols-1 gap-5 ${inspectorOpen ? 'xl:grid-cols-3' : ''}`}>
            <div className={`space-y-4 ${inspectorOpen ? 'xl:col-span-2' : ''}`}>
              {/* Suspicious Sequence Alert Banner */}
              {isCurrentAnomaly && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-4 animate-anomaly-pulse">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldAlert className="h-5 w-5 text-rose-400" />
                    <span className="text-sm font-bold text-rose-200">
                      Potential Anomaly Detected
                    </span>
                    <span className="rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                      Not confirmed criminal activity
                    </span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {currentAnomalies.map((an, idx) => (
                      <div
                        key={`${an.finding_id}-${idx}`}
                        className="rounded-lg border border-rose-500/30 bg-[#0b1120]/90 p-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={an.severity} />
                          <span className="text-xs font-semibold text-white">
                            {formatRuleName(an.rule_name)}
                          </span>
                          <ConfidenceBadge confidence={an.confidence} />
                        </div>
                        <p className="mt-1.5 text-xs text-slate-200">{an.detection_reason}</p>
                        <p className="mt-1 text-[11px] text-slate-400">{an.confidence_explanation}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {an.original_source_references.slice(0, 6).map((ref) => {
                            const isSelf = ref.event_id === currentEvent?.event_id;
                            return (
                              <button
                                key={`${ref.event_id}-${ref.record_number}`}
                                onClick={() => handleJumpToEvent(ref.event_id)}
                                className={`rounded border px-2 py-0.5 font-mono text-[10px] transition ${
                                  isSelf
                                    ? 'border-rose-400 bg-rose-500/25 text-white'
                                    : 'border-slate-700 bg-slate-800/70 text-slate-300 hover:border-cyan-400 hover:text-cyan-200'
                                }`}
                              >
                                {ref.source_filename} #{ref.record_number}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Current Event Stage Card + Relationship Visualization */}
              {currentEvent && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Hero Current Event Card */}
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedEventId(currentEvent.event_id);
                      setInspectorOpen(true);
                    }}
                    className={`panel group relative overflow-hidden p-5 text-left transition hover:border-cyan-400/70 lg:col-span-6 ${
                      isCurrentAnomaly
                        ? 'border-rose-500/60 shadow-[0_0_28px_rgba(244,63,94,0.2)]'
                        : 'border-cyan-500/50 animate-replay-glow'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium"
                        style={{
                          borderColor: `${currentColor?.hex}66`,
                          color: currentColor?.hex,
                          backgroundColor: `${currentColor?.hex}18`,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: currentColor?.hex }}
                        />
                        {currentEvent.source_filename} #{currentEvent.record_number}
                      </span>
                      <TimestampStatusBadge status={currentEvent.timestamp_status} />
                    </div>

                    <h3 className="mt-4 font-mono text-2xl font-bold tracking-tight text-white">
                      {extractAction(currentEvent)}
                    </h3>

                    <div className="mt-2 inline-flex items-center gap-2 font-mono text-xs text-cyan-300">
                      <Clock className="h-3.5 w-3.5" />
                      {formatUtcDate(currentEvent.normalized_timestamp_utc)}
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-2.5 text-xs">
                      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2">
                        <User className="h-3.5 w-3.5 shrink-0 text-violet-400" />
                        <span className="truncate font-mono text-slate-200">
                          {extractActor(currentEvent) || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                        <span className="truncate font-mono text-slate-200">
                          {extractIp(currentEvent) || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2">
                        <Laptop className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate font-mono text-slate-200">
                          {extractDevice(currentEvent) || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2">
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span className="truncate font-mono text-slate-200">
                          {extractSessionId(currentEvent) || '—'}
                        </span>
                      </div>
                    </div>

                    <p className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px] text-slate-400 group-hover:text-cyan-300">
                      <span className="font-mono">Event ID: {currentEvent.event_id.slice(0, 14)}…</span>
                      <span>Click to inspect raw record →</span>
                    </p>
                  </button>

                  {/* Animated Connector + Correlated Events Panel */}
                  <div className="panel relative flex flex-col overflow-hidden lg:col-span-6">
                    {/* Decorative animated SVG link indicator on large screens */}
                    {currentCorrelations.length > 0 && (
                      <svg
                        className="pointer-events-none absolute -left-3 top-1/2 hidden h-12 w-6 -translate-y-1/2 lg:block"
                        viewBox="0 0 24 48"
                        fill="none"
                      >
                        <path
                          d="M0 24 C 12 24, 12 24, 24 24"
                          stroke="#a78bfa"
                          strokeWidth="2"
                          className="animate-dash-flow"
                        />
                      </svg>
                    )}

                    <div className="panel-header py-3">
                      <div className="flex items-center gap-2">
                        <GitFork className="h-4 w-4 text-violet-400" />
                        <h3 className="text-sm font-semibold text-white">
                          Correlated Events ({currentCorrelations.length})
                        </h3>
                      </div>
                    </div>

                    {currentCorrelations.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                        <GitFork className="h-7 w-7 text-slate-700" />
                        <p className="mt-2 text-xs text-slate-400">
                          No backend-verified cross-source correlations for this event.
                        </p>
                      </div>
                    ) : (
                      <div className="max-h-[290px] flex-1 space-y-2.5 overflow-y-auto p-4">
                        {currentCorrelations.slice(0, 12).map((rel) => {
                          const otherId = rel.event_ids.find((id) => id !== currentEvent.event_id);
                          const other = otherId ? eventsMap.get(otherId) : undefined;
                          const otherColor = other
                            ? getSourceColor(other.source_filename, allSources)
                            : null;
                          return (
                            <div
                              key={rel.relationship_id}
                              className="rounded-lg border border-violet-500/30 bg-[#0b1120] p-3 transition hover:border-cyan-400/60"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate font-mono text-xs font-semibold text-white">
                                    {other ? extractAction(other) : 'Linked Event'}
                                  </p>
                                  <p
                                    className="truncate font-mono text-[10px]"
                                    style={{ color: otherColor?.hex || '#94a3b8' }}
                                  >
                                    {other ? `${other.source_filename} #${other.record_number}` : otherId}
                                  </p>
                                </div>
                                {other && other.normalized_timestamp_utc && (
                                  <button
                                    onClick={() => handleJumpToEvent(other.event_id)}
                                    className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-slate-700 px-2 py-0.5 text-[10px] font-medium text-cyan-300 hover:border-cyan-400"
                                  >
                                    Jump <ArrowUpRight className="h-3 w-3" />
                                  </button>
                                )}
                              </div>

                              <p className="mt-1.5 text-[11px] text-slate-300">{rel.explanation}</p>

                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                {rel.shared_identifiers.map((s) => (
                                  <span
                                    key={`${s.field}-${s.value}`}
                                    className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200"
                                  >
                                    {s.field}={s.value}
                                  </span>
                                ))}
                                {rel.temporal_distance_seconds !== null && (
                                  <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                    Δ {Math.round(rel.temporal_distance_seconds)}s
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {currentCorrelations.length > 12 && (
                          <p className="text-center text-[11px] text-slate-500">
                            Showing 12 of {currentCorrelations.length} correlations. Open the Event Inspector for more.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Side Event Inspector */}
            {inspectorOpen && (
              <div className="xl:col-span-1">
                <div className="h-full max-h-[540px]">
                  <ReplayInspector
                    event={inspectedEvent}
                    correlations={inspectedCorrelations}
                    anomalies={inspectedAnomalies}
                    eventsMap={eventsMap}
                    onJumpToEvent={handleJumpToEvent}
                    onClose={() => setInspectorOpen(false)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Visual Replay Timeline */}
          <ReplayBottomTimeline
            events={orderedEvents}
            allSources={allSources}
            currentIndex={currentIndex}
            correlatedIds={correlatedEventIds}
            anomalousIds={anomalousIds}
            zoom={zoom}
            onZoomChange={setZoom}
            onSelectIndex={(idx) => {
              handleSeek(idx);
              const ev = orderedEvents[idx];
              if (ev) setInspectedEventId(ev.event_id);
            }}
          />

          {/* Completion Summary Modal */}
          {showSummary && (
            <ReplaySummaryModal
              totalReplayed={summaryStats.totalReplayed}
              sourceCount={summaryStats.sourceCount}
              anomaliesEncountered={summaryStats.anomaliesEncountered}
              correlationsEncountered={summaryStats.correlationsEncountered}
              uncertainTimestamps={summaryStats.uncertainTimestamps}
              durationText={summaryStats.durationText}
              onReplayAgain={() => {
                setShowSummary(false);
                setCurrentIndex(0);
                setIsPlaying(true);
              }}
              onReturnToTimeline={() => navigate('/timeline')}
              onClose={() => setShowSummary(false)}
            />
          )}
        </>
      )}
    </div>
  );
}
