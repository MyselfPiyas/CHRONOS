import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Info, ShieldAlert } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api/client';
import type { AnalysisResponse, ForensicEvent } from '../api/types';
import { EmptyState, ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { ConfidenceBadge, SeverityBadge, TimestampStatusBadge } from '../components/StatusBadge';
import { useCases } from '../context/CaseContext';
import { extractAction, extractActor, extractIp, formatRuleName, formatUtcDate } from '../utils/eventHelpers';

export function AnomaliesPage() {
  const { activeCase, loadDemo } = useCases();
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    if (!activeCase) return;
    setLoading(true);
    setError(null);
    try {
      const [anRes, evRes] = await Promise.all([
        api.getAnalysis(activeCase.case_id),
        api.getEvents(activeCase.case_id),
      ]);
      setAnalysis(anRes);
      setEvents(evRes);
      if (anRes.anomalies?.length) {
        setExpandedIds(new Set([anRes.anomalies[0].finding_id]));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load anomalies');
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

  const anomalies = analysis?.anomalies ?? [];
  const filtered = useMemo(() => {
    if (severityFilter === 'all') return anomalies;
    return anomalies.filter((a) => a.severity.toLowerCase() === severityFilter);
  }, [anomalies, severityFilter]);

  const counts = useMemo(() => {
    const map = { high: 0, medium: 0, low: 0 };
    anomalies.forEach((a) => {
      const s = a.severity.toLowerCase();
      if (s === 'high') map.high += 1;
      else if (s === 'medium') map.medium += 1;
      else map.low += 1;
    });
    return map;
  }, [anomalies]);

  const chartData = [
    { name: 'High', value: counts.high, fill: '#f43f5e' },
    { name: 'Medium', value: counts.medium, fill: '#f59e0b' },
    { name: 'Low', value: counts.low, fill: '#22d3ee' },
  ];

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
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
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-rose-400">Sequence Detection</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Anomaly Detection Centre
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Rule-based suspicious sequences identified in <span className="font-medium text-slate-200">{activeCase.name}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'high', 'medium', 'low'] as const).map((level) => (
            <button
              key={level}
              onClick={() => setSeverityFilter(level)}
              className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                severityFilter === level
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-[#101624] text-slate-400 hover:text-slate-200'
              }`}
            >
              {level} ({level === 'all' ? anomalies.length : counts[level]})
            </button>
          ))}
        </div>
      </div>

      {/* Forensic disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-700/80 bg-[#0b1120] p-3.5 text-xs text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <p>
          All anomaly findings are deterministic pattern matches (<code className="font-mono text-slate-400">is_confirmed_crime: false</code>). They highlight sequences requiring investigator review, not proof of malicious intent.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchData} />}

      {loading ? (
        <LoadingView message="Evaluating suspicious sequence rules..." />
      ) : anomalies.length === 0 ? (
        <EmptyState
          title="No Suspicious Sequences Detected"
          description="No uploaded events matched the deterministic anomaly rules (multiple failed logins then success, access followed by download, high-volume same IP, or failed-success-download chains)."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          {/* Summary Sidebar */}
          <div className="panel h-fit space-y-4 p-5 lg:col-span-1">
            <div>
              <h3 className="text-sm font-semibold text-white">Severity Distribution</h3>
              <p className="text-xs text-slate-400">{anomalies.length} total findings</p>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {chartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Findings List */}
          <div className="space-y-4 lg:col-span-3">
            {filtered.map((finding, idx) => {
              const key = `${finding.finding_id}-${idx}`;
              const expanded = expandedIds.has(finding.finding_id);
              return (
                <div key={key} className="panel overflow-hidden transition hover:border-slate-700">
                  <button
                    onClick={() => toggleExpand(finding.finding_id)}
                    className="flex w-full items-start justify-between gap-4 p-5 text-left"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={finding.severity} />
                        <ConfidenceBadge confidence={finding.confidence} />
                        <span className="rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                          {finding.relevant_event_ids.length} supporting records
                        </span>
                      </div>
                      <h3 className="flex items-center gap-2 text-base font-semibold text-white">
                        {finding.severity.toLowerCase() === 'high' ? (
                          <ShieldAlert className="h-4 w-4 text-rose-400" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-400" />
                        )}
                        {formatRuleName(finding.rule_name)}
                      </h3>
                      <p className="text-sm text-slate-300">{finding.detection_reason}</p>
                    </div>
                    <div className="shrink-0 text-slate-400">
                      {expanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                    </div>
                  </button>

                  {expanded && (
                    <div className="space-y-4 border-t border-slate-800/80 bg-[#0b1120]/70 p-5">
                      <div className="rounded-lg border border-slate-800 bg-[#070b14] p-3.5 text-xs text-slate-300">
                        <span className="label-caps mr-2 text-violet-300">Rule Rationale:</span>
                        {finding.confidence_explanation}
                      </div>

                      <div>
                        <p className="label-caps mb-2">Supporting Evidence Records</p>
                        <div className="overflow-x-auto rounded-lg border border-slate-800/80">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-800 bg-[#070b14] text-[10px] uppercase tracking-wider text-slate-400">
                              <tr>
                                <th className="px-3 py-2 font-semibold">Timestamp (UTC)</th>
                                <th className="px-3 py-2 font-semibold">Source</th>
                                <th className="px-3 py-2 font-semibold">Action</th>
                                <th className="px-3 py-2 font-semibold">Actor</th>
                                <th className="px-3 py-2 font-semibold">IP</th>
                                <th className="px-3 py-2 font-semibold">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 bg-[#0b1120]">
                              {finding.relevant_event_ids.map((evId) => {
                                const ev = eventsMap.get(evId);
                                if (!ev) {
                                  return (
                                    <tr key={evId}>
                                      <td colSpan={6} className="px-3 py-2 font-mono text-slate-500">
                                        Event {evId}
                                      </td>
                                    </tr>
                                  );
                                }
                                return (
                                  <tr key={evId} className="hover:bg-slate-800/40">
                                    <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-200">
                                      {formatUtcDate(ev.normalized_timestamp_utc)}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 font-mono text-cyan-300">
                                      {ev.source_filename} #{ev.record_number}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 font-mono font-medium text-white">
                                      {extractAction(ev)}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-300">
                                      {extractActor(ev) || '—'}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-300">
                                      {extractIp(ev) || '—'}
                                    </td>
                                    <td className="whitespace-nowrap px-3 py-2">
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
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
