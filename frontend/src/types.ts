export type CentreRow = {
  id: number
  code: string
  name: string
  block: string
  district: string
  state?: string
  score?: number | null
  status?: string
  measured_children?: number
  enrolled_children: number
  worker_code?: string
  worker_name?: string
  dcs?: DcsResult
}

export type Overview = {
  children_count: number
  centres_count: number
  open_tasks: number
  red_alerts: number
  overdue_tasks: number
  average_dcs: number | null
  centres: CentreRow[]
  dataset_version: string
  demo_notice: string
}

export type DcsResult = {
  centre_id: number
  centre_code: string
  centre_name: string
  district?: string
  block?: string
  score: number | null
  status: string
  measurement_count_90d: number
  measured_children_30d: number
  enrolled_children: number
  components: Record<string, number | null>
  component_notes?: Record<string, string>
  weights: Record<string, number>
  possible_real_improvement?: boolean
  trigger: string
  disclaimer?: string
  explanation?: string
  previous_month_score?: number | null
  monthly_trigger?: boolean
  trigger_reason?: string
}

export type ChildRow = {
  id: number
  pseudonym: string
  age_months: number
  sex: string
  centre_id: number
  centre_code: string
  centre_name: string
  district: string
  latest_weight_kg: number | null
  latest_measured_on: string | null
  z_score_wfh: number | null
  open_tasks: number
}

export type GrowthRecord = {
  id: number
  measured_on: string
  weight_kg: number
  height_cm?: number | null
  measurement_position?: string | null
  z_score_wfa?: number | null
  z_score_wfh?: number | null
  who_implausible?: boolean
  validation?: Record<string, unknown> | null
}

export type Forecast = {
  child_id: number
  eligible: boolean
  reason: string
  measurements_available: number
  history_start?: string
  history_end?: string
  latest_weight_kg?: number
  estimated_slope_kg_per_day?: number
  forecasts: Array<{
    horizon_days: number
    target_date: string
    expected_weight_kg: number
    lower_weight_kg: number
    upper_weight_kg: number
    band_label: string
    calibration_windows?: number
    holdout_coverage?: number | null
  }>
  method: string
  calibration_status: string
  calibration?: ForecastCalibration
  limitations?: string[]
}

export type ForecastMetric = {
  horizon_days: number
  calibration_windows: number
  holdout_windows: number
  mae_kg: number | null
  rmse_kg: number | null
  absolute_error_q80_kg: number
  holdout_interval_coverage: number | null
  calibration_source: string
}

export type ForecastCalibration = {
  model_version: string
  status: string
  is_clinically_validated: boolean
  split: string
  metrics: Record<string, ForecastMetric>
  limitations: string[]
}

export type Task = {
  id: number
  case_code: string
  child_id: number
  child_pseudonym: string
  centre_name: string
  centre_code: string
  district: string
  tier: string
  title: string
  reason: string
  owner_role: string
  owner_name: string
  escalation_level: number
  escalated_to: string | null
  due_date: string
  status: string
  closure_note: string | null
  referral_status: string
  facility_name: string | null
  referral_reference: string | null
  referral_acknowledged_at: string | null
  follow_up_due: string | null
  follow_up_note: string | null
}

export type WorkerDashboard = {
  worker: { code: string; name: string; role: string }
  centre: { id: number; code: string; name: string; block: string; district: string; enrolled_children: number }
  dcs: DcsResult
  children: ChildRow[]
  tasks: Task[]
  notice: string
}

export type MapCentre = {
  id: number
  code: string
  name: string
  block: string
  district: string
  x: number
  y: number
  dcs: number | null
  dcs_status: string
  open_tasks: number
  red_tasks: number
  nearest_facility_km: number
  facility_name: string
  enrolled_children: number
}

export type SimulationMap = {
  map_kind: string
  centres: MapCentre[]
  facilities: Array<{ id: string; name: string; x: number; y: number; capacity_per_day: number }>
  roads: number[][]
  notice: string
}

export type ScenarioResult = {
  scenario: {
    additional_supervisors: number
    additional_measurement_devices: number
    field_hours_per_day: number
    facility_slots_per_day: number
    simulation_days: number
  }
  baseline: Record<string, number>
  proposed: Record<string, number>
  context: Record<string, number>
  assumptions: string[]
  notice: string
}

export type ImportPreview = {
  rows?: Array<Record<string, unknown>>
  preview: Array<Record<string, unknown>>
  mapped_headers: Record<string, string>
  missing_columns: string[]
  errors: Array<{ line: number; message: string }>
  valid_rows: number
  total_rows: number
  notice: string
}
