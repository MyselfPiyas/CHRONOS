export interface HealthStatus {
  status: string;
  service: string;
  redis: boolean;
  storage_mode: 'upstash' | 'memory_fallback' | string;
}

export interface CaseSummary {
  case_id: string;
  name: string;
  description?: string | null;
  created_at: string;
  updated_at: string;
  evidence_count: number;
  event_count: number;
}

export interface UploadResult {
  case_id: string;
  accepted_files: number;
  rejected_files: Array<{ filename: string; reason: string }>;
  created_events: number;
  warnings: string[];
}

export type TimestampStatus =
  | 'normalized'
  | 'missing_timezone'
  | 'ambiguous_timezone'
  | 'ambiguous'
  | 'invalid'
  | 'unsupported';

export interface ForensicEvent {
  event_id: string;
  case_id: string;
  evidence_id: string;
  source_filename: string;
  record_number: number;
  original_record: Record<string, unknown>;
  original_timestamp: unknown;
  timestamp_field?: string | null;
  timestamp_status: TimestampStatus;
  normalized_timestamp_utc?: string | null;
  timezone?: string | null;
  detected_format?: string | null;
  timestamp_confidence: string;
  timestamp_uncertainty?: string | null;
  parse_warning?: string | null;
}

export interface TimelineResponse {
  case_id: string;
  events: ForensicEvent[];
  unresolved_events: number;
}

export interface SharedIdentifier {
  field: string;
  value: string;
}

export interface CorrelationRelationship {
  relationship_id: string;
  event_ids: string[];
  source_references: string[];
  shared_identifiers: SharedIdentifier[];
  temporal_distance_seconds: number | null;
  explanation: string;
  confidence: 'high' | 'medium' | 'low' | string;
}

export interface ClockDriftFinding {
  event_ids: string[];
  source_references: string[];
  matching_identifiers: string[];
  estimated_clock_difference_seconds: number;
  estimated_clock_difference_minutes: number;
  explanation: string;
  warning: string;
  confidence: string;
}

export interface SourceReference {
  event_id: string;
  source_filename: string;
  record_number: number;
}

export interface AnomalyFinding {
  finding_id: string;
  rule_name: string;
  severity: 'high' | 'medium' | 'low' | string;
  relevant_event_ids: string[];
  original_source_references: SourceReference[];
  detection_reason: string;
  confidence: string;
  confidence_explanation: string;
  is_confirmed_crime: boolean;
}

export interface AnalysisResponse {
  case_id: string;
  completed_at?: string;
  ordered_events: number;
  unresolved_events: number;
  status: string;
  ordered_event_ids?: string[];
  clock_drift: ClockDriftFinding[];
  correlations: CorrelationRelationship[];
  anomalies: AnomalyFinding[];
  timestamp_validation: Record<string, number>;
}

export interface EvidenceIntegrityItem {
  evidence_id: string;
  filename: string;
  sha256: string;
  record_count: number;
  uploaded_at: string;
  verified: boolean;
  verification_note: string;
}

export interface AuditEntry {
  audit_id: string;
  action: string;
  summary: string;
  timestamp: string;
  details: Record<string, unknown>;
}

export interface IntegrityResponse {
  case_id: string;
  verified: boolean;
  evidence: EvidenceIntegrityItem[];
  audit_history: AuditEntry[];
}

export interface AuditHistoryResponse {
  case_id: string;
  audit_history: AuditEntry[];
}

export interface DemoLoadResponse {
  case: CaseSummary;
  dataset: string;
  accepted_files: number;
  created_events: number;
  warnings: string[];
  reconstruction: AnalysisResponse;
}

export interface FileTimezoneConfig {
  timezone: string;
  date_format?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | '';
}

export type InvestigationNoteType = 'note' | 'bookmark' | 'branch' | 'observation';

export interface InvestigationNote {
  note_id: string;
  case_id: string;
  event_id?: string | null;
  note_type: InvestigationNoteType;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface InvestigationNoteCreate {
  event_id?: string | null;
  note_type: InvestigationNoteType;
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface AuthUser {
  user_id: string;
  name: string;
  email: string;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface AIStatusResponse {
  enabled: boolean;
  provider: string;
  available: boolean;
  model: string | null;
}

export interface AssistantQueryRequest {
  question: string;
  event_ids?: string[];
  source_filenames?: string[];
  max_results?: number;
}

export interface AssistantEvidenceReference {
  event_id: string;
  source_filename: string;
  record_number: number;
  reason: string;
}

export interface AssistantQueryResponse {
  case_id: string;
  question: string;
  answer: string;
  evidence_references: AssistantEvidenceReference[];
  limitations: string[];
  confidence: 'low' | 'medium' | 'high';
  ai_generated: boolean;
  provider: string;
}
