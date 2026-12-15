export type User = {
  id: number
  email: string
  full_name: string
  role: string
  centre_id: number | null
}
export type Measurement = {
  date: string
  weight_kg: number
  height_cm: number | null
  provenance: string
}
export type Child = {
  id: number
  pseudonymous_id: string
  centre_id: number
  centre_name: string
  age_months: number
  sex: string
  measurements: Measurement[]
  provenance: string
}
export type Centre = {
  id: number
  code: string
  name: string
  district: string
  block: string
  map_x: number
  map_y: number
  enrolled_children: number
  child_count: number
  aww_count: number
  asha_count: number
  anm_count: number
  operational_awc: boolean
  dcs: number | null
  dcs_status: string
  components: Record<string, number | null>
  component_count: number
  flags: string[]
  open_actions: number
  provenance: string
}
export type Action = {
  version?: string
  id: number
  child_id: number
  child_code: string
  centre_id: number
  centre_name: string
  title: string
  description: string
  severity: string
  owner_role: string
  due_at: string | null
  status: string
  escalation_level: number
  provenance: string
}
export type Referral = {
  id: number
  child_id: number
  child_code: string
  centre_id: number
  centre_name: string
  facility_name: string
  reason: string
  status: string
  referred_on: string
  acknowledged_at: string | null
  followup_at: string | null
  closed_at: string | null
  outcome_note: string
  provenance: string
}
export type Overview = {
  district: string
  state: string
  centre_count: number
  child_count: number
  open_actions: number
  open_referrals: number
  monthly_measurements?: { period: string; n: number; value: number }[]
  referral_stages?: Record<string, number>
  average_dcs: number | null
  period: string
  dcs_history: { period: string; score: number }[]
  provenance: string
  centres: Centre[]
  actions: Action[]
  referrals: Referral[]
  model: any
}
