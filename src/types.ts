export type CategoryMode = 'online' | 'arena';
export type RubricType = 'creative_robot' | 'aiot' | 'sumo' | 'soccer' | 'line_follower';

export interface Category {
  id: string;
  name: string;
  short_name: string;
  mode: CategoryMode;
  rubric_type: RubricType;
  finalist_quota: number;
  tech_reminder: string;
  pic_name: string;
  pic_phone: string;
  sort_order: number;
}

export interface PortalAccount {
  id: string;
  username: string;
  access_pin: string;
  full_name: string;
  role: 'admin' | 'judge';
  affiliation: string;
  phone: string;
  active: boolean;
}

export interface TeamAllocation {
  team_id: string;
  judge_id: string;
  category_id: string;
  group_name: string;
  assigned_day: number;
}

export interface Judge {
  id: string;
  account_id: string | null;
  category_id: string;
  judge_code: string;
  name: string;
  round: 'online' | 'final' | 'arena';
  confirmation_status: string;
  sort_order: number;
}

export interface Team {
  id: string;
  category_id: string;
  team_code: string;
  team_name: string;
  institution: string;
  leader_name: string;
  leader_email: string;
  leader_phone_last4: string;
  member_1: string;
  member_2: string;
  registration_source: string;
  group_name: string;
  project_title: string;
  subtheme: string;
  doc_url: string;
  video_url: string;
  supporting_doc_url?: string;
  submitted_at: string | null;
  final_offline_score: number | null;
  is_disqualified: boolean;
  disqualified_reason: string;
  committee_notes: string;
  is_present: boolean;
  checked_in_at: string | null;
  sort_order: number;
}

export interface OnlineScore {
  id?: string;
  team_id: string;
  judge_id: string;
  category_id: string;
  status: 'draft' | 'submitted';
  criteria_scores: Record<string, number>;
  total_score: number;
  similarity_check: string;
  compliance_status: string;
  feedback: string;
  submitted_at?: string | null;
  updated_at?: string;
}

export interface AuditLog {
  id?: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string;
  details: string;
  created_at?: string;
}

export interface ArenaResult {
  team_id: string;
  category_id: string;
  inspection_status: string;
  pool_group: string;
  wins: number;
  draws: number;
  losses: number;
  goals_for: number;
  goals_against: number;
  run1_checkpoint: string;
  run1_time: number | null;
  run2_checkpoint: string;
  run2_time: number | null;
  stage_status: string;
  notes: string;
  updated_at?: string;
}

/** Gelombang check-in: tim tertentu hanya boleh scan pada jam gelombangnya (tanggal mengikuti slot kategori). */
export interface CheckInWave {
  /** Nama tampilan, mis. "Gelombang 2 (Grup E, F)" atau "Blok 3" */
  label: string;
  /** Jam mulai scan (HH:mm, WIB) */
  start: string;
  /** Jam selesai scan (HH:mm, WIB) */
  end: string;
  /** id tim yang termasuk gelombang ini */
  team_ids: string[];
}

export interface CategoryCheckInSlot {
  /** Tanggal registrasi ulang (YYYY-MM-DD, WIB) */
  date: string;
  /** Jam mulai scan (HH:mm, WIB) */
  start: string;
  /** Jam selesai scan (HH:mm, WIB) */
  end: string;
  /** Lokasi meja registrasi */
  location: string;
  /** Aktifkan pembatasan jam khusus kategori ini */
  enabled: boolean;
  /**
   * Jadwal per gelombang (opsional). Bila ada, tim yang tercantum memakai jam gelombangnya;
   * tim lain memakai start/end kategori (rentang keseluruhan).
   */
  waves?: CheckInWave[];
}

export interface CheckInScheduleConfig {
  /** Saklar global panitia: aktifkan/nonaktifkan pembatasan rentang jam scan */
  enforce_schedule: boolean;
  /** Peta category_id -> jadwal registrasi ulang */
  categories: Record<string, CategoryCheckInSlot>;
}

export interface PortalSettings {
  results_published: boolean;
  submission_open: boolean;
  round_locked: boolean;
  /** Metode resmi penentuan Final Score & peringkat babak penyisihan online. */
  score_method: 'raw' | 'zscore';
  /** Jadwal rentang jam scan kehadiran per kategori (dari Jadwal.xlsx, bisa diubah panitia). */
  checkin_schedules: CheckInScheduleConfig;
}

export interface RubricCriterion {
  key: string;
  code: string;
  label: string;
  weight: number;
  weightLabel: string;
  section: string;
  description: string;
}

export type AuthSession =
  | { role: 'admin'; account: PortalAccount }
  | { role: 'judge'; account: PortalAccount }
  | { role: 'participant'; teamId: string };
