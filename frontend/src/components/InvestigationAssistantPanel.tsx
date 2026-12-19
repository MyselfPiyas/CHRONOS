import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ExternalLink,
  Info,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { AIStatusResponse, AssistantQueryResponse } from '../api/types';

interface InvestigationAssistantPanelProps {
  caseId: string;
  selectedEventId?: string | null;
  onSelectEvent: (eventId: string) => void;
  onClose?: () => void;
}

const EXAMPLE_QUESTIONS = [
  'Why was this sequence flagged?',
  'Which timestamps are ambiguous or missing timezones?',
  'Summarize the strongest cross-source correlations.',
  'Are there any clock-drift hypotheses between log sources?',
];

export function InvestigationAssistantPanel({
  caseId,
  selectedEventId,
  onSelectEvent,
  onClose,
}: InvestigationAssistantPanelProps) {
  const [status, setStatus] = useState<AIStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [question, setQuestion] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssistantQueryResponse | null>(null);

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    api
      .getAiStatus()
      .then((data) => {
        if (active) setStatus(data);
      })
      .catch(() => {
        if (active) {
          setStatus({ enabled: false, provider: 'gemini', available: false, model: null });
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [caseId]);

  const submitQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await api.queryAssistant(caseId, {
        question: trimmed,
        event_ids: selectedEventId ? [selectedEventId] : [],
        max_results: 12,
      });
      setResult(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitQuestion(question);
  };

  const confidenceStyle = (conf: AssistantQueryResponse['confidence']) => {
    if (conf === 'high') return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400';
    if (conf === 'medium') return 'border-amber-500/40 bg-amber-500/10 text-amber-400';
    return 'border-slate-500/40 bg-slate-500/10 text-slate-300';
  };

  return (
    <section
      aria-label="Investigation Assistant"
      className="panel animate-fade-in overflow-hidden"
    >
      {/* Header */}
      <div className="panel-header">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Investigation Assistant
            </h3>
            <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              {statusLoading
                ? 'Checking cloud AI status...'
                : !status?.enabled
                  ? 'Cloud AI Disabled · Deterministic Fallback Ready'
                  : !status.available
                    ? `${status.provider} API Key Missing · Deterministic Fallback Ready`
                    : `${status.provider} Ready · ${status.model}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
              status?.enabled && status.available
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-400'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-400'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status?.enabled && status.available ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {status?.enabled && status.available ? 'Cloud AI' : 'Fallback'}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Investigation Assistant"
              className="btn-ghost p-1.5"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Mandatory warning banner */}
        <div className="flex items-start gap-2.5 rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-3.5 py-2.5 text-xs text-cyan-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
          <p>
            <strong>AI-generated assistance — verify against original evidence.</strong>{' '}
            Deterministic analysis remains the source of truth. Potential anomalies are never confirmed crimes.
          </p>
        </div>

        {/* Status notice when disabled or API key missing */}
        {!statusLoading && !status?.enabled && (
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-700/80 bg-[var(--surface-2)] px-3.5 py-2.5 text-xs" style={{ color: 'var(--muted)' }}>
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <p>
              Cloud AI is currently disabled (<code className="font-mono text-[11px]">CHRONOS_AI_ENABLED=false</code>).
              You can still ask questions to receive an evidence-grounded deterministic fallback summary.
            </p>
          </div>
        )}

        {!statusLoading && status?.enabled && !status.available && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <p>
              Cloud AI is enabled for <strong>{status.provider}</strong>, but <code className="font-mono text-[11px]">CLOUD_AI_API_KEY</code> is not configured in <code className="font-mono text-[11px]">backend/.env</code>. Queries will use the deterministic fallback in the meantime.
            </p>
          </div>
        )}

        {/* Question Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                selectedEventId
                  ? 'Ask about the selected event (or clear selection for whole case)...'
                  : 'Ask a grounded question about this investigation...'
              }
              aria-label="Investigation assistant question"
              className="input-field flex-1"
            />
            <button
              type="submit"
              disabled={submitting || !question.trim()}
              className="btn-primary shrink-0 px-5"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {submitting ? 'Analyzing...' : 'Ask'}
            </button>
          </div>

          {/* Example Questions */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
              <Sparkles className="h-3 w-3" /> Examples:
            </span>
            {EXAMPLE_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={submitting}
                onClick={() => {
                  setQuestion(q);
                  submitQuestion(q);
                }}
                className="rounded-full border border-[var(--line-strong)] bg-[var(--surface-2)] px-3 py-1 text-[11px] transition hover:border-[var(--signal)] disabled:opacity-50"
                style={{ color: 'var(--ink-2)' }}
              >
                {q}
              </button>
            ))}
          </div>
        </form>

        {/* Error */}
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Loading State */}
        {submitting && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-4 py-4 text-xs" style={{ color: 'var(--muted)' }}>
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
            Retrieving case evidence and preparing grounded response...
          </div>
        )}

        {/* Response */}
        {result && !submitting && (
          <div className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${confidenceStyle(result.confidence)}`}>
                  Confidence: {result.confidence}
                </span>
                <span className="rounded-full border border-[var(--line-strong)] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Provider: {result.provider}
                </span>
              </div>
              {!result.ai_generated && (
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
                  Deterministic Fallback
                </span>
              )}
            </div>

            <p className="text-sm leading-relaxed" style={{ color: 'var(--ink)' }}>
              {result.answer}
            </p>

            {/* Evidence References */}
            {result.evidence_references.length > 0 && (
              <div className="space-y-2">
                <p className="label-caps">Evidence References (click to inspect)</p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {result.evidence_references.map((ref) => (
                    <button
                      key={`${ref.event_id}-${ref.record_number}`}
                      type="button"
                      onClick={() => onSelectEvent(ref.event_id)}
                      className="flex flex-col items-start gap-1 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2.5 text-left transition hover:border-cyan-400"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11px] font-semibold text-cyan-400">
                          {ref.source_filename} #{ref.record_number}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                      </div>
                      <p className="line-clamp-2 text-[11px]" style={{ color: 'var(--muted)' }}>
                        {ref.reason}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Limitations */}
            {result.limitations.length > 0 && (
              <div className="space-y-1.5 border-t border-[var(--line)] pt-3">
                <p className="label-caps">Limitations</p>
                <ul className="list-inside list-disc space-y-1 text-xs" style={{ color: 'var(--muted)' }}>
                  {result.limitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
