export interface Landmark {
  id: number;
  name: string;
  symbol: string;
  category: string;
  description?: string;
  x: number;
  y: number;
  rx?: number;
  ry?: number;
  confidence: number;
}

export interface AnalysisImageMeta {
  filename: string;
  width: number;
  height: number;
  size_bytes: number;
  url: string;
}

export interface ModelInfo {
  name: string;
  version: string;
  status: string;
  architecture: string;
  dataset: string;
  landmark_count: number;
  input_size?: number;
  confidence_threshold?: number;
  device?: string;
  orientation_normalization?: string;
}

export interface MeasurementsInfo {
  status: string;
  validated: boolean;
  coordinate_basis?: string;
  available?: string[];
  metrics: {
    SNA: number | null;
    SNB: number | null;
    ANB: number | null;
    FMA: number | null;
  };
}

export interface ValidationInfo {
  status: string;
  warning_count: number;
  warnings: Array<{ code: string; severity: 'review' | 'error'; landmark_ids: number[]; message: string }>;
  low_confidence_ids: number[];
  confidence_bands: { high: number; moderate: number; low: number; mean: number };
}

export interface AnalysisResult {
  image: AnalysisImageMeta;
  landmarks: Landmark[];
  model: ModelInfo;
  measurements: MeasurementsInfo;
  validation: ValidationInfo;
  processing_steps: string[];
}

export interface SavedAnalysis extends Omit<AnalysisResult, 'processing_steps'> {
  id: string;
  patient_id: string | null;
  created_at: string;
  updated_at: string;
  processing_steps?: string[];
  original_landmarks?: Landmark[];
}

export interface PatientRecord {
  id: string; name: string; age: number | null; gender: string | null;
  created_at: string; analysis_count: number; last_analysis: string | null;
}

export interface CorrectionRecord {
  id: string; analysis_id: string; patient_id: string | null; landmark_id: number;
  before: { x: number; y: number }; after: { x: number; y: number };
  status: 'pending' | 'approved' | 'rejected'; created_at: string; reviewed_at?: string | null;
  image: AnalysisImageMeta; model: ModelInfo;
}

export interface AuthUser { id: string; email: string; name: string; created_at: string; }
export interface AuthConfig { google_client_id: string | null; registration_enabled: boolean; }

export function fetchAuthConfig(): Promise<AuthConfig> {
  return requestJson('/api/auth/config');
}

export async function fetchAuthSession(): Promise<AuthUser | null> {
  const data = await requestJson<{ user: AuthUser | null }>('/api/auth/session');
  return data.user;
}

export async function signInWithPassword(email: string, password: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  return data.user;
}

export async function createAccount(name: string, email: string, password: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password }) });
  return data.user;
}

export async function signInWithGoogle(credential: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
  return data.user;
}

export async function signOut(): Promise<void> {
  await requestJson('/api/auth/logout', { method: 'POST' });
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || `Request failed (${response.status})`);
  return body as T;
}

export async function analyzeImage(file: File): Promise<AnalysisResult> {
  const formData = new FormData();
  formData.append('image', file);
  const response = await fetch('/api/analyze', {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({ detail: 'Landmark detection failed.' }));
    throw new Error(errData.detail || 'Analysis service failed');
  }

  return response.json();
}

export async function fetchPatients(): Promise<PatientRecord[]> {
  const data = await requestJson<{ patients: PatientRecord[] }>('/api/patients');
  return data.patients;
}

export async function createPatient(patient: Pick<PatientRecord, 'name' | 'age' | 'gender'>): Promise<PatientRecord> {
  const data = await requestJson<{ patient: PatientRecord }>('/api/patients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patient) });
  return data.patient;
}

export async function updatePatient(id: string, patient: Pick<PatientRecord, 'name' | 'age' | 'gender'>): Promise<PatientRecord> {
  const data = await requestJson<{ patient: PatientRecord }>(`/api/patients/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patient) });
  return data.patient;
}

export async function fetchAnalyses(): Promise<SavedAnalysis[]> {
  const data = await requestJson<{ analyses: SavedAnalysis[] }>('/api/analyses');
  return data.analyses;
}

export async function fetchAnalysis(id: string): Promise<SavedAnalysis> {
  const data = await requestJson<{ analysis: SavedAnalysis }>(`/api/analyses/${encodeURIComponent(id)}`);
  return data.analysis;
}

export async function updateAnalysis(id: string, result: AnalysisResult, patientId: string | null): Promise<SavedAnalysis> {
  const data = await requestJson<{ analysis: SavedAnalysis }>(`/api/analyses/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ landmarks: result.landmarks, patient_id: patientId }) });
  return data.analysis;
}

export async function saveAnalysis(result: AnalysisResult, originalLandmarks: Landmark[], patientId: string | null): Promise<SavedAnalysis> {
  const data = await requestJson<{ analysis: SavedAnalysis }>('/api/analyses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...result, original_landmarks: originalLandmarks, patient_id: patientId }) });
  return data.analysis;
}

export async function validateReview(landmarks: Landmark[], width: number, height: number): Promise<Pick<AnalysisResult, 'validation' | 'measurements'>> {
  return requestJson('/api/review/validate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ landmarks, width, height }) });
}

export async function fetchCorrections(status?: string): Promise<{ corrections: CorrectionRecord[]; counts: Record<string, number> }> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return requestJson(`/api/corrections${query}`);
}

export async function reviewCorrection(id: string, decision: 'approved' | 'rejected'): Promise<void> {
  await requestJson(`/api/corrections/${encodeURIComponent(id)}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) });
}

export async function askAnalysisAssistant(id: string, question: string) {
  return requestJson<{ response: { summary: string; findings: Array<{ title: string; detail: string; evidence: string[] }>; disclaimer: string } }>(`/api/analyses/${encodeURIComponent(id)}/assistant`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) });
}
