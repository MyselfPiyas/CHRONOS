import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Filter,
  Loader2,
  Maximize2,
  Play,
  RefreshCw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DataSet } from 'vis-data';
import { Timeline } from 'vis-timeline/standalone';
import 'vis-timeline/styles/vis-timeline-graph2d.css';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import type { AnalysisResponse, ForensicEvent } from '../api/types';
import { EventInspector } from '../components/EventInspector';
import { InvestigationAssistantPanel } from '../components/InvestigationAssistantPanel';
import { EmptyState, ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { TimestampStatusBadge } from '../components/StatusBadge';
import { useCases } from '../context/CaseContext';
import {
  extractAction,
  extractActor,
  extractIp,
  extractSessionId,
  formatUtcDate,
  getSourceColor,
} from '../utils/eventHelpers';

export function TimelinePage() {
  const { activeCase, loadDemo } = useCases();
  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [reconstructing, setReconstructing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [sourceFilter, setSourceFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const timelineRef = useRef<HTMLDivElement>(null);
  const timelineInstance = useRef<Timeline | null>(null);

  const fetchData = useCallback(async () => {
    if (!activeCase) return;
    setLoading(true);
    setError(null);
    try {
      const [tlRes, anRes] = await Promise.all([
        api.getTimeline(activeCase.case_id),
        api.getAnalysis(activeCase.case_id),
      ]);
      setEvents(tlRes.events);
      setAnalysis(anRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load timeline');
    } finally {
      setLoading(false);
    }
  }, [activeCase]);

  useEffect(() => {
    setSelectedEventId(null);
    fetchData();
  }, [fetchData]);

  const handleReconstruct = async () => {
    if (!activeCase) return;
    setReconstructing(true);
    setError(null);
    try {
      await api.reconstruct(activeCase.case_id);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconstruction failed');
    } finally {
      setReconstructing(false);
    }
  };

  const anomalousEventIds = useMemo(() => {
    const ids = new Set<string>();
    analysis?.anomalies?.forEach((a) => a.relevant_event_ids.forEach((id) => ids.add(id)));
    return ids;
  }, [analysis]);

  const allSources = useMemo(
    () => Array.from(new Set(events.map((e) => e.source_filename))).sort(),
    [events]
  );

  const allActions = useMemo(
    () => Array.from(new Set(events.map((e) => extractAction(e)))).sort(),
    [events]
  );

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((e) => {
      if (sourceFilter !== 'all' && e.source_filename !== sourceFilter) return false;
      if (actionFilter !== 'all' && extractAction(e) !== actionFilter) return false;
      if (statusFilter !== 'all' && e.timestamp_status !== statusFilter) return false;
      if (q) {
        const ip = (extractIp(e) || '').toLowerCase();
        const actor = (extractActor(e) || '').toLowerCase();
        const sess = (extractSessionId(e) || '').toLowerCase();
        const action = extractAction(e).toLowerCase();
        const src = e.source_filename.toLowerCase();
        if (!ip.includes(q) && !actor.includes(q) && !sess.includes(q) && !action.includes(q) && !src.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [events, sourceFilter, actionFilter, statusFilter, searchQuery]);

  const normalizedFiltered = useMemo(
    () => filteredEvents.filter((e) => Boolean(e.normalized_timestamp_utc)),
    [filteredEvents]
  );

  const unresolvedFiltered = useMemo(
    () => filteredEvents.filter((e) => !e.normalized_timestamp_utc),
    [filteredEvents]
  );

  const selectedEvent = useMemo(
    () => events.find((e) => e.event_id === selectedEventId) ?? null,
    [events, selectedEventId]
  );

  // Build Recharts density buckets
  const densityData = useMemo(() => {
    if (normalizedFiltered.length === 0) return [];
    const buckets: Record<string, number> = {};
    normalizedFiltered.forEach((ev) => {
      const iso = ev.normalized_timestamp_utc!;
      const label = iso.slice(11, 16); // HH:MM UTC
      buckets[label] = (buckets[label] || 0) + 1;
    });
    return Object.entries(buckets)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, count]) => ({ time, count }));
  }, [normalizedFiltered]);

  // Mount / update vis-timeline
  useEffect(() => {
    if (!timelineRef.current) return;
    if (timelineInstance.current) {
      timelineInstance.current.destroy();
      timelineInstance.current = null;
    }
    if (normalizedFiltered.length === 0) return;

    const visibleSources = Array.from(new Set(normalizedFiltered.map((e) => e.source_filename))).sort();
    const groups = new DataSet(
      visibleSources.map((src) => ({
        id: src,
        content: src,
      }))
    );

    const items = new DataSet(
      normalizedFiltered.map((ev) => {
        const srcColor = getSourceColor(ev.source_filename, allSources);
        const isAnom = anomalousEventIds.has(ev.event_id);
        const action = extractAction(ev);
        const actor = extractActor(ev);
        return {
          id: ev.event_id,
          group: ev.source_filename,
          start: ev.normalized_timestamp_utc!,
          content: `<span class="font-mono">${action}</span>${actor ? ` <span style="opacity:0.7">(${actor})</span>` : ''}`,
          title: `${action}\nSource: ${ev.source_filename} #${ev.record_number}\nUTC: ${formatUtcDate(ev.normalized_timestamp_utc)}${actor ? `\nActor: ${actor}` : ''}`,
          className: isAnom ? 'tl-anomaly' : srcColor.className,
        };
      })
    );

    const instance = new Timeline(timelineRef.current, items, groups, {
      stack: true,
      showMajorLabels: true,
      showMinorLabels: true,
      zoomable: true,
      moveable: true,
      selectable: true,
      orientation: 'top',
      minHeight: 240,
      maxHeight: 380,
      margin: { item: 8, axis: 6 },
      tooltip: { followMouse: true },
    });

    instance.on('select', (props: { items: string[] }) => {
      if (props.items?.length > 0) {
        setSelectedEventId(String(props.items[0]));
      }
    });

    timelineInstance.current = instance;

    return () => {
      instance.destroy();
      timelineInstance.current = null;
    };
  }, [normalizedFiltered, allSources, anomalousEventIds]);

  const handleZoom = (factor: number) => {
    const inst = timelineInstance.current;
    if (!inst) return;
    if (factor === 0) {
      inst.fit({ animation: { duration: 250, easingFunction: 'easeInOutQuad' } });
    } else {
      const range = inst.getWindow();
      const center = (range.start.getTime() + range.end.getTime()) / 2;
      const half = ((range.end.getTime() - range.start.getTime()) / 2) * factor;
      inst.setWindow(new Date(center - half), new Date(center + half), {
        animation: { duration: 200, easingFunction: 'easeInOutQuad' },
      });
    }
  };

  if (!activeCase) {
    return (
      <NoCaseSelected
        onLoadDemo={async () => {
          await loadDemo('checkpoint4');
        }}
      />
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-cyan-400">Chronological Analysis</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Timeline Reconstruction
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {activeCase.name} ·{' '}
            <span className="font-mono text-emerald-300">{normalizedFiltered.length}</span> ordered ·{' '}
            <span className="font-mono text-amber-300">{unresolvedFiltered.length}</span> unresolved
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/replay"
            className="inline-flex items-center gap-2 rounded-lg border border-violet-500/50 bg-gradient-to-r from-violet-600/25 to-cyan-500/20 px-4 py-2 text-xs font-semibold text-white shadow-glowPurple transition hover:from-violet-500/35 hover:to-cyan-500/30"
          >
            <Play className="h-3.5 w-3.5 fill-cyan-300 text-cyan-300" />
            Investigation Replay
          </Link>
          <button
            type="button"
            onClick={() => setAssistantOpen((prev) => !prev)}
            className="btn-secondary py-2 text-xs"
          >
            <Bot className="h-3.5 w-3.5 text-cyan-400" />
            {assistantOpen ? 'Hide Assistant' : 'Assistant'}
          </button>
          <button
            onClick={handleReconstruct}
            disabled={reconstructing}
            className="btn-primary py-2 text-xs"
          >
            {reconstructing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Re-run Reconstruction
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchData} />}

      {assistantOpen && activeCase && (
        <InvestigationAssistantPanel
          caseId={activeCase.case_id}
          selectedEventId={selectedEventId}
          onSelectEvent={(eventId) => setSelectedEventId(eventId)}
          onClose={() => setAssistantOpen(false)}
        />
      )}

      {/* Filter Bar */}
      <div className="panel grid grid-cols-1 gap-3 p-4 md:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search IP, account, session ID, action..."
            className="input-field pl-9"
          />
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by source file"
        >
          <option value="all">All Sources ({allSources.length})</option>
          {allSources.map((src) => (
            <option key={src} value={src}>
              {src}
            </option>
          ))}
        </select>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by event type"
        >
          <option value="all">All Event Types ({allActions.length})</option>
          {allActions.map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field"
          aria-label="Filter by timestamp status"
        >
          <option value="all">All Statuses</option>
          <option value="normalized">Normalized</option>
          <option value="missing_timezone">Missing Timezone</option>
          <option value="ambiguous">Ambiguous</option>
          <option value="invalid">Invalid</option>
        </select>
      </div>

      {loading ? (
        <LoadingView message="Reconstructing chronological UTC timeline..." />
      ) : events.length === 0 ? (
        <EmptyState
          title="No Evidence Events Ingested"
          description="Upload CSV or JSON log files in the Evidence Upload Centre to reconstruct a chronological timeline."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          {/* Left 2 Columns: Interactive Timeline + Density + Table */}
          <div className="space-y-6 xl:col-span-2">
            {/* Interactive vis-timeline */}
            <div className="panel overflow-hidden">
              <div className="panel-header">
                <div className="flex items-center gap-2">
                  <Filter className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white">Interactive UTC Timeline</h3>
                  <span className="hidden rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300 sm:inline">
                    Red = flagged in anomaly
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleZoom(0.65)}
                    className="btn-ghost p-1.5"
                    title="Zoom in"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleZoom(1.5)}
                    className="btn-ghost p-1.5"
                    title="Zoom out"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleZoom(0)}
                    className="btn-ghost p-1.5"
                    title="Fit all events"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="chronos-timeline p-4">
                {normalizedFiltered.length === 0 ? (
                  <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-800 text-xs text-slate-500">
                    No events with normalized UTC timestamps match your current filters.
                  </div>
                ) : (
                  <div ref={timelineRef} />
                )}
              </div>
            </div>

            {/* Event Density Chart */}
            {densityData.length > 0 && (
              <div className="panel p-5">
                <div className="mb-3">
                  <h3 className="text-sm font-semibold text-white">Event Density (UTC HH:MM)</h3>
                  <p className="text-xs text-slate-400">Concentration of normalized events over time.</p>
                </div>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={densityData} margin={{ top: 5, right: 10, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="chronosCyan" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                          <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                      <XAxis dataKey="time" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="count"
                        stroke="#22d3ee"
                        strokeWidth={2}
                        fill="url(#chronosCyan)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Chronological Events Table */}
            <div className="panel overflow-hidden">
              <div className="panel-header">
                <h3 className="text-sm font-semibold text-white">
                  Event Ledger ({filteredEvents.length})
                </h3>
              </div>
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0b1120] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Timestamp (UTC)</th>
                      <th className="px-4 py-2.5 font-semibold">Source</th>
                      <th className="px-4 py-2.5 font-semibold">Action</th>
                      <th className="px-4 py-2.5 font-semibold">Actor</th>
                      <th className="px-4 py-2.5 font-semibold">IP</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredEvents.map((ev) => {
                      const active = ev.event_id === selectedEventId;
                      const isAnom = anomalousEventIds.has(ev.event_id);
                      const srcColor = getSourceColor(ev.source_filename, allSources);
                      return (
                        <tr
                          key={ev.event_id}
                          onClick={() => setSelectedEventId(ev.event_id)}
                          className={`cursor-pointer transition hover:bg-slate-800/50 ${
                            active ? 'bg-cyan-500/10' : isAnom ? 'bg-rose-500/5' : ''
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-200">
                            {formatUtcDate(ev.normalized_timestamp_utc)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <span className={`font-mono text-[11px] ${srcColor.text}`}>
                              {ev.source_filename}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono font-medium text-white">
                            {extractAction(ev)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-300">
                            {extractActor(ev) || '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-300">
                            {extractIp(ev) || '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <TimestampStatusBadge status={ev.timestamp_status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right Column: Inspector */}
          <div className="xl:col-span-1">
            <div className="xl:sticky xl:top-20">
              <EventInspector
                event={selectedEvent}
                onClose={selectedEvent ? () => setSelectedEventId(null) : undefined}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
