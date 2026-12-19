import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import type { IntegrityResponse } from '../api/types';
import { EmptyState, ErrorBanner, LoadingView, NoCaseSelected } from '../components/StateViews';
import { useCases } from '../context/CaseContext';
import { formatUtcDate, truncateHash } from '../utils/eventHelpers';

const AUDIT_LABELS: Record<string, { label: string; color: string }> = {
  case_created: { label: 'Case Created', color: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10' },
  evidence_ingested: { label: 'Evidence Ingested', color: 'text-violet-300 border-violet-500/35 bg-violet-500/10' },
  timeline_reconstructed: { label: 'Reconstructed', color: 'text-amber-300 border-amber-500/35 bg-amber-500/10' },
  integrity_verified: { label: 'Integrity Checked', color: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10' },
};

export function IntegrityPage() {
  const { activeCase, loadDemo } = useCases();
  const [integrity, setIntegrity] = useState<IntegrityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runVerification = useCallback(async (isManual = false) => {
    if (!activeCase) return;
    if (isManual) setVerifying(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await api.verifyIntegrity(activeCase.case_id);
      setIntegrity(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify evidence integrity');
    } finally {
      setLoading(false);
      setVerifying(false);
    }
  }, [activeCase]);

  useEffect(() => {
    runVerification(false);
  }, [runVerification]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard errors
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
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-emerald-400">Chain of Custody</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Evidence Integrity & Audit History
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Cryptographic SHA-256 digests recorded at ingestion for <span className="font-medium text-slate-200">{activeCase.name}</span>.
          </p>
        </div>
        <button
          onClick={() => runVerification(true)}
          disabled={verifying || loading}
          className="btn-primary py-2 text-xs"
        >
          {verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Verify Integrity Now
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => runVerification(true)} />}

      {loading ? (
        <LoadingView message="Checking SHA-256 evidence records..." />
      ) : !integrity ? null : (
        <>
          {/* Summary Banner */}
          <div className="panel flex flex-col items-start justify-between gap-4 border-emerald-500/30 bg-emerald-500/5 p-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3.5">
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/15 p-3 text-emerald-300">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">
                  {integrity.verified ? 'All Evidence Hashes Verified' : 'Integrity Check Requires Attention'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-300">
                  {integrity.evidence.length} evidence artifact(s) tracked with SHA-256 digests recorded at ingestion time.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {integrity.verified ? 'VERIFIED' : 'FLAGGED'}
            </span>
          </div>

          {/* Evidence Hash Table */}
          {integrity.evidence.length === 0 ? (
            <EmptyState
              title="No Evidence Artifacts Recorded"
              description="Upload CSV or JSON files to compute and preserve SHA-256 integrity hashes."
            />
          ) : (
            <div className="panel overflow-hidden">
              <div className="panel-header">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white">SHA-256 Evidence Manifest</h3>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-[#0b1120] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Filename</th>
                      <th className="px-5 py-3 font-semibold">Records</th>
                      <th className="px-5 py-3 font-semibold">SHA-256 Digest</th>
                      <th className="px-5 py-3 font-semibold">Uploaded (UTC)</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {integrity.evidence.map((item) => (
                      <tr key={item.evidence_id} className="hover:bg-slate-800/40">
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <p className="font-mono font-medium text-white">{item.filename}</p>
                          <p className="text-[11px] text-slate-500">{item.verification_note}</p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-slate-300">
                          {item.record_count}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <code
                              className="rounded-md border border-slate-800 bg-[#050810] px-2.5 py-1 font-mono text-[11px] text-cyan-200"
                              title={item.sha256}
                            >
                              {truncateHash(item.sha256, 16, 10)}
                            </code>
                            <button
                              onClick={() => handleCopy(item.evidence_id, item.sha256)}
                              className="btn-ghost p-1 text-slate-400 hover:text-cyan-300"
                              title="Copy full SHA-256 hash"
                            >
                              {copiedId === item.evidence_id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono text-slate-400">
                          {formatUtcDate(item.uploaded_at)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {item.verified ? 'Verified' : 'Flagged'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Audit History */}
          <div className="panel overflow-hidden">
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-violet-400" />
                <h3 className="text-sm font-semibold text-white">
                  Audit History ({integrity.audit_history.length})
                </h3>
              </div>
            </div>
            {integrity.audit_history.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No audit entries recorded yet for this case.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/60">
                {integrity.audit_history.map((entry) => {
                  const style = AUDIT_LABELS[entry.action] || {
                    label: entry.action.replace(/_/g, ' '),
                    color: 'text-slate-300 border-slate-700 bg-slate-800',
                  };
                  return (
                    <div
                      key={entry.audit_id}
                      className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${style.color}`}>
                          {style.label}
                        </span>
                        <span className="text-xs text-slate-200">{entry.summary}</span>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" />
                        {formatUtcDate(entry.timestamp)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
