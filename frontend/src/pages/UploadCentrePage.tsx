import React, { useCallback, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileJson,
  Loader2,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type { FileTimezoneConfig, UploadResult } from '../api/types';
import { ErrorBanner, NoCaseSelected } from '../components/StateViews';
import { useCases } from '../context/CaseContext';

const TIMEZONE_OPTIONS = [
  { value: '', label: 'Unspecified (Keep raw if unzoned)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST +05:30)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST +09:00)' },
];

export function UploadCentrePage() {
  const { activeCase, refreshCases, loadDemo } = useCases();
  const [files, setFiles] = useState<File[]>([]);
  const [tzConfigs, setTzConfigs] = useState<Record<string, FileTimezoneConfig>>({});
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [reconstructing, setReconstructing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const addFiles = useCallback((incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    setResult(null);
    setError(null);
    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const unique = arr.filter((f) => !existingNames.has(f.name));
      return [...prev, ...unique];
    });
    setTzConfigs((prev) => {
      const next = { ...prev };
      arr.forEach((f) => {
        if (!next[f.name]) {
          next[f.name] = { timezone: 'UTC', date_format: '' };
        }
      });
      return next;
    });
  }, []);

  const removeFile = (name: string) => {
    setFiles((prev) => prev.filter((f) => f.name !== name));
  };

  const updateConfig = (name: string, patch: Partial<FileTimezoneConfig>) => {
    setTzConfigs((prev) => ({
      ...prev,
      [name]: { ...(prev[name] || { timezone: '' }), ...patch },
    }));
  };

  const handleUpload = async () => {
    if (!activeCase || files.length === 0) return;
    setUploading(true);
    setProgress(0);
    setError(null);
    setResult(null);
    try {
      const res = await api.uploadEvidence(activeCase.case_id, files, tzConfigs, (pct) => {
        setProgress(pct);
      });
      setResult(res);
      setProgress(100);
      await refreshCases();
      if (res.accepted_files > 0) {
        setFiles([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleReconstruct = async () => {
    if (!activeCase) return;
    setReconstructing(true);
    setError(null);
    try {
      await api.reconstruct(activeCase.case_id);
      navigate('/timeline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reconstruct timeline');
    } finally {
      setReconstructing(false);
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
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-in">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="label-caps text-cyan-400">Ingestion Pipeline</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Evidence Upload Centre
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Active Case: <span className="font-medium text-slate-200">{activeCase.name}</span> · Supports{' '}
            <span className="font-mono text-cyan-300">.csv</span> and{' '}
            <span className="font-mono text-violet-300">.json</span> evidence artifacts.
          </p>
        </div>
        <button
          onClick={handleReconstruct}
          disabled={reconstructing || activeCase.event_count === 0}
          className="btn-secondary text-xs"
        >
          {reconstructing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5 text-cyan-400" />}
          Run Timeline Reconstruction
        </button>
      </div>

      {error && <ErrorBanner message={error} />}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            addFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => inputRef.current?.click()}
        className={`panel flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-14 text-center transition ${
          dragging
            ? 'border-cyan-400 bg-cyan-500/10 shadow-glowCyan'
            : 'border-slate-700/80 hover:border-cyan-500/60 hover:bg-slate-800/30'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.json"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="rounded-full border border-cyan-500/30 bg-cyan-500/10 p-4 text-cyan-300">
          <UploadCloud className="h-8 w-8" />
        </div>
        <p className="mt-4 text-base font-semibold text-white">
          Drag & drop CSV or JSON evidence files
        </p>
        <p className="mt-1 text-xs text-slate-400">
          or click to browse your workstation · SHA-256 hashes are recorded automatically at ingestion.
        </p>
      </div>

      {/* Staged Files List */}
      {files.length > 0 && (
        <div className="panel overflow-hidden">
          <div className="panel-header">
            <h3 className="text-sm font-semibold text-white">
              Staged Files ({files.length})
            </h3>
            <button onClick={() => setFiles([])} className="btn-ghost text-xs text-slate-400">
              Clear All
            </button>
          </div>
          <div className="divide-y divide-slate-800/70">
            {files.map((file) => {
              const isJson = file.name.toLowerCase().endsWith('.json');
              const cfg = tzConfigs[file.name] || { timezone: 'UTC', date_format: '' };
              return (
                <div
                  key={file.name}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {isJson ? (
                      <FileJson className="h-5 w-5 shrink-0 text-violet-400" />
                    ) : (
                      <FileSpreadsheet className="h-5 w-5 shrink-0 text-cyan-400" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium text-slate-100">
                        {file.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {(file.size / 1024).toFixed(2)} KB
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={cfg.timezone}
                      onChange={(e) => updateConfig(file.name, { timezone: e.target.value })}
                      className="rounded-md border border-slate-700 bg-[#0b1120] px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                      aria-label={`Source timezone for ${file.name}`}
                    >
                      {TIMEZONE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={cfg.date_format || ''}
                      onChange={(e) =>
                        updateConfig(file.name, {
                          date_format: e.target.value as '' | 'DD/MM/YYYY' | 'MM/DD/YYYY',
                        })
                      }
                      className="rounded-md border border-slate-700 bg-[#0b1120] px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                      aria-label={`Date format for ${file.name}`}
                    >
                      <option value="">Slash Date: Auto</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                    </select>

                    <button
                      onClick={() => removeFile(file.name)}
                      className="btn-ghost p-1.5 text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                      aria-label={`Remove ${file.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Progress & Submit */}
          <div className="border-t border-slate-800/80 bg-[#0b1120] p-4">
            {uploading && (
              <div className="mb-4">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-cyan-300">Uploading & normalizing evidence...</span>
                  <span className="font-mono text-slate-300">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-violet-500 transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <button onClick={handleUpload} disabled={uploading} className="btn-primary">
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UploadCloud className="h-4 w-4" />
                )}
                {uploading ? 'Processing...' : `Upload & Process ${files.length} File${files.length > 1 ? 's' : ''}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload Result */}
      {result && (
        <div className="panel space-y-4 p-5 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Ingestion Completed</h3>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={handleReconstruct} disabled={reconstructing} className="btn-primary py-1.5 text-xs">
                {reconstructing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Reconstruct Timeline
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <Link to="/integrity" className="btn-secondary py-1.5 text-xs">
                Verify Hashes
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
              <p className="label-caps text-emerald-300">Accepted Files</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">{result.accepted_files}</p>
            </div>
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3">
              <p className="label-caps text-cyan-300">Events Created</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">{result.created_events}</p>
            </div>
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3">
              <p className="label-caps text-rose-300">Rejected Files</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">{result.rejected_files.length}</p>
            </div>
          </div>

          {result.rejected_files.length > 0 && (
            <div className="space-y-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5">
              <p className="text-xs font-semibold text-rose-200">Rejected Files</p>
              {result.rejected_files.map((rej) => (
                <div key={`${rej.filename}-${rej.reason}`} className="flex items-start gap-2 text-xs text-rose-300">
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <strong className="font-mono">{rej.filename}</strong>: {rej.reason}
                  </span>
                </div>
              ))}
            </div>
          )}

          {result.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                Parsing Warnings ({result.warnings.length})
              </div>
              <ul className="max-h-36 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-amber-200/90">
                {result.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
