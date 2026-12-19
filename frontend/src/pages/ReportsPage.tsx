import { useCallback, useEffect, useState } from 'react';
import { Download, FileCode2, FileText, Printer } from 'lucide-react';
import { api } from '../api/client';
import type { AnalysisResponse, ForensicEvent, IntegrityResponse } from '../api/types';
import { ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { SeverityBadge, TimestampStatusBadge } from '../components/StatusBadge';
import { useCases } from '../context/CaseContext';
import { extractAction, extractActor, extractIp, formatRuleName, formatUtcDate, truncateHash } from '../utils/eventHelpers';
import { generateForensicReportPdf } from '../utils/reportPdf';

export function ReportsPage() {
  const { activeCase, loadDemo } = useCases();
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [integrity, setIntegrity] = useState<IntegrityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [sections, setSections] = useState({
    executiveSummary: true,
    integrityHashes: true,
    timestampValidation: true,
    anomalies: true,
    correlations: true,
    clockDrift: true,
    timeline: true,
  });

  const fetchAll = useCallback(async () => {
    if (!activeCase) return;
    setLoading(true);
    setError(null);
    try {
      const [anRes, tlRes, intRes] = await Promise.all([
        api.getAnalysis(activeCase.case_id),
        api.getTimeline(activeCase.case_id),
        api.verifyIntegrity(activeCase.case_id),
      ]);
      setAnalysis(anRes);
      setEvents(tlRes.events);
      setIntegrity(intRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compile report data');
    } finally {
      setLoading(false);
    }
  }, [activeCase]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleDownloadPdf = () => {
    if (!activeCase) return;
    generateForensicReportPdf({
      caseData: activeCase,
      analysis,
      events,
      integrity,
      sections,
    });
  };

  const handleExportJson = () => {
    if (!activeCase) return;
    const bundle = {
      generated_at: new Date().toISOString(),
      case: activeCase,
      integrity,
      analysis,
      timeline: events,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chronos-bundle-${activeCase.case_id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSection = (key: keyof typeof sections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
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
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-cyan-400">Reporting & Export</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Investigation Reports
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Compile and download a court-ready forensic PDF report directly from live backend analysis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => window.print()} disabled={loading} className="btn-ghost border border-slate-800 text-xs">
            <Printer className="h-3.5 w-3.5" />
            Print View
          </button>
          <button onClick={handleExportJson} disabled={loading} className="btn-secondary text-xs">
            <FileCode2 className="h-3.5 w-3.5 text-violet-300" />
            Export JSON
          </button>
          <button onClick={handleDownloadPdf} disabled={loading} className="btn-primary text-xs">
            <Download className="h-3.5 w-3.5" />
            Download PDF Report
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchAll} />}

      {/* Section Toggles */}
      <div className="no-print panel p-4">
        <p className="label-caps mb-2.5">Included Report Sections</p>
        <div className="flex flex-wrap gap-2">
          {[
            ['executiveSummary', 'Executive Summary'],
            ['integrityHashes', 'SHA-256 Integrity'],
            ['timestampValidation', 'Timestamp Validation'],
            ['anomalies', 'Suspicious Sequences'],
            ['correlations', 'Event Correlations'],
            ['clockDrift', 'Clock Drift'],
            ['timeline', 'Reconstructed Timeline'],
          ].map(([key, label]) => {
            const active = sections[key as keyof typeof sections];
            return (
              <button
                key={key}
                onClick={() => toggleSection(key as keyof typeof sections)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-800 bg-[#0b1120] text-slate-500 hover:text-slate-300'
                }`}
              >
                {active ? '✓ ' : ''}{label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <LoadingView message="Compiling forensic report..." />
      ) : (
        <div className="panel print-surface mx-auto max-w-4xl space-y-8 p-6 sm:p-10">
          {/* Report Header */}
          <div className="border-b border-slate-800/80 pb-6">
            <div className="flex items-center gap-2 text-cyan-400">
              <FileText className="h-5 w-5" />
              <span className="font-mono text-xs font-semibold uppercase tracking-widest">
                CHRONOS Digital Forensic Intelligence Report
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-white">{activeCase.name}</h1>
            {activeCase.description && (
              <p className="mt-2 text-sm text-slate-400">{activeCase.description}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px] text-slate-400">
              <span>Case ID: {activeCase.case_id}</span>
              <span>Created: {formatUtcDate(activeCase.created_at)}</span>
              <span>Generated: {formatUtcDate(new Date().toISOString())}</span>
            </div>
          </div>

          {/* Executive Summary */}
          {sections.executiveSummary && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-white">1. Executive Summary</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: 'Evidence Files', value: activeCase.evidence_count },
                  { label: 'Ordered Events', value: analysis?.ordered_events ?? 0 },
                  { label: 'Correlations', value: analysis?.correlations.length ?? 0 },
                  { label: 'Anomalies', value: analysis?.anomalies.length ?? 0 },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg border border-slate-800 bg-[#0b1120] p-3"
                  >
                    <p className="label-caps">{stat.label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-white">{stat.value}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Integrity */}
          {sections.integrityHashes && integrity && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-white">2. Evidence Integrity & SHA-256 Hashes</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-[#0b1120] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">File</th>
                      <th className="px-3 py-2 font-semibold">Records</th>
                      <th className="px-3 py-2 font-semibold">SHA-256</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {integrity.evidence.map((item) => (
                      <tr key={item.evidence_id}>
                        <td className="px-3 py-2 font-mono text-white">{item.filename}</td>
                        <td className="px-3 py-2 font-mono text-slate-300">{item.record_count}</td>
                        <td className="px-3 py-2 font-mono text-cyan-300" title={item.sha256}>
                          {truncateHash(item.sha256, 14, 10)}
                        </td>
                        <td className="px-3 py-2 font-mono text-emerald-300">
                          {item.verified ? 'Verified' : 'Flagged'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Timestamp Validation */}
          {sections.timestampValidation && analysis && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-white">3. Timestamp Validation Summary</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(analysis.timestamp_validation).map(([status, count]) => (
                  <div
                    key={status}
                    className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0b1120] px-3 py-2 text-xs"
                  >
                    <TimestampStatusBadge status={status} />
                    <span className="font-mono font-semibold text-white">{count}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Anomalies */}
          {sections.anomalies && analysis && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-white">4. Suspicious Sequences</h3>
              {analysis.anomalies.length === 0 ? (
                <p className="text-xs text-slate-400">No suspicious sequences detected.</p>
              ) : (
                <div className="space-y-2.5">
                  {analysis.anomalies.map((an, i) => (
                    <div key={`${an.finding_id}-${i}`} className="rounded-lg border border-slate-800 bg-[#0b1120] p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <SeverityBadge severity={an.severity} />
                        <span className="text-sm font-semibold text-white">{formatRuleName(an.rule_name)}</span>
                        <span className="ml-auto font-mono text-[11px] text-slate-400">
                          {an.relevant_event_ids.length} records
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-300">{an.detection_reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Correlations */}
          {sections.correlations && analysis && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-white">
                5. Cross-Source Correlations ({analysis.correlations.length})
              </h3>
              {analysis.correlations.length === 0 ? (
                <p className="text-xs text-slate-400">No cross-source correlations found.</p>
              ) : (
                <p className="text-xs text-slate-400">
                  Showing top {Math.min(10, analysis.correlations.length)} of {analysis.correlations.length} correlated pairs (full table included in PDF/JSON export).
                </p>
              )}
              {analysis.correlations.slice(0, 10).map((rel) => (
                <div key={rel.relationship_id} className="rounded-lg border border-slate-800 bg-[#0b1120] px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-violet-300">{rel.source_references.join(' ↔ ')}</span>
                    <span className="font-mono text-slate-400">
                      {rel.temporal_distance_seconds !== null ? `${Math.round(rel.temporal_distance_seconds)}s` : 'N/A'}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{rel.explanation}</p>
                </div>
              ))}
            </section>
          )}

          {/* Clock Drift */}
          {sections.clockDrift && analysis && (
            <section className="space-y-2">
              <h3 className="text-base font-semibold text-white">
                6. Clock Drift Hypotheses ({analysis.clock_drift.length})
              </h3>
              <p className="text-xs text-slate-400">
                {analysis.clock_drift.length === 0
                  ? 'No clock drift hypotheses detected across sources.'
                  : `${analysis.clock_drift.length} hypothesis pair(s) identified (included in PDF and JSON exports).`}
              </p>
            </section>
          )}

          {/* Timeline preview */}
          {sections.timeline && (
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-white">
                7. Reconstructed Chronological Timeline ({events.length} events)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-[#0b1120] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">UTC Timestamp</th>
                      <th className="px-3 py-2 font-semibold">Source</th>
                      <th className="px-3 py-2 font-semibold">Action</th>
                      <th className="px-3 py-2 font-semibold">Actor</th>
                      <th className="px-3 py-2 font-semibold">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {events.slice(0, 25).map((ev) => (
                      <tr key={ev.event_id}>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-200">
                          {formatUtcDate(ev.normalized_timestamp_utc)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-cyan-300">
                          {ev.source_filename}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-white">
                          {extractAction(ev)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-300">
                          {extractActor(ev) || '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-300">
                          {extractIp(ev) || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {events.length > 25 && (
                <p className="text-[11px] text-slate-500">
                  Preview displays first 25 events. Download the PDF or JSON bundle for full records.
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
