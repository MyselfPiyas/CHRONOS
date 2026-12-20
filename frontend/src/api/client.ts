import type {
  AIStatusResponse,
  AnalysisResponse,
  AssistantQueryRequest,
  AssistantQueryResponse,
  AuditHistoryResponse,
  AuthResponse,
  AuthUser,
  CaseSummary,
  DemoLoadResponse,
  FileTimezoneConfig,
  ForensicEvent,
  HealthStatus,
  IntegrityResponse,
  InvestigationNote,
  InvestigationNoteCreate,
  TimelineResponse,
  UploadResult,
} from './types';
import { readStoredToken } from '../auth/session';

const configuredApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '');
const deployedApiBase = window.location.hostname === 'chronos-frontend-wmbr.onrender.com'
  ? 'https://chronos-srwe.onrender.com/api'
  : '/api';
const API_BASE = configuredApiBase || deployedApiBase;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    const headers = new Headers(init?.headers);
    const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
    if (!isFormData && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (!headers.has('Authorization')) {
      const token = readStoredToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);
    }
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the CHRONOS FastAPI backend. Ensure uvicorn is running on http://127.0.0.1:8000.',
      0
    );
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      } else if (Array.isArray(data?.detail)) {
        detail = data.detail.map((item: { msg?: string }) => item.msg || JSON.stringify(item)).join('; ');
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(detail, response.status);
  }

  return response.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthStatus>('/health'),

  listCases: () => request<CaseSummary[]>('/cases'),

  getCase: (caseId: string) => request<CaseSummary>(`/cases/${caseId}`),

  createCase: (payload: { name: string; description?: string }) =>
    request<CaseSummary>('/cases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loadDemoCase: (dataset: 'checkpoint4' | 'baseline' = 'checkpoint4') =>
    request<DemoLoadResponse>('/demo/load', {
      method: 'POST',
      body: JSON.stringify({ dataset }),
    }),

  uploadEvidence: (
    caseId: string,
    files: File[],
    timezoneConfigs: Record<string, FileTimezoneConfig>,
    onProgress?: (percent: number) => void
  ): Promise<UploadResult> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      files.forEach((file) => {
        formData.append('files', file);
      });

      const cleanedMap: Record<string, { timezone?: string; date_format?: string }> = {};
      Object.entries(timezoneConfigs).forEach(([filename, cfg]) => {
        if (cfg.timezone || cfg.date_format) {
          cleanedMap[filename] = {
            ...(cfg.timezone ? { timezone: cfg.timezone } : {}),
            ...(cfg.date_format ? { date_format: cfg.date_format } : {}),
          };
        }
      });

      if (Object.keys(cleanedMap).length > 0) {
        formData.append('source_timezones', JSON.stringify(cleanedMap));
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/cases/${encodeURIComponent(caseId)}/upload`);
      const token = readStoredToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          const pct = Math.round((event.loaded / event.total) * 100);
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data as UploadResult);
          } else {
            reject(new ApiError(data?.detail || `Upload failed (${xhr.status})`, xhr.status));
          }
        } catch {
          reject(new ApiError(`Upload failed (${xhr.status})`, xhr.status));
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiError(
            'Upload failed because the backend could not be reached. Ensure FastAPI is running on http://127.0.0.1:8000.',
            0
          )
        );
      };

      xhr.send(formData);
    });
  },

  getEvents: (caseId: string) => request<ForensicEvent[]>(`/cases/${caseId}/events`),

  reconstruct: (caseId: string) =>
    request<AnalysisResponse>(`/cases/${caseId}/reconstruct`, {
      method: 'POST',
    }),

  getAnalysis: (caseId: string) => request<AnalysisResponse>(`/cases/${caseId}/analysis`),

  getTimeline: (caseId: string) => request<TimelineResponse>(`/cases/${caseId}/timeline`),

  verifyIntegrity: (caseId: string) =>
    request<IntegrityResponse>(`/cases/${caseId}/verify-integrity`, {
      method: 'POST',
    }),

  getAuditHistory: (caseId: string) => request<AuditHistoryResponse>(`/cases/${caseId}/audit`),

  listNotes: (caseId: string) => request<InvestigationNote[]>(`/cases/${caseId}/notes`),

  createNote: (caseId: string, payload: InvestigationNoteCreate) =>
    request<InvestigationNote>(`/cases/${caseId}/notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: { name: string; email: string; password: string; remember: boolean }) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string; remember: boolean }) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: (token: string) =>
    request<AuthUser>('/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  logout: (token: string) =>
    request<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),

  getAiStatus: () => request<AIStatusResponse>('/ai/status'),

  queryAssistant: (caseId: string, payload: AssistantQueryRequest) =>
    request<AssistantQueryResponse>(`/cases/${caseId}/assistant/query`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOAuthProviders: () => request<{ google: boolean; github: boolean }>('/auth/oauth/providers'),

  getOAuthStartUrl: (provider: 'google' | 'github', redirectTo = '/dashboard') =>
    `${API_BASE}/auth/oauth/${provider}/start?redirect_to=${encodeURIComponent(redirectTo)}`,
};
