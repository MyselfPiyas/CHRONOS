import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  Position,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Bookmark,
  Compass,
  Crosshair,
  Download,
  FileText,
  GitBranch,
  HelpCircle,
  Loader2,
  Mail,
  Plus,
  Server,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  AnalysisResponse,
  ForensicEvent,
  InvestigationNote,
  InvestigationNoteType,
} from '../api/types';
import { EmptyState, ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { ConfidenceBadge, TimestampStatusBadge } from '../components/StatusBadge';
import { useCases } from '../context/CaseContext';
import {
  extractAction,
  extractActor,
  extractDevice,
  extractIp,
  formatUtcDate,
} from '../utils/eventHelpers';
import {
  buildEvidencePath,
  classifyEventCategory,
  computeWhatIfConnections,
  DEFAULT_WHAT_IF_FILTERS,
  type DiscoveredConnection,
  type EventCategory,
  getCategoryStyle,
  WHAT_IF_QUESTIONS,
  type WhatIfFilters,
  type WhatIfQuestionId,
} from '../utils/whatIfEngine';
import { generateWhatIfPdf } from '../utils/whatIfPdf';

interface WhatIfNodeData extends Record<string, unknown> {
  title: string;
  source: string;
  timestamp: string;
  actor: string | null;
  ip: string | null;
  categoryLabel: string;
  category: EventCategory;
  borderColor: string;
  badgeBg: string;
  textColor: string;
  dashed: boolean;
  isCentral: boolean;
  isSuspicious: boolean;
}

function CategoryIcon({ category, isSuspicious }: { category: EventCategory; isSuspicious: boolean }) {
  if (isSuspicious) return <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />;
  switch (category) {
    case 'login':
      return <UserCheck className="h-3.5 w-3.5 text-cyan-300" />;
    case 'email':
      return <Mail className="h-3.5 w-3.5 text-violet-300" />;
    case 'server':
      return <Server className="h-3.5 w-3.5 text-emerald-300" />;
    case 'file':
      return <FileText className="h-3.5 w-3.5 text-sky-300" />;
    default:
      return <Compass className="h-3.5 w-3.5 text-slate-300" />;
  }
}

function WhatIfGraphNode({ data }: { data: WhatIfNodeData }) {
  return (
    <div
      className={`rounded-xl bg-[#101624] px-3 py-2.5 shadow-xl transition ${
        data.isCentral
          ? 'min-w-[220px] max-w-[240px] border-2 animate-replay-glow'
          : 'min-w-[175px] max-w-[205px] border'
      }`}
      style={{
        borderColor: data.isCentral ? '#22d3ee' : data.borderColor,
        borderStyle: data.dashed ? 'dashed' : 'solid',
      }}
    >
      <Handle type="target" position={Position.Top} className="!opacity-0" />
      <Handle type="source" position={Position.Bottom} className="!opacity-0" />
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
          style={{ backgroundColor: data.badgeBg, color: data.textColor }}
        >
          <CategoryIcon category={data.category} isSuspicious={data.isSuspicious} />
          {data.isCentral ? 'Central Focus' : data.categoryLabel}
        </span>
      </div>
      <p className="mt-1.5 truncate font-mono text-xs font-bold text-white">{data.title}</p>
      <p className="truncate font-mono text-[10px] text-slate-400">{data.source}</p>
      <p className="mt-0.5 truncate font-mono text-[9px] text-slate-500">{data.timestamp}</p>
      {(data.actor || data.ip) && (
        <div className="mt-1.5 flex items-center gap-2 border-t border-slate-800/80 pt-1 text-[9px] font-mono text-slate-300">
          {data.actor && <span className="truncate">{data.actor}</span>}
          {data.ip && <span className="truncate text-cyan-300/90">{data.ip}</span>}
        </div>
      )}
    </div>
  );
}

const nodeTypes = { whatIf: WhatIfGraphNode };

export function WhatIfPage() {
  const { activeCase, loadDemo } = useCases();
  const [searchParams, setSearchParams] = useSearchParams();

  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [notes, setNotes] = useState<InvestigationNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [centralEventId, setCentralEventId] = useState<string | null>(searchParams.get('eventId'));
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const [filters, setFilters] = useState<WhatIfFilters>(DEFAULT_WHAT_IF_FILTERS);
  const [activeQuestion, setActiveQuestion] = useState<WhatIfQuestionId>('none');
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [tab, setTab] = useState<'graph' | 'path' | 'notes'>('graph');

  // Note creation state
  const [noteType, setNoteType] = useState<InvestigationNoteType>('observation');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteFeedback, setNoteFeedback] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    if (!activeCase) return;
    setLoading(true);
    setError(null);
    try {
      const [evRes, anRes] = await Promise.all([
        api.getEvents(activeCase.case_id),
        api.getAnalysis(activeCase.case_id),
      ]);
      setEvents(evRes);
      setAnalysis(anRes);

      try {
        const noteRes = await api.listNotes(activeCase.case_id);
        setNotes(noteRes);
      } catch {
        // Backend may not have been restarted with the new /notes route yet
        setNotes([]);
      }

      const urlId = searchParams.get('eventId');
      if (urlId && evRes.some((e) => e.event_id === urlId)) {
        setCentralEventId(urlId);
      } else if (evRes.length > 0) {
        setCentralEventId((prev) => (prev && evRes.some((e) => e.event_id === prev) ? prev : evRes[0].event_id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load What-If investigation data');
    } finally {
      setLoading(false);
    }
  }, [activeCase, searchParams]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const eventsMap = useMemo(() => {
    const map = new Map<string, ForensicEvent>();
    events.forEach((e) => map.set(e.event_id, e));
    return map;
  }, [events]);

  const suspiciousIds = useMemo(() => {
    const set = new Set<string>();
    analysis?.anomalies?.forEach((a) => a.relevant_event_ids.forEach((id) => set.add(id)));
    return set;
  }, [analysis]);

  const centralEvent = centralEventId ? eventsMap.get(centralEventId) ?? null : null;

  const connections = useMemo(() => {
    if (!centralEvent) return [];
    return computeWhatIfConnections(centralEvent, events, analysis, filters);
  }, [centralEvent, events, analysis, filters]);

  useEffect(() => {
    if (connections.length > 0) {
      setSelectedConnId((prev) => (prev && connections.some((c) => c.id === prev) ? prev : connections[0].id));
    } else {
      setSelectedConnId(null);
    }
  }, [connections]);

  const selectedConnection: DiscoveredConnection | null = useMemo(
    () => connections.find((c) => c.id === selectedConnId) ?? null,
    [connections, selectedConnId]
  );

  const evidencePath = useMemo(() => {
    if (!centralEvent) return [];
    return buildEvidencePath(centralEvent, connections);
  }, [centralEvent, connections]);

  // Branching controls
  const branchToEvent = (eventId: string) => {
    if (!eventId || eventId === centralEventId) return;
    if (centralEventId) {
      setHistoryStack((prev) => [...prev, centralEventId]);
    }
    setCentralEventId(eventId);
    setSearchParams({ eventId });
    setSelectedConnId(null);
  };

  const handleGoBack = () => {
    if (historyStack.length === 0) return;
    const prevId = historyStack[historyStack.length - 1];
    setHistoryStack((prev) => prev.slice(0, -1));
    setCentralEventId(prevId);
    setSearchParams({ eventId: prevId });
  };

  const applyQuestion = (questionId: WhatIfQuestionId) => {
    if (activeQuestion === questionId) {
      setActiveQuestion('none');
      setFilters(DEFAULT_WHAT_IF_FILTERS);
      return;
    }
    const q = WHAT_IF_QUESTIONS.find((item) => item.id === questionId);
    if (!q) return;
    setActiveQuestion(questionId);
    setFilters({ ...DEFAULT_WHAT_IF_FILTERS, ...q.filters });
  };

  const toggleFilter = (key: keyof WhatIfFilters) => {
    setActiveQuestion('none');
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Build radial React Flow graph (capped at 16 connected nodes around center for clean readability)
  const { nodes, edges } = useMemo(() => {
    if (!centralEvent) return { nodes: [] as Node[], edges: [] as Edge[] };
    const centralCat = classifyEventCategory(centralEvent);
    const centralSusp = suspiciousIds.has(centralEvent.event_id);
    const centralUncertain = !centralEvent.normalized_timestamp_utc;
    const cStyle = getCategoryStyle(centralCat, centralSusp, centralUncertain);

    const nodeList: Node[] = [
      {
        id: centralEvent.event_id,
        type: 'whatIf',
        position: { x: 0, y: 0 },
        data: {
          title: extractAction(centralEvent),
          source: `${centralEvent.source_filename} #${centralEvent.record_number}`,
          timestamp: formatUtcDate(centralEvent.normalized_timestamp_utc),
          actor: extractActor(centralEvent),
          ip: extractIp(centralEvent),
          categoryLabel: cStyle.label,
          category: centralCat,
          borderColor: cStyle.border,
          badgeBg: cStyle.badgeBg,
          textColor: cStyle.text,
          dashed: cStyle.dashed,
          isCentral: true,
          isSuspicious: centralSusp,
        },
      },
    ];

    const capped = connections.slice(0, 16);
    const edgeList: Edge[] = [];
    const radius = capped.length <= 6 ? 270 : 340;

    capped.forEach((conn, idx) => {
      const angle = (idx / capped.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.round(Math.cos(angle) * radius);
      const y = Math.round(Math.sin(angle) * radius);
      const ev = conn.relatedEvent;
      const cat = classifyEventCategory(ev);
      const susp = suspiciousIds.has(ev.event_id);
      const uncertain = !ev.normalized_timestamp_utc;
      const style = getCategoryStyle(cat, susp, uncertain);
      const isSelected = conn.id === selectedConnId;

      nodeList.push({
        id: ev.event_id,
        type: 'whatIf',
        position: { x, y },
        data: {
          title: extractAction(ev),
          source: `${ev.source_filename} #${ev.record_number}`,
          timestamp: formatUtcDate(ev.normalized_timestamp_utc),
          actor: extractActor(ev),
          ip: extractIp(ev),
          categoryLabel: style.label,
          category: cat,
          borderColor: isSelected ? '#22d3ee' : style.border,
          badgeBg: style.badgeBg,
          textColor: style.text,
          dashed: style.dashed,
          isCentral: false,
          isSuspicious: susp,
        },
      });

      const stroke = isSelected
        ? '#22d3ee'
        : conn.tier === 'rule_based'
          ? '#a78bfa'
          : '#64748b';

      edgeList.push({
        id: conn.id,
        source: centralEvent.event_id,
        target: ev.event_id,
        animated: isSelected || conn.tier === 'rule_based',
        label: conn.sharedIdentifiers.length > 0
          ? conn.sharedIdentifiers.map((s) => s.field).slice(0, 2).join(', ')
          : conn.temporalDistanceSeconds !== null
            ? `${Math.round(conn.temporalDistanceSeconds)}s`
            : 'match',
        labelStyle: { fill: isSelected ? '#cffafe' : '#cbd5e1', fontSize: 9, fontFamily: 'JetBrains Mono' },
        labelBgStyle: { fill: '#0b1120', fillOpacity: 0.9 },
        style: { stroke, strokeWidth: isSelected ? 2.5 : 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 12, height: 12 },
      });
    });

    return { nodes: nodeList, edges: edgeList };
  }, [centralEvent, connections, suspiciousIds, selectedConnId]);

  const handleSaveNote = async (override?: { type: InvestigationNoteType; title: string; content: string }) => {
    if (!activeCase) return;
    const type = override?.type ?? noteType;
    const title = (override?.title ?? noteTitle).trim();
    const content = (override?.content ?? noteContent).trim();
    if (!title || !content) return;

    setSavingNote(true);
    setNoteFeedback(null);
    try {
      const saved = await api.createNote(activeCase.case_id, {
        event_id: centralEvent?.event_id ?? null,
        note_type: type,
        title,
        content,
        metadata: {
          branch_history: historyStack,
          active_question: activeQuestion,
          connection_count: connections.length,
        },
      });
      setNotes((prev) => [saved, ...prev]);
      if (!override) {
        setNoteTitle('');
        setNoteContent('');
      }
      setNoteFeedback(`Saved ${type} to backend case store.`);
      setTimeout(() => setNoteFeedback(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save investigation note');
    } finally {
      setSavingNote(false);
    }
  };

  const handleExportPdf = () => {
    if (!activeCase || !centralEvent) return;
    const qLabel = WHAT_IF_QUESTIONS.find((q) => q.id === activeQuestion)?.label;
    generateWhatIfPdf({
      caseData: activeCase,
      centralEvent,
      connections,
      evidencePath,
      notes,
      activeQuestionLabel: qLabel,
    });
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
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-violet-400">What-If Investigation Mode</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Explore Alternative Evidence Connections
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Select any event as the central focus to explore backend correlations, filter-matched hypotheses, and cross-source evidence paths.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {historyStack.length > 0 && (
            <button onClick={handleGoBack} className="btn-secondary py-1.5 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back ({historyStack.length})
            </button>
          )}
          <button
            onClick={() =>
              centralEvent &&
              handleSaveNote({
                type: 'branch',
                title: `Branch: ${extractAction(centralEvent)}`,
                content: `Explored ${connections.length} connection(s) from ${centralEvent.source_filename} #${centralEvent.record_number}. Breadcrumb depth: ${historyStack.length + 1}.`,
              })
            }
            disabled={!centralEvent || savingNote}
            className="btn-secondary py-1.5 text-xs"
          >
            <GitBranch className="h-3.5 w-3.5 text-violet-300" />
            Save Branch
          </button>
          <button
            onClick={handleExportPdf}
            disabled={!centralEvent}
            className="btn-primary py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchAll} />}
      {noteFeedback && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
          {noteFeedback}
        </div>
      )}

      {loading ? (
        <LoadingView message="Loading evidence graph & backend correlations..." />
      ) : events.length === 0 || !centralEvent ? (
        <EmptyState
          title="No Events Available for Exploration"
          description="Upload evidence logs and run timeline reconstruction first, then select any event to explore alternative connections."
          action={
            <Link to="/upload" className="btn-primary text-xs">
              Go to Upload Centre
            </Link>
          }
        />
      ) : (
        <>
          {/* Central Event Focus Banner + Selector */}
          <div className="panel flex flex-col justify-between gap-4 border-cyan-500/30 p-4 lg:flex-row lg:items-center">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-200">
                  <Crosshair className="h-3 w-3" />
                  Central Event
                </span>
                <span className="font-mono text-sm font-bold text-white">
                  {extractAction(centralEvent)}
                </span>
                <TimestampStatusBadge status={centralEvent.timestamp_status} />
              </div>
              <p className="font-mono text-[11px] text-slate-400">
                {centralEvent.source_filename} #{centralEvent.record_number} ·{' '}
                {formatUtcDate(centralEvent.normalized_timestamp_utc)} · ID: {centralEvent.event_id.slice(0, 12)}…
              </p>
              <p className="font-mono text-[11px] text-slate-300">
                Actor: {extractActor(centralEvent) || '—'} · IP: {extractIp(centralEvent) || '—'} · Device: {extractDevice(centralEvent) || '—'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="focal-event-select" className="sr-only">
                Change focal event
              </label>
              <select
                id="focal-event-select"
                value={centralEvent.event_id}
                onChange={(e) => branchToEvent(e.target.value)}
                className="input-field max-w-[280px] text-xs"
              >
                {events.map((ev) => (
                  <option key={ev.event_id} value={ev.event_id}>
                    {extractAction(ev)} · {ev.source_filename} #{ev.record_number}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* What-If Questions Bar */}
          <div className="panel space-y-3 p-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-cyan-400" />
              <span className="label-caps text-cyan-300">What-If Investigation Questions</span>
              {activeQuestion !== 'none' && (
                <button
                  onClick={() => {
                    setActiveQuestion('none');
                    setFilters(DEFAULT_WHAT_IF_FILTERS);
                  }}
                  className="ml-auto text-[11px] text-slate-400 hover:text-white"
                >
                  Reset Filters
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {WHAT_IF_QUESTIONS.map((q) => (
                <button
                  key={q.id}
                  onClick={() => applyQuestion(q.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    activeQuestion === q.id
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                      : 'border-slate-700/80 bg-[#0b1120] text-slate-300 hover:border-violet-500/50 hover:text-white'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>

            {/* Multi-select Filters */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3">
              <span className="label-caps mr-1">Filters:</span>
              {[
                ['sameIp', 'Same IP'],
                ['sameUser', 'Same User'],
                ['sameDevice', 'Same Device'],
                ['sameSession', 'Same Session'],
                ['sameSource', 'Same Source'],
                ['crossSourceOnly', 'Cross-Source'],
              ].map(([key, label]) => {
                const active = Boolean(filters[key as keyof WhatIfFilters]);
                return (
                  <button
                    key={key}
                    onClick={() => toggleFilter(key as keyof WhatIfFilters)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'border-violet-400/60 bg-violet-500/20 text-violet-200'
                        : 'border-slate-800 bg-[#0b1120] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}

              <select
                value={filters.timeWindowMinutes ?? ''}
                onChange={(e) => {
                  setActiveQuestion('none');
                  setFilters((prev) => ({
                    ...prev,
                    timeWindowMinutes: e.target.value ? Number(e.target.value) : null,
                  }));
                }}
                aria-label="Time window filter"
                className="rounded-md border border-slate-800 bg-[#0b1120] px-2.5 py-1 text-[11px] text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="">Time Window: Any</option>
                <option value="5">Within 5 min</option>
                <option value="10">Within 10 min</option>
                <option value="30">Within 30 min</option>
                <option value="60">Within 60 min</option>
              </select>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-800 bg-[#0b1120] p-1">
              <button
                onClick={() => setTab('graph')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  tab === 'graph' ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Connection Graph ({connections.length})
              </button>
              <button
                onClick={() => setTab('path')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  tab === 'path' ? 'bg-slate-800 text-violet-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Evidence Path ({evidencePath.length})
              </button>
              <button
                onClick={() => setTab('notes')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  tab === 'notes' ? 'bg-slate-800 text-emerald-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Notes & Bookmarks ({notes.length})
              </button>
            </div>

            {connections.length > 16 && tab === 'graph' && (
              <span className="text-[11px] text-amber-300">
                Displaying closest 16 of {connections.length} matching events in radial graph.
              </span>
            )}
          </div>

          {/* Tab Content */}
          {tab === 'graph' && (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              {/* Interactive Radial Node Graph */}
              <div className="panel h-[540px] overflow-hidden xl:col-span-2">
                {connections.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                    <AlertTriangle className="h-8 w-8 text-slate-600" />
                    <p className="mt-3 text-sm font-medium text-slate-200">
                      No Related Events Found
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-slate-400">
                      No backend correlations or records matched your current filters for this event. Try broadening the time window or clearing filters.
                    </p>
                  </div>
                ) : (
                  <ReactFlow
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    fitView
                    onEdgeClick={(_e, edge) => setSelectedConnId(edge.id)}
                    onNodeClick={(_e, node) => {
                      if (node.id === centralEvent.event_id) return;
                      const match = connections.find((c) => c.relatedEvent.event_id === node.id);
                      if (match) setSelectedConnId(match.id);
                    }}
                    proOptions={{ hideAttribution: true }}
                  >
                    <Background color="#1e293b" gap={24} size={1} />
                    <Controls />
                    <MiniMap
                      nodeColor={(n) => String((n.data as WhatIfNodeData)?.borderColor || '#22d3ee')}
                      maskColor="rgba(7, 11, 20, 0.72)"
                    />
                  </ReactFlow>
                )}
              </div>

              {/* Connection Explanation Panel */}
              <div className="panel flex h-[540px] flex-col overflow-hidden">
                <div className="panel-header">
                  <h3 className="text-sm font-semibold text-white">Connection Explanation</h3>
                </div>

                {!selectedConnection ? (
                  <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-500">
                    Click any connecting edge or surrounding node to inspect why two events are potentially related.
                  </div>
                ) : (
                  <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          selectedConnection.tier === 'rule_based'
                            ? 'border-violet-500/40 bg-violet-500/15 text-violet-200'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                        }`}
                      >
                        {selectedConnection.tier === 'rule_based'
                          ? 'Rule-Based Correlation'
                          : 'Hypothesized Match'}
                      </span>
                      <ConfidenceBadge confidence={selectedConnection.confidence} />
                    </div>

                    <p className="rounded-lg border border-slate-800 bg-[#0b1120] p-3 leading-relaxed text-slate-200">
                      {selectedConnection.explanation}
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg border border-slate-800 bg-[#070b14] p-2.5">
                        <p className="label-caps">Time Diff</p>
                        <p className="mt-1 font-mono text-white">
                          {selectedConnection.temporalDistanceSeconds !== null
                            ? `${Math.round(selectedConnection.temporalDistanceSeconds)}s`
                            : 'Unresolved'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-[#070b14] p-2.5">
                        <p className="label-caps">Rule / Basis</p>
                        <p className="mt-1 truncate font-mono text-[10px] text-cyan-300" title={selectedConnection.ruleName}>
                          {selectedConnection.ruleName}
                        </p>
                      </div>
                    </div>

                    {selectedConnection.sharedIdentifiers.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="label-caps">Shared Identifiers</p>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedConnection.sharedIdentifiers.map((s) => (
                            <span
                              key={`${s.field}-${s.value}`}
                              className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] text-cyan-200"
                            >
                              {s.field}={s.value}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        onClick={() => branchToEvent(selectedConnection.relatedEvent.event_id)}
                        className="btn-primary flex-1 py-1.5 text-xs"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        Make Central Event
                      </button>
                      <button
                        onClick={() =>
                          handleSaveNote({
                            type: 'bookmark',
                            title: `Link: ${extractAction(centralEvent)} ↔ ${extractAction(selectedConnection.relatedEvent)}`,
                            content: selectedConnection.explanation,
                          })
                        }
                        disabled={savingNote}
                        className="btn-secondary py-1.5 text-xs"
                        title="Bookmark this connection"
                      >
                        <Bookmark className="h-3.5 w-3.5 text-amber-300" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      <p className="label-caps">Related Raw Evidence ({selectedConnection.relatedEvent.source_filename} #{selectedConnection.relatedEvent.record_number})</p>
                      <pre className="max-h-36 overflow-auto rounded-lg border border-slate-800 bg-[#050810] p-2.5 font-mono text-[10px] text-cyan-100/90">
                        {JSON.stringify(selectedConnection.relatedEvent.original_record, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'path' && (
            <div className="panel mx-auto max-w-3xl space-y-1 p-6">
              <div className="mb-4">
                <h3 className="text-base font-semibold text-white">Chronological Evidence Path</h3>
                <p className="text-xs text-slate-400">
                  Ordered chain of directly observed, rule-correlated, and hypothesized records connected to the focal event.
                </p>
              </div>
              {evidencePath.map((step, idx) => (
                <div key={step.event.event_id}>
                  <button
                    onClick={() => branchToEvent(step.event.event_id)}
                    className={`flex w-full items-start justify-between gap-4 rounded-xl border p-4 text-left transition hover:border-cyan-400/60 ${
                      step.stepType === 'observed'
                        ? 'border-cyan-500/50 bg-cyan-500/10'
                        : step.stepType === 'rule_based'
                          ? 'border-violet-500/40 bg-violet-500/10'
                          : 'border-amber-500/30 bg-[#0b1120]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-white">
                          {idx + 1}. {extractAction(step.event)}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            step.stepType === 'observed'
                              ? 'bg-cyan-500/20 text-cyan-200'
                              : step.stepType === 'rule_based'
                                ? 'bg-violet-500/20 text-violet-200'
                                : 'bg-amber-500/15 text-amber-200'
                          }`}
                        >
                          {step.stepType === 'observed'
                            ? 'Directly Observed'
                            : step.stepType === 'rule_based'
                              ? 'Rule-Based Correlation'
                              : 'Hypothesized'}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-400">
                        {formatUtcDate(step.event.normalized_timestamp_utc)} · {step.event.source_filename} #{step.event.record_number}
                      </p>
                      <p className="text-xs text-slate-300">{step.reason}</p>
                    </div>
                    {step.deltaFromPreviousSeconds !== null && (
                      <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        +{Math.round(step.deltaFromPreviousSeconds)}s
                      </span>
                    )}
                  </button>
                  {idx < evidencePath.length - 1 && (
                    <div className="flex justify-center py-1 text-slate-600">
                      <ArrowDown className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'notes' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
              {/* Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveNote();
                }}
                className="panel h-fit space-y-4 p-5 lg:col-span-2"
              >
                <h3 className="text-sm font-semibold text-white">Add Investigation Note</h3>
                <p className="text-[11px] text-slate-400">
                  Persisted directly to the FastAPI backend (<code className="font-mono text-cyan-300">POST /api/cases/{'{id}'}/notes</code>). Original evidence is never modified.
                </p>

                <div>
                  <label className="label-caps mb-1 block">Type</label>
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as InvestigationNoteType)}
                    className="input-field"
                  >
                    <option value="observation">Observation</option>
                    <option value="note">Event Note</option>
                    <option value="bookmark">Bookmark</option>
                    <option value="branch">Saved Branch</option>
                  </select>
                </div>

                <div>
                  <label className="label-caps mb-1 block">Title *</label>
                  <input
                    required
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="e.g., Suspicious login preceding download"
                    className="input-field"
                  />
                </div>

                <div>
                  <label className="label-caps mb-1 block">Details *</label>
                  <textarea
                    required
                    rows={4}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Document your hypothesis, supporting record references, or next investigative steps..."
                    className="input-field resize-y"
                  />
                </div>

                <button type="submit" disabled={savingNote} className="btn-primary w-full text-xs">
                  {savingNote ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Save to Case
                </button>
              </form>

              {/* Saved Notes List */}
              <div className="panel overflow-hidden lg:col-span-3">
                <div className="panel-header">
                  <h3 className="text-sm font-semibold text-white">
                    Saved Notes, Bookmarks & Branches ({notes.length})
                  </h3>
                </div>
                {notes.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No notes saved for this case yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/70">
                    {notes.map((n) => (
                      <div key={n.note_id} className="space-y-1.5 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cyan-200">
                              {n.note_type}
                            </span>
                            <span className="text-sm font-semibold text-white">{n.title}</span>
                          </div>
                          <span className="font-mono text-[10px] text-slate-500">
                            {formatUtcDate(n.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">{n.content}</p>
                        {n.event_id && eventsMap.has(n.event_id) && (
                          <button
                            onClick={() => {
                              branchToEvent(n.event_id!);
                              setTab('graph');
                            }}
                            className="font-mono text-[10px] text-violet-300 hover:text-cyan-300"
                          >
                            Focus event: {extractAction(eventsMap.get(n.event_id!)!)} →
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
