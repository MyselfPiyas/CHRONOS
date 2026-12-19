import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Database, FolderPlus, Loader2, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { ErrorBanner } from '../components/StateViews';
import { useCases } from '../context/CaseContext';

export function CreateInvestigationPage() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState<'checkpoint4' | 'baseline' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { refreshCases, setActiveCaseId, loadDemo } = useCases();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter an investigation name.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createCase({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      await refreshCases();
      setActiveCaseId(created.case_id);
      navigate('/upload');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create investigation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async (dataset: 'checkpoint4' | 'baseline') => {
    setDemoLoading(dataset);
    setError(null);
    try {
      await loadDemo(dataset);
      navigate('/timeline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load synthetic dataset');
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 animate-fade-in">
      <div>
        <p className="label-caps text-cyan-400">Case Management</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
          Create New Investigation
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Initialize a new forensic case container in the backend store, then upload CSV/JSON evidence logs for normalization and correlation.
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      <form onSubmit={handleSubmit} className="panel space-y-5 p-6">
        <div>
          <label htmlFor="case-name" className="label-caps mb-1.5 block">
            Investigation Title *
          </label>
          <input
            id="case-name"
            type="text"
            required
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Incident IR-2026-014 — Unauthorized Data Access"
            className="input-field"
          />
        </div>

        <div>
          <label htmlFor="case-desc" className="label-caps mb-1.5 block">
            Scope & Description
          </label>
          <textarea
            id="case-desc"
            rows={4}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe affected hosts, suspect accounts, incident window, or evidence sources..."
            className="input-field resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800/80 pt-4">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="btn-ghost"
          >
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-primary">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
            {submitting ? 'Creating Case...' : 'Create & Proceed to Upload'}
            {!submitting && <ArrowRight className="h-4 w-4" />}
          </button>
        </div>
      </form>

      {/* Synthetic Demo Mode */}
      <div className="panel p-6">
        <div className="flex items-start gap-3">
          <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5 text-violet-300">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">Demo Mode — Real Synthetic Datasets</h3>
            <p className="mt-1 text-xs text-slate-400">
              Calls <code className="font-mono text-cyan-300">POST /api/demo/load</code> to ingest actual CSV and JSON datasets from{' '}
              <code className="font-mono text-slate-300">backend/synthetic_data/</code> through the full normalization, correlation, drift, and anomaly engines.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0b1120] p-4">
            <div>
              <p className="text-sm font-semibold text-slate-100">Checkpoint 4 Multi-Source</p>
              <p className="mt-1 text-xs text-slate-400">
                Ingests <span className="font-mono text-slate-300">login_events.csv</span>,{' '}
                <span className="font-mono text-slate-300">email_events.json</span>, and{' '}
                <span className="font-mono text-slate-300">server_events.json</span> (30 events, mixed ISO/slash/epoch formats, correlations & suspicious sequences).
              </p>
            </div>
            <button
              onClick={() => handleDemo('checkpoint4')}
              disabled={demoLoading !== null}
              className="btn-primary mt-4 w-full text-xs"
            >
              {demoLoading === 'checkpoint4' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Load Checkpoint 4
            </button>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0b1120] p-4">
            <div>
              <p className="text-sm font-semibold text-slate-100">Baseline Access & Auth</p>
              <p className="mt-1 text-xs text-slate-400">
                Ingests <span className="font-mono text-slate-300">access_logs.csv</span> (Asia/Kolkata, DD/MM/YYYY) and{' '}
                <span className="font-mono text-slate-300">auth_events.json</span> (UTC), including an invalid timestamp edge case.
              </p>
            </div>
            <button
              onClick={() => handleDemo('baseline')}
              disabled={demoLoading !== null}
              className="btn-secondary mt-4 w-full text-xs"
            >
              {demoLoading === 'baseline' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              )}
              Load Baseline Logs
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
