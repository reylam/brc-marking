import { createClient } from '@supabase/supabase-js';
import {
  evaluateCheckInWindow,
  extractAttendanceFromNotes,
  isTestTeam,
  generateTokenSalt,
  hashVenueToken,
  normalizeCheckInSchedules,
} from './attendance';
import type {
  ArenaResult,
  AuditLog,
  Category,
  CheckInScheduleConfig,
  Judge,
  OnlineScore,
  PortalAccount,
  PortalSettings,
  Team,
  TeamAllocation,
} from '../types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseKey);

export interface PortalData {
  categories: Category[];
  accounts: PortalAccount[];
  judges: Judge[];
  teams: Team[];
  onlineScores: OnlineScore[];
  arenaResults: ArenaResult[];
  allocations: TeamAllocation[];
  auditLogs: AuditLog[];
  settings: PortalSettings;
}

export async function loadPortalData(): Promise<PortalData> {
  const [catRes, accRes, judgeRes, teamRes, scoreRes, arenaRes, allocRes, setRes, auditRes] =
    await Promise.all([
      supabase.from('categories').select('*').order('sort_order', { ascending: true }),
      supabase.from('portal_accounts').select('*').order('role', { ascending: true }),
      supabase.from('judges').select('*').order('sort_order', { ascending: true }),
      supabase.from('teams').select('*').order('sort_order', { ascending: true }),
      supabase.from('online_scores').select('*'),
      supabase.from('arena_results').select('*'),
      supabase.from('team_allocations').select('*').order('assigned_day', { ascending: true }),
      supabase.from('portal_settings').select('*'),
      supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100),
    ]);

  const firstErr =
    catRes.error ||
    accRes.error ||
    judgeRes.error ||
    teamRes.error ||
    scoreRes.error ||
    arenaRes.error ||
    allocRes.error ||
    setRes.error;

  if (firstErr) {
    throw new Error(`Gagal memuat database Supabase: ${firstErr.message}`);
  }

  const settingsMap = new Map<string, string>();
  for (const row of setRes.data || []) {
    settingsMap.set(row.key, row.value);
  }

const CANONICAL_JUDGE_NAMES: Record<string, string> = {
  'acc-ibnu': 'Muhammad Ibnu Sina, S.T., M.Pd',
  'acc-samson': 'Samson Nduru, S.Kom., M.Kom.',
  'acc-septian': 'Septian Reza Saputra, S.Kom.',
  'acc-hansel': 'Hansel Mitchell Tumanggor',
  'acc-marcel': 'Marcel Saputra, S.T., MBA',
  'acc-bakti': 'Bakti Amirul Jabar, S.Si., M.Kom.',
  'acc-rinda': 'Dr. Rinda Hedwig, S.Kom., M.T.',
  'acc-erna': 'Erna Fransisca Angela Sihotang, S.Stat., M.Kom.',
  'acc-ilman': 'Ilman Mursyidan, S.Pd., M.Kom.',
  'acc-edo': 'Eduardus Michael Gunawan, B.E.',
  'acc-ahmad': 'Judge 11',
  'acc-faisal': 'Mohammad Faisal Riftiarrasyid, S.Kom., M.Kom.',
  'acc-gabriel': 'Gabriel Asael Tarigan, S.Kom., M.Kom.',
  'acc-imam': 'Imam Pamuji, S.T.',
};

  const accounts = ((accRes.data || []) as PortalAccount[]).map((acc) => ({
    ...acc,
    full_name: CANONICAL_JUDGE_NAMES[acc.id] || acc.full_name,
  }));

  const judges = ((judgeRes.data || []) as Judge[]).map((j) => ({
    ...j,
    name: (j.account_id && CANONICAL_JUDGE_NAMES[j.account_id]) || j.name,
  }));

  const activeTeams = ((teamRes.data || []) as Team[])
    .filter((t) => {
      if (!t.committee_notes) return true;
      try {
        const parsed = JSON.parse(t.committee_notes);
        return !parsed?.archived;
      } catch {
        return true;
      }
    })
    .map((t) => {
      let fallbackDoc = '';
      if (!t.supporting_doc_url && t.committee_notes) {
        try {
          const parsed = JSON.parse(t.committee_notes);
          if (parsed?.dokumen_pendukung) fallbackDoc = String(parsed.dokumen_pendukung);
        } catch {
          // ignore
        }
      }
      const notesAttendance = extractAttendanceFromNotes(t.committee_notes);
      return {
        ...t,
        supporting_doc_url: t.supporting_doc_url || fallbackDoc,
        is_present: Boolean(t.is_present || notesAttendance.is_present),
        checked_in_at: t.checked_in_at ?? notesAttendance.checked_in_at,
      };
    });

  return {
    categories: (catRes.data || []) as Category[],
    accounts,
    judges,
    teams: activeTeams,
    onlineScores: (scoreRes.data || []) as OnlineScore[],
    arenaResults: (arenaRes.data || []) as ArenaResult[],
    allocations: (allocRes.data || []) as TeamAllocation[],
    auditLogs: (auditRes.data || []) as AuditLog[],
    settings: {
      results_published: settingsMap.get('results_published') === 'true',
      submission_open: settingsMap.get('submission_open') === 'true',
      round_locked: settingsMap.get('round_locked') === 'true',
      score_method: settingsMap.get('score_method') === 'zscore' ? 'zscore' : 'raw',
      checkin_schedules: normalizeCheckInSchedules(settingsMap.get('checkin_schedules')),
    },
  };
}

export async function writeAuditLog(log: Omit<AuditLog, 'id' | 'created_at'>): Promise<AuditLog | null> {
  try {
    const { data, error } = await supabase.from('audit_logs').insert(log).select().single();
    if (error) return null;
    return data as AuditLog;
  } catch {
    return null;
  }
}

export async function saveOnlineScore(score: OnlineScore): Promise<OnlineScore> {
  const now = new Date().toISOString();
  const payload = {
    team_id: score.team_id,
    judge_id: score.judge_id,
    category_id: score.category_id,
    status: score.status || 'submitted',
    criteria_scores: score.criteria_scores,
    total_score: score.total_score,
    similarity_check: score.similarity_check || '',
    compliance_status: score.compliance_status || 'Sesuai batasan',
    feedback: score.feedback || '',
    submitted_at: score.status === 'submitted' ? now : score.submitted_at || null,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from('online_scores')
    .upsert(payload, { onConflict: 'team_id,judge_id' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as OnlineScore;
}

export async function saveTeamUpdate(
  teamId: string,
  patch: Partial<
    Pick<
      Team,
      | 'project_title'
      | 'subtheme'
      | 'doc_url'
      | 'video_url'
      | 'supporting_doc_url'
      | 'submitted_at'
      | 'final_offline_score'
      | 'is_disqualified'
      | 'disqualified_reason'
      | 'committee_notes'
      | 'is_present'
      | 'checked_in_at'
    >
  >
): Promise<Team> {
  const { data, error } = await supabase
    .from('teams')
    .update(patch)
    .eq('id', teamId)
    .select()
    .single();
  if (error) {
    if (patch.supporting_doc_url !== undefined && error.message.includes('supporting_doc_url')) {
      const { supporting_doc_url, ...rest } = patch;
      const { data: existing } = await supabase
        .from('teams')
        .select('committee_notes')
        .eq('id', teamId)
        .single();
      let notesObj: Record<string, unknown> = {};
      if (existing?.committee_notes) {
        try {
          notesObj = JSON.parse(existing.committee_notes);
        } catch {
          notesObj = {};
        }
      }
      if (supporting_doc_url) notesObj.dokumen_pendukung = supporting_doc_url;
      else delete notesObj.dokumen_pendukung;
      const { data: fbData, error: fbErr } = await supabase
        .from('teams')
        .update({ ...rest, committee_notes: JSON.stringify(notesObj) })
        .eq('id', teamId)
        .select()
        .single();
      if (fbErr) throw new Error(fbErr.message);
      return { ...(fbData as Team), supporting_doc_url };
    }
    throw new Error(error.message);
  }
  return data as Team;
}

export async function saveArenaResult(result: ArenaResult): Promise<ArenaResult> {
  const payload: ArenaResult = {
    ...result,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('arena_results')
    .upsert(payload, { onConflict: 'team_id' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as ArenaResult;
}

export async function savePortalSetting(key: string, value: string): Promise<void> {
  const { error } = await supabase
    .from('portal_settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
}

export async function reassignTeamGroup(
  teamId: string,
  categoryId: string,
  groupName: string,
  panelJudgeIds: string[],
  assignedDay: number
): Promise<TeamAllocation[]> {
  const { error: teamErr } = await supabase
    .from('teams')
    .update({ group_name: groupName })
    .eq('id', teamId);
  if (teamErr) throw new Error(teamErr.message);

  const { error: delErr } = await supabase.from('team_allocations').delete().eq('team_id', teamId);
  if (delErr) throw new Error(delErr.message);

  const rows: TeamAllocation[] = panelJudgeIds.map((judgeId) => ({
    team_id: teamId,
    judge_id: judgeId,
    category_id: categoryId,
    group_name: groupName,
    assigned_day: assignedDay,
  }));

  const { data, error } = await supabase
    .from('team_allocations')
    .insert(rows)
    .select();
  if (error) throw new Error(error.message);
  return (data || []) as TeamAllocation[];
}

export interface CheckInResult {
  team_id: string;
  is_present: boolean;
  checked_in_at: string;
  already_checked_in: boolean;
}

const VENUE_SETTINGS_KEY = 'venue_checkin_config';
const SCHEDULE_SETTINGS_KEY = 'checkin_schedules';
const ADMIN_TOKEN_CACHE_KEY = 'brc2026_admin_venue_token';

export async function fetchCheckInSchedules(): Promise<CheckInScheduleConfig> {
  const { data } = await supabase
    .from('portal_settings')
    .select('value')
    .eq('key', SCHEDULE_SETTINGS_KEY)
    .maybeSingle();
  return normalizeCheckInSchedules(data?.value);
}

export async function saveCheckInSchedules(
  config: CheckInScheduleConfig
): Promise<CheckInScheduleConfig> {
  await savePortalSetting(SCHEDULE_SETTINGS_KEY, JSON.stringify(config));
  try {
    if (activeAttendanceChannel) {
      await activeAttendanceChannel.send({
        type: 'broadcast',
        event: 'schedule_updated',
        payload: config,
      });
    } else {
      const temp = supabase.channel('brc-attendance-live');
      await temp.send({
        type: 'broadcast',
        event: 'schedule_updated',
        payload: config,
      });
      void supabase.removeChannel(temp);
    }
  } catch {
    // non-fatal
  }
  return config;
}

interface VenueSettingsPayload {
  label: string;
  salt: string;
  token_hash: string;
  updated_at: string;
}

function isMissingRpcError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = err.message || '';
  return (
    err.code === 'PGRST202' ||
    err.code === '42883' ||
    msg.includes('Could not find the function') ||
    msg.includes('does not exist')
  );
}

async function readVenueSettingsConfig(): Promise<VenueSettingsPayload | null> {
  const { data, error } = await supabase
    .from('portal_settings')
    .select('value')
    .eq('key', VENUE_SETTINGS_KEY)
    .maybeSingle();
  if (error || !data?.value) return null;
  try {
    const parsed = JSON.parse(data.value) as Partial<VenueSettingsPayload>;
    if (!parsed.salt || !parsed.token_hash) return null;
    return {
      label: parsed.label || 'Gate Registrasi Utama BRC 2026',
      salt: parsed.salt,
      token_hash: parsed.token_hash,
      updated_at: parsed.updated_at || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function saveAttendanceInNotes(
  teamId: string,
  isPresent: boolean
): Promise<{ team_code: string; team_name: string; is_present: boolean; checked_in_at: string | null; already_checked_in: boolean }> {
  const { data: existing, error: readErr } = await supabase
    .from('teams')
    .select('team_code, team_name, committee_notes')
    .eq('id', teamId)
    .single();
  if (readErr || !existing) {
    throw new Error('Data tim tidak ditemukan di sistem.');
  }

  let notesObj: Record<string, unknown> = {};
  if (existing.committee_notes) {
    try {
      const parsed = JSON.parse(existing.committee_notes);
      if (parsed && typeof parsed === 'object') notesObj = parsed as Record<string, unknown>;
    } catch {
      notesObj = {};
    }
  }

  const prev = extractAttendanceFromNotes(existing.committee_notes);
  if (isPresent && prev.is_present && prev.checked_in_at) {
    return {
      team_code: existing.team_code as string,
      team_name: existing.team_name as string,
      is_present: true,
      checked_in_at: prev.checked_in_at,
      already_checked_in: true,
    };
  }

  const nextCheckedInAt = isPresent ? prev.checked_in_at || new Date().toISOString() : null;
  if (isPresent) {
    notesObj.is_present = true;
    notesObj.checked_in_at = nextCheckedInAt;
  } else {
    delete notesObj.is_present;
    delete notesObj.checked_in_at;
  }

  const { error: updErr } = await supabase
    .from('teams')
    .update({ committee_notes: JSON.stringify(notesObj) })
    .eq('id', teamId);
  if (updErr) throw new Error(updErr.message);

  return {
    team_code: existing.team_code as string,
    team_name: existing.team_name as string,
    is_present: isPresent,
    checked_in_at: nextCheckedInAt,
    already_checked_in: false,
  };
}

export function cacheAdminVenueToken(token: string, label: string): void {
  try {
    localStorage.setItem(ADMIN_TOKEN_CACHE_KEY, JSON.stringify({ token: token.trim().toUpperCase(), label }));
  } catch {
    // ignore storage quota errors
  }
}

function readCachedAdminVenueToken(): string | null {
  try {
    const raw = localStorage.getItem(ADMIN_TOKEN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown };
    return typeof parsed?.token === 'string' && parsed.token.trim() ? parsed.token.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

export async function fetchTeamAttendance(
  teamId: string
): Promise<{ is_present: boolean; checked_in_at: string | null } | null> {
  const { data, error } = await supabase
    .from('teams')
    .select('*')
    .eq('id', teamId)
    .single();
  if (error || !data) return null;
  const row = data as Partial<Team>;
  const fromNotes = extractAttendanceFromNotes(row.committee_notes);
  return {
    is_present: Boolean(row.is_present || fromNotes.is_present),
    checked_in_at: row.checked_in_at ?? fromNotes.checked_in_at,
  };
}

export interface AttendanceRealtimeEvent {
  team_id: string;
  is_present: boolean;
  checked_in_at: string | null;
}

type RealtimeChannel = ReturnType<typeof supabase.channel>;
let activeAttendanceChannel: RealtimeChannel | null = null;

export async function fetchAllTeamsAttendance(): Promise<AttendanceRealtimeEvent[]> {
  const { data, error } = await supabase.from('teams').select('*');
  if (error || !data) return [];
  return (data as Partial<Team>[]).map((row) => {
    const fromNotes = extractAttendanceFromNotes(row.committee_notes);
    return {
      team_id: String(row.id || ''),
      is_present: Boolean(row.is_present || fromNotes.is_present),
      checked_in_at: row.checked_in_at ?? fromNotes.checked_in_at,
    };
  });
}

export async function broadcastAttendanceChange(event: AttendanceRealtimeEvent): Promise<void> {
  try {
    if (activeAttendanceChannel) {
      await activeAttendanceChannel.send({
        type: 'broadcast',
        event: 'attendance_changed',
        payload: event,
      });
      return;
    }
    const temp = supabase.channel('brc-attendance-live');
    await temp.send({
      type: 'broadcast',
      event: 'attendance_changed',
      payload: event,
    });
    void supabase.removeChannel(temp);
  } catch {
    // Non-fatal: DB already persisted; polling/focus sync will catch up
  }
}

export function subscribeAttendanceRealtime(
  onEvent: (event: AttendanceRealtimeEvent) => void,
  onStatus?: (connected: boolean) => void,
  onScheduleUpdate?: (config: CheckInScheduleConfig) => void
): () => void {
  const channel = supabase.channel('brc-attendance-live', {
    config: { broadcast: { self: false } },
  });

  channel
    .on('broadcast', { event: 'attendance_changed' }, ({ payload }) => {
      const p = payload as Partial<AttendanceRealtimeEvent> | undefined;
      if (!p?.team_id) return;
      onEvent({
        team_id: String(p.team_id),
        is_present: Boolean(p.is_present),
        checked_in_at: typeof p.checked_in_at === 'string' ? p.checked_in_at : null,
      });
    })
    .on('broadcast', { event: 'schedule_updated' }, ({ payload }) => {
      if (!payload || !onScheduleUpdate) return;
      onScheduleUpdate(normalizeCheckInSchedules(JSON.stringify(payload)));
    })
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'teams' },
      (change) => {
        const row = change.new as Partial<Team> | undefined;
        if (!row?.id) return;
        const fromNotes = extractAttendanceFromNotes(row.committee_notes);
        onEvent({
          team_id: String(row.id),
          is_present: Boolean(row.is_present || fromNotes.is_present),
          checked_in_at: row.checked_in_at ?? fromNotes.checked_in_at,
        });
      }
    )
    .subscribe((status) => {
      onStatus?.(status === 'SUBSCRIBED');
    });

  activeAttendanceChannel = channel;

  return () => {
    if (activeAttendanceChannel === channel) {
      activeAttendanceChannel = null;
    }
    void supabase.removeChannel(channel);
  };
}

export async function verifyTeamCheckIn(
  teamId: string,
  token: string,
  categoryId?: string
): Promise<CheckInResult> {
  if (categoryId) {
    const liveSchedules = await fetchCheckInSchedules();
    const win = evaluateCheckInWindow(categoryId, liveSchedules, Date.now(), teamId);
    if (!win.allowed) {
      throw new Error(win.message);
    }
  }

  const { data, error } = await supabase.rpc('verify_team_checkin', {
    p_team_id: teamId,
    p_token: token,
  });

  if (error) {
    if (isMissingRpcError(error)) {
      // Fallback tanpa migrasi SQL: verifikasi token dengan salted SHA-256 di portal_settings
      // dan simpan status kehadiran ke committee_notes JSON (sama seperti supporting_doc_url).
      // shortcut: memakai committee_notes & portal_settings sampai migrasi add_attendance_checkin.sql dijalankan.
      const cfg = await readVenueSettingsConfig();
      if (!cfg) {
        throw new Error(
          'Token kehadiran venue belum diaktifkan oleh panitia. Minta panitia membuka tab Kehadiran & QR.'
        );
      }
      const computed = await hashVenueToken(token, cfg.salt);
      if (computed !== cfg.token_hash) {
        throw new Error(
          'Kode QR / token venue tidak valid atau bukan untuk event BRC 2026.'
        );
      }
      const saved = await saveAttendanceInNotes(teamId, true);
      if (!saved.already_checked_in) {
        void writeAuditLog({
          actor_name: `${saved.team_code} - ${saved.team_name}`,
          actor_role: 'participant',
          action: 'CHECK_IN_KEHADIRAN',
          entity: 'team',
          entity_id: teamId,
          details: `Verifikasi kehadiran venue via ${cfg.label}`,
        });
      }
      const result = {
        team_id: teamId,
        is_present: true,
        checked_in_at: saved.checked_in_at || new Date().toISOString(),
        already_checked_in: saved.already_checked_in,
      };
      void broadcastAttendanceChange({
        team_id: result.team_id,
        is_present: result.is_present,
        checked_in_at: result.checked_in_at,
      });
      return result;
    }
    throw new Error('Koneksi ke server bermasalah. Periksa jaringan internet Anda lalu coba lagi.');
  }

  const res = data as
    | { ok: true; team_id: string; is_present: boolean; checked_in_at: string; already_checked_in: boolean }
    | { ok: false; error_code?: string; message?: string }
    | null;

  if (!res || !res.ok) {
    throw new Error(
      res?.message || 'Kode QR tidak valid atau tidak terdaftar untuk event BRC 2026.'
    );
  }

  const result = {
    team_id: res.team_id,
    is_present: res.is_present,
    checked_in_at: res.checked_in_at,
    already_checked_in: res.already_checked_in,
  };
  void broadcastAttendanceChange({
    team_id: result.team_id,
    is_present: result.is_present,
    checked_in_at: result.checked_in_at,
  });
  return result;
}

export interface VenueTokenInfo {
  id: string;
  label: string;
  token: string | null;
  expires_at: string | null;
  created_at: string;
  storageMode: 'rpc' | 'hash_settings';
  salt?: string;
  token_hash?: string;
}

export async function fetchAdminVenueToken(
  username: string,
  pin: string
): Promise<VenueTokenInfo> {
  const { data, error } = await supabase.rpc('admin_get_venue_token', {
    p_username: username,
    p_pin: pin,
  });
  if (error) {
    if (isMissingRpcError(error)) {
      const cfg = await readVenueSettingsConfig();
      if (!cfg) {
        throw new Error('Belum ada token venue aktif. Klik "Rotasi / Ganti Token" untuk membuat QR baru.');
      }
      const cached = readCachedAdminVenueToken();
      let matchedToken: string | null = null;
      if (cached) {
        const h = await hashVenueToken(cached, cfg.salt);
        if (h === cfg.token_hash) matchedToken = cached;
      }
      return {
        id: VENUE_SETTINGS_KEY,
        label: cfg.label,
        token: matchedToken,
        expires_at: null,
        created_at: cfg.updated_at,
        storageMode: 'hash_settings',
        salt: cfg.salt,
        token_hash: cfg.token_hash,
      };
    }
    throw new Error(error.message);
  }
  const res = data as
    | ({ ok: true } & Omit<VenueTokenInfo, 'storageMode'>)
    | { ok: false; message?: string }
    | null;
  if (!res || !res.ok) {
    throw new Error(res?.message || 'Gagal mengambil token QR venue.');
  }
  return {
    id: res.id,
    label: res.label,
    token: res.token,
    expires_at: res.expires_at,
    created_at: res.created_at,
    storageMode: 'rpc',
  };
}

export async function rotateAdminVenueToken(
  username: string,
  pin: string,
  newToken: string,
  label: string,
  actorFullName = 'Panitia'
): Promise<VenueTokenInfo> {
  const cleanToken = newToken.trim().toUpperCase();
  const cleanLabel = label.trim() || 'Gate Registrasi Utama BRC 2026';

  const { data, error } = await supabase.rpc('admin_rotate_venue_token', {
    p_username: username,
    p_pin: pin,
    p_new_token: cleanToken,
    p_label: cleanLabel,
  });
  if (error) {
    if (isMissingRpcError(error)) {
      const salt = generateTokenSalt();
      const token_hash = await hashVenueToken(cleanToken, salt);
      const now = new Date().toISOString();
      const payload: VenueSettingsPayload = {
        label: cleanLabel,
        salt,
        token_hash,
        updated_at: now,
      };
      await savePortalSetting(VENUE_SETTINGS_KEY, JSON.stringify(payload));
      cacheAdminVenueToken(cleanToken, cleanLabel);
      void writeAuditLog({
        actor_name: actorFullName,
        actor_role: 'admin',
        action: 'ROTASI_TOKEN_VENUE',
        entity: 'setting',
        entity_id: VENUE_SETTINGS_KEY,
        details: `Token QR venue diperbarui (${cleanLabel})`,
      });
      return {
        id: VENUE_SETTINGS_KEY,
        label: cleanLabel,
        token: cleanToken,
        expires_at: null,
        created_at: now,
        storageMode: 'hash_settings',
        salt,
        token_hash,
      };
    }
    throw new Error(error.message);
  }
  const res = data as
    | ({ ok: true } & Omit<VenueTokenInfo, 'storageMode'>)
    | { ok: false; message?: string }
    | null;
  if (!res || !res.ok) {
    throw new Error(res?.message || 'Gagal memperbarui token QR venue.');
  }
  return {
    id: res.id,
    label: res.label,
    token: res.token,
    expires_at: res.expires_at,
    created_at: res.created_at,
    storageMode: 'rpc',
  };
}

/**
 * Batalkan verifikasi kehadiran tim uji TEST-01 agar scan QR venue bisa diuji ulang.
 * Ditolak untuk tim lain, baik di klien maupun di fungsi database.
 */
export async function resetTestTeamCheckIn(
  teamId: string
): Promise<{ team_id: string; is_present: boolean; checked_in_at: string | null }> {
  const { data: row, error: readErr } = await supabase
    .from('teams')
    .select('team_code, team_name')
    .eq('id', teamId)
    .single();
  if (readErr || !row) throw new Error('Data tim tidak ditemukan di sistem.');
  if (!isTestTeam({ team_code: row.team_code as string })) {
    throw new Error('Pembatalan verifikasi hanya tersedia untuk tim uji TEST-01.');
  }

  const { data, error } = await supabase.rpc('reset_test_team_checkin', { p_team_id: teamId });
  let result: { team_id: string; is_present: boolean; checked_in_at: string | null };
  if (error) {
    if (!isMissingRpcError(error)) throw new Error(error.message);
    // Tanpa migrasi SQL: status kehadiran disimpan di committee_notes.
    const saved = await saveAttendanceInNotes(teamId, false);
    void writeAuditLog({
      actor_name: `${row.team_code} - ${row.team_name}`,
      actor_role: 'participant',
      action: 'RESET_KEHADIRAN',
      entity: 'team',
      entity_id: teamId,
      details: 'Pembatalan verifikasi kehadiran tim uji (TEST-01)',
    });
    result = { team_id: teamId, is_present: saved.is_present, checked_in_at: saved.checked_in_at };
  } else {
    const res = data as { ok: boolean; message?: string } | null;
    if (!res?.ok) throw new Error(res?.message || 'Gagal membatalkan verifikasi kehadiran.');
    result = { team_id: teamId, is_present: false, checked_in_at: null };
  }
  void broadcastAttendanceChange(result);
  return result;
}

export async function setAdminTeamAttendance(
  username: string,
  pin: string,
  teamId: string,
  isPresent: boolean,
  actorFullName = 'Panitia'
): Promise<{ team_id: string; is_present: boolean; checked_in_at: string | null }> {
  const { data, error } = await supabase.rpc('admin_set_team_attendance', {
    p_username: username,
    p_pin: pin,
    p_team_id: teamId,
    p_is_present: isPresent,
  });
  if (error) {
    if (isMissingRpcError(error)) {
      const saved = await saveAttendanceInNotes(teamId, isPresent);
      void writeAuditLog({
        actor_name: actorFullName,
        actor_role: 'admin',
        action: isPresent ? 'CHECK_IN_MANUAL' : 'RESET_KEHADIRAN',
        entity: 'team',
        entity_id: teamId,
        details: isPresent
          ? `Check-in manual oleh panitia untuk ${saved.team_code}`
          : `Status kehadiran direset oleh panitia untuk ${saved.team_code}`,
      });
      const result = {
        team_id: teamId,
        is_present: saved.is_present,
        checked_in_at: saved.checked_in_at,
      };
      void broadcastAttendanceChange(result);
      return result;
    }
    throw new Error(error.message);
  }
  const res = data as
    | { ok: true; team_id: string; is_present: boolean; checked_in_at: string | null }
    | { ok: false; message?: string }
    | null;
  if (!res || !res.ok) {
    throw new Error(res?.message || 'Gagal memperbarui status kehadiran tim.');
  }
  const result = {
    team_id: res.team_id,
    is_present: res.is_present,
    checked_in_at: res.checked_in_at,
  };
  void broadcastAttendanceChange(result);
  return result;
}

// ---------------------------------------------------------------------------
// Direktori peserta publik. Penyensoran email/WA dilakukan di database
// (supabase/add_public_directory.sql); klien hanya menerima nilai yang sudah disensor.
// ---------------------------------------------------------------------------

export interface PublicDirectoryRow {
  team_code: string;
  team_name: string;
  institution: string;
  wa_masked: string;
  email_masked: string;
}

export interface PublicDirectoryPage {
  rows: PublicDirectoryRow[];
  total: number;
}

export async function fetchPublicDirectory(opts: {
  search: string;
  page: number;
  pageSize: number;
}): Promise<PublicDirectoryPage> {
  const { data, error } = await supabase.rpc('public_team_directory', {
    p_search: opts.search.trim(),
    p_limit: opts.pageSize,
    p_offset: Math.max(0, (opts.page - 1) * opts.pageSize),
  });
  if (error) {
    if (error.code === 'PGRST202' || /could not find the function/i.test(error.message)) {
      throw new Error('Daftar peserta belum aktif di server. Hubungi panitia.');
    }
    throw new Error(error.message || 'Gagal memuat daftar peserta');
  }
  const list = (data || []) as (PublicDirectoryRow & { total_count: number | string })[];
  return {
    rows: list.map(({ total_count: _total, ...row }) => row),
    total: list.length ? Number(list[0].total_count) : 0,
  };
}
