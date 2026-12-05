import { createClient } from '@supabase/supabase-js';
import type {
  ArenaResult,
  AuditLog,
  Category,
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
      return {
        ...t,
        supporting_doc_url: t.supporting_doc_url || fallbackDoc,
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
