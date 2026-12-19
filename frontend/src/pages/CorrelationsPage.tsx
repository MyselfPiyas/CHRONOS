import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Edge,
  MarkerType,
  MiniMap,
  Node,
  ReactFlow,
  Handle,
  Position,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertCircle, Clock, GitFork, Link2 } from 'lucide-react';
import { api } from '../api/client';
import type { AnalysisResponse, CorrelationRelationship, ForensicEvent } from '../api/types';
import { EmptyState, ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { ConfidenceBadge } from '../components/StatusBadge';
import { useCases } from '../context/CaseContext';
import { extractAction, extractActor, extractIp, formatUtcDate, getSourceColor } from '../utils/eventHelpers';

interface EventNodeData extends Record<string, unknown> {
  label: string;
  source: string;
  timestamp: string;
  actor: string | null;
  ip: string | null;
  borderColor: string;
  textColor: string;
  selected: boolean;
}

function ForensicEventNode({ data }: { data: EventNodeData }) {
  return (
    <div
      className={`min-w-[180px] max-w-[210px] rounded-xl border bg-[#101624] px-3 py-2.5 shadow-lg transition ${
        data.selected ? 'ring-2 ring-cyan-400/70' : ''
      }`}
      style={{ borderColor: data.borderColor }}
    >
      <Handle type="target" position={Position.Left} className="!bg-cyan-400 !border-slate-900" />
      <p className="truncate font-mono text-[10px] font-medium" style={{ color: data.textColor }}>
        {data.source}
      </p>
      <p className="mt-0.5 truncate font-mono text-xs font-semibold text-white">{data.label}</p>
      <p className="mt-1 truncate font-mono text-[10px] text-slate-400">{data.timestamp}</p>
      {(data.actor || data.ip) && (
        <div className="mt-1.5 flex items-center gap-2 border-t border-slate-800/80 pt-1 text-[10px] text-slate-300">
          {data.actor && <span className="truncate font-mono">{data.actor}</span>}
          {data.ip && <span className="truncate font-mono text-cyan-300/80">{data.ip}</span>}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!bg-violet-400 !border-slate-900" />
    </div>
  );
}

const nodeTypes = { forensic: ForensicEventNode };

export function CorrelationsPage() {
  const { activeCase, loadDemo } = useCases();
  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<'graph' | 'drift'>('graph');
  const [fieldFilter, setFieldFilter] = useState('all');
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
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
      setSelectedRelId(anRes.correlations?.[0]?.relationship_id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load correlations');
    } finally {
      setLoading(false);
    }
  }, [activeCase]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const eventsMap = useMemo(() => {
    const map = new Map<string, ForensicEvent>();
    events.forEach((e) => map.set(e.event_id, e));
    return map;
  }, [events]);

  const allSources = useMemo(
    () => Array.from(new Set(events.map((e) => e.source_filename))).sort(),
    [events]
  );

  const availableFields = useMemo(() => {
    const set = new Set<string>();
    analysis?.correlations?.forEach((rel) => {
      rel.shared_identifiers.forEach((s) => set.add(s.field));
    });
    return Array.from(set).sort();
  }, [analysis]);

  const filteredCorrelations = useMemo(() => {
    const list = analysis?.correlations ?? [];
    if (fieldFilter === 'all') return list;
    return list.filter((rel) => rel.shared_identifiers.some((s) => s.field === fieldFilter));
  }, [analysis, fieldFilter]);

  // Build React Flow graph (capped nicely for readability when huge)
  const { nodes, edges } = useMemo(() => {
    const capped = filteredCorrelations.slice(0, 60);
    const involvedIds = new Set<string>();
    capped.forEach((rel) => rel.event_ids.forEach((id) => involvedIds.add(id)));

    const bySource: Record<string, ForensicEvent[]> = {};
    involvedIds.forEach((id) => {
      const ev = eventsMap.get(id);
      if (!ev) return;
      if (!bySource[ev.source_filename]) bySource[ev.source_filename] = [];
      bySource[ev.source_filename].push(ev);
    });

    const nodeList: Node[] = [];
    const sourceNames = Object.keys(bySource).sort();
    sourceNames.forEach((src, colIdx) => {
      const colEvents = bySource[src].sort((a, b) =>
        (a.normalized_timestamp_utc || '').localeCompare(b.normalized_timestamp_utc || '')
      );
      const color = getSourceColor(src, allSources);
      colEvents.forEach((ev, rowIdx) => {
        nodeList.push({
          id: ev.event_id,
          type: 'forensic',
          position: { x: colIdx * 310 + 40, y: rowIdx * 125 + 40 },
          data: {
            label: extractAction(ev),
            source: ev.source_filename,
            timestamp: formatUtcDate(ev.normalized_timestamp_utc),
            actor: extractActor(ev),
            ip: extractIp(ev),
            borderColor: color.hex,
            textColor: color.hex,
            selected: ev.event_id === selectedNodeId,
          },
        });
      });
    });

    const edgeList: Edge[] = capped.map((rel) => {
      const isSelected = rel.relationship_id === selectedRelId;
      const stroke = isSelected
        ? '#22d3ee'
        : rel.confidence === 'high'
          ? 'rgba(167, 139, 250, 0.7)'
          : 'rgba(100, 116, 139, 0.55)';
      return {
        id: rel.relationship_id,
        source: rel.event_ids[0],
        target: rel.event_ids[1],
        animated: isSelected,
        label: rel.shared_identifiers.map((s) => s.field).slice(0, 2).join(', '),
        labelStyle: { fill: isSelected ? '#cffafe' : '#94a3b8', fontSize: 10, fontFamily: 'JetBrains Mono' },
        labelBgStyle: { fill: '#0b1120', fillOpacity: 0.9 },
        style: { stroke, strokeWidth: isSelected ? 2.5 : 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 14, height: 14 },
      };
    });

    return { nodes: nodeList, edges: edgeList };
  }, [filteredCorrelations, eventsMap, allSources, selectedRelId, selectedNodeId]);

  const selectedRel: CorrelationRelationship | null = useMemo(
    () => filteredCorrelations.find((r) => r.relationship_id === selectedRelId) ?? null,
    [filteredCorrelations, selectedRelId]
  );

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
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-violet-400">Link Analysis</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Event Correlation Explorer
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Interactive node graph of deterministic cross-source correlations and clock-drift hypotheses.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-800 bg-[#0b1120] p-1">
          <button
            onClick={() => setTab('graph')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'graph' ? 'bg-slate-800 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Correlation Graph ({analysis?.correlations?.length ?? 0})
          </button>
          <button
            onClick={() => setTab('drift')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'drift' ? 'bg-slate-800 text-amber-300' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Clock Drift ({analysis?.clock_drift?.length ?? 0})
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchData} />}

      {loading ? (
        <LoadingView message="Building correlation graph..." />
      ) : tab === 'graph' ? (
        filteredCorrelations.length === 0 ? (
          <EmptyState
            title="No Cross-Source Correlations Found"
            description="Upload evidence from at least two different source files that share identifiers (IP, username, account_id, device_id, or session_id) within 900 seconds."
          />
        ) : (
          <div className="space-y-4">
            {/* Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="label-caps mr-1">Filter by identifier:</span>
              <button
                onClick={() => setFieldFilter('all')}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  fieldFilter === 'all'
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-800 bg-[#101624] text-slate-400 hover:text-slate-200'
                }`}
              >
                All ({analysis?.correlations.length ?? 0})
              </button>
              {availableFields.map((field) => (
                <button
                  key={field}
                  onClick={() => setFieldFilter(field)}
                  className={`rounded-full border px-3 py-1 font-mono text-xs transition ${
                    fieldFilter === field
                      ? 'border-violet-500/50 bg-violet-500/15 text-violet-200'
                      : 'border-slate-800 bg-[#101624] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {field}
                </button>
              ))}
              {filteredCorrelations.length > 60 && (
                <span className="ml-auto text-[11px] text-amber-300">
                  Showing first 60 of {filteredCorrelations.length} links in graph for readability.
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              {/* Interactive Graph Canvas */}
              <div className="panel h-[560px] overflow-hidden xl:col-span-2">
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  nodeTypes={nodeTypes}
                  fitView
                  onEdgeClick={(_evt, edge) => setSelectedRelId(edge.id)}
                  onNodeClick={(_evt, node) => setSelectedNodeId(node.id)}
                  proOptions={{ hideAttribution: true }}
                >
                  <Background color="#1e293b" gap={22} size={1} />
                  <Controls />
                  <MiniMap
                    nodeColor={(n) => String((n.data as EventNodeData)?.borderColor || '#22d3ee')}
                    maskColor="rgba(7, 11, 20, 0.7)"
                  />
                </ReactFlow>
              </div>

              {/* Relationship Inspector */}
              <div className="panel flex h-[560px] flex-col overflow-hidden">
                <div className="panel-header">
                  <div className="flex items-center gap-2">
                    <Link2 className="h-4 w-4 text-violet-400" />
                    <h3 className="text-sm font-semibold text-white">Why Events Are Linked</h3>
                  </div>
                </div>

                {!selectedRel ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                    <GitFork className="h-8 w-8 text-slate-600" />
                    <p className="mt-3 text-sm text-slate-300">Select an edge on the graph</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Click any connecting line to inspect the shared forensic identifiers and temporal distance.
                    </p>
                  </div>
                ) : (
                  <div className="flex-1 space-y-4 overflow-y-auto p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400">
                        {selectedRel.relationship_id}
                      </span>
                      <ConfidenceBadge confidence={selectedRel.confidence} />
                    </div>

                    <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-3.5 text-xs leading-relaxed text-violet-100">
                      {selectedRel.explanation}
                    </div>

                    <div>
                      <p className="label-caps mb-2">Shared Identifiers</p>
                      <div className="space-y-1.5">
                        {selectedRel.shared_identifiers.map((s) => (
                          <div
                            key={`${s.field}-${s.value}`}
                            className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2 text-xs"
                          >
                            <span className="font-mono text-slate-400">{s.field}</span>
                            <span className="font-mono font-medium text-cyan-300">{s.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-slate-400">
                        <Clock className="h-3.5 w-3.5" />
                        Temporal Distance
                      </span>
                      <span className="font-mono text-white">
                        {selectedRel.temporal_distance_seconds !== null
                          ? `${Math.round(selectedRel.temporal_distance_seconds)} seconds`
                          : 'Unresolved'}
                      </span>
                    </div>

                    {/* Linked Events Side-by-Side stacked */}
                    <div className="space-y-2.5">
                      <p className="label-caps">Linked Source Records</p>
                      {selectedRel.event_ids.map((id) => {
                        const ev = eventsMap.get(id);
                        if (!ev) return null;
                        return (
                          <div key={id} className="rounded-lg border border-slate-800 bg-[#050810] p-3">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono font-semibold text-cyan-300">
                                {ev.source_filename} #{ev.record_number}
                              </span>
                              <span className="font-mono text-slate-500">
                                {formatUtcDate(ev.normalized_timestamp_utc)}
                              </span>
                            </div>
                            <pre className="mt-2 max-h-28 overflow-auto font-mono text-[10px] text-slate-300">
                              {JSON.stringify(ev.original_record, null, 2)}
                            </pre>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      ) : (
        /* Clock Drift Tab */
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p>
              Clock drift findings are deterministic hypotheses based on matching identifiers separated by a bounded offset. Original evidence timestamps are never mutated.
            </p>
          </div>
          {(analysis?.clock_drift?.length ?? 0) === 0 ? (
            <EmptyState
              title="No Clock Drift Hypotheses"
              description="No cross-source matching identifier pairs exhibited a clock offset within the detection window."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {analysis!.clock_drift.slice(0, 40).map((d, idx) => (
                <div key={idx} className="panel space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-300">
                      {d.source_references.join(' ↔ ')}
                    </span>
                    <ConfidenceBadge confidence={d.confidence} />
                  </div>
                  <p className="text-xs text-slate-300">{d.explanation}</p>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-md border border-slate-700 bg-[#0b1120] px-2 py-1 font-mono text-[11px] text-white">
                      Offset: {d.estimated_clock_difference_minutes} min ({Math.round(d.estimated_clock_difference_seconds)}s)
                    </span>
                    {d.matching_identifiers.map((m) => (
                      <span
                        key={m}
                        className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 font-mono text-[11px] text-cyan-200"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] italic text-slate-500">{d.warning}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
