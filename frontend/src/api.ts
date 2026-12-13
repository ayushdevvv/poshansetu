import type {
  ChildRow, CentreRow, DcsResult, Forecast, ForecastCalibration, ImportPreview,
  Overview, ScenarioResult, SimulationMap, Task, WorkerDashboard,
} from './types'

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {})
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.detail || `Request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

function fileForm(file: File) {
  const form = new FormData()
  form.append('file', file)
  return form
}

export const api = {
  health: () => request<{ status: string; service: string; version: string; mode: string }>('/health'),
  metadata: () => request<Record<string, unknown>>('/metadata'),
  overview: () => request<Overview>('/overview'),
  children: (search = '', centreId?: number, limit = 500) => {
    const params = new URLSearchParams({ limit: String(limit) })
    if (search) params.set('search', search)
    if (centreId) params.set('centre_id', String(centreId))
    return request<ChildRow[]>(`/children?${params.toString()}`)
  },
  childDetail: (id: number) => request<ChildRow & { growth_records: import('./types').GrowthRecord[]; forecast: Forecast; disclaimer: string }>(`/children/${id}`),
  centres: () => request<CentreRow[]>('/centres'),
  centreTrust: (id: number) => request<DcsResult>(`/centres/${id}/trust`),
  centreHistory: (id: number) => request<Array<{ month: string; score: number | null; status: string; components: Record<string, number | null>; record_count: number }>>(`/centres/${id}/dcs-history`),
  snapshotDcs: () => request<{ created_or_updated: number; triggered_centres: string[]; results: DcsResult[] }>('/dcs/snapshot', { method: 'POST' }),
  forecast: (id: number) => request<Forecast>(`/children/${id}/forecast`),
  forecastCalibration: () => request<ForecastCalibration>('/forecast/calibration'),
  tasks: (centreId?: number) => request<Task[]>(`/tasks${centreId ? `?centre_id=${centreId}` : ''}`),
  updateTask: (id: number, status: string, closure_note?: string) => request<Task>(`/tasks/${id}`, {
    method: 'PATCH', body: JSON.stringify({ status, closure_note }),
  }),
  updateReferral: (id: number, payload: {
    status: string; facility_name?: string; referral_reference?: string;
    follow_up_due?: string; follow_up_note?: string;
  }) => request<Task>(`/tasks/${id}/referral`, { method: 'PATCH', body: JSON.stringify(payload) }),
  runScan: () => request<{ generated_count: number; skipped_count: number; generated: Array<{ centre?: string; child?: string; tier: string; title: string }>; notice: string }>('/early-warning/scan', { method: 'POST' }),
  workerDashboard: (centreId?: number) => request<WorkerDashboard>(`/worker/dashboard${centreId ? `?centre_id=${centreId}` : ''}`),
  addMeasurement: (childId: number, payload: {
    measured_on: string; weight_kg: number; height_cm?: number;
    measurement_position?: string; device_resolution_kg?: number;
  }) => request<{ id: number; message: string; validation: Record<string, unknown>; velocity_review: boolean; note: string }>(`/children/${childId}/measurements`, {
    method: 'POST', body: JSON.stringify(payload),
  }),
  template: () => `${API_BASE}/imports/template.csv`,
  importPreview: (file: File) => request<ImportPreview>('/imports/preview', { method: 'POST', body: fileForm(file) }),
  importCommit: (file: File) => request<{ created_measurements: number; skipped_rows: number; children_touched: number; errors: Array<{ line: number; message: string }>; total_rows: number; notice: string }>('/imports/commit', { method: 'POST', body: fileForm(file) }),
  simulationMap: () => request<SimulationMap>('/simulation/map'),
  runSimulation: (payload: {
    additional_supervisors: number; additional_devices: number;
    field_hours_per_day: number; facility_slots_per_day: number; simulation_days: number;
  }) => request<ScenarioResult>('/simulation/run', { method: 'POST', body: JSON.stringify(payload) }),
  resetDemo: () => request<{ message: string; dataset_version: string }>('/demo/reset', { method: 'POST' }),
}
