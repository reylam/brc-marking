import type { Category, OnlineScore, RubricType, Team } from '../types';
import { isComplianceFlagged } from './rubrics';

export const PANEL_SIZE = 3;
export const CALIBRATION_THRESHOLD = 20;

export type TeamStatus =
  | 'Diskualifikasi'
  | 'Belum Dinilai'
  | 'Sebagian'
  | 'Perlu Kalibrasi'
  | 'Lolos Final'
  | 'Tidak Lolos';

/** Kriteria berbobot terbesar untuk tie-breaker tahap 2. */
export function keyCriterionOf(rubricType: RubricType): string {
  return rubricType === 'aiot' ? 'bab3' : 'orisinalitas';
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function onlySubmitted(scores: OnlineScore[]): OnlineScore[] {
  return scores.filter((s) => (s.status || 'submitted') === 'submitted');
}

export interface RankableFields {
  score: number | null;
  keyAvg: number | null;
  spread: number | null;
}

/**
 * Urutan tie-breaker resmi:
 * (1) rata-rata lebih tinggi, (2) rata-rata kriteria bobot terbesar lebih tinggi,
 * (3) selisih max-min lebih kecil.
 */
export function compareRankable(a: RankableFields, b: RankableFields): number {
  const sa = a.score ?? -1;
  const sb = b.score ?? -1;
  if (sb !== sa) return sb - sa;
  const ka = a.keyAvg ?? -1;
  const kb = b.keyAvg ?? -1;
  if (kb !== ka) return kb - ka;
  const pa = a.spread ?? 0;
  const pb = b.spread ?? 0;
  return pa - pb;
}

/** Memberi peringkat (ties identik di ketiga kriteria mendapat peringkat sama). */
export function assignRanks<T extends RankableFields & { rank: number | null }>(rows: T[]): T[] {
  const sorted = [...rows].sort(compareRankable);
  sorted.forEach((r, idx) => {
    if (idx > 0 && compareRankable(sorted[idx - 1], r) === 0) {
      r.rank = sorted[idx - 1].rank;
    } else {
      r.rank = idx + 1;
    }
  });
  return sorted;
}

export function resolveStatus(
  isDisq: boolean,
  judgeCount: number,
  spread: number | null,
  rank: number | null,
  quota: number
): TeamStatus {
  if (isDisq) return 'Diskualifikasi';
  if (judgeCount === 0) return 'Belum Dinilai';
  if (judgeCount < PANEL_SIZE) return 'Sebagian';
  if (spread !== null && spread > CALIBRATION_THRESHOLD) return 'Perlu Kalibrasi';
  if (rank !== null && rank <= quota) return 'Lolos Final';
  return 'Tidak Lolos';
}

export interface ScoredTeam extends RankableFields {
  team: Team;
  submitted: OnlineScore[];
  allScores: OnlineScore[];
  draftCount: number;
  judgeCount: number;
  complianceFlagged: boolean;
  rank: number | null;
  status: TeamStatus;
  isFinalist: boolean;
}

/** Rekap kategori berbasis nilai mentah (hanya nilai berstatus submitted yang dihitung). */
export function computeCategoryRows(
  category: Category,
  teams: Team[],
  scores: OnlineScore[]
): ScoredTeam[] {
  const keyCrit = keyCriterionOf(category.rubric_type);
  const byTeam = new Map<string, OnlineScore[]>();
  for (const s of scores) {
    if (s.category_id !== category.id) continue;
    const arr = byTeam.get(s.team_id) || [];
    arr.push(s);
    byTeam.set(s.team_id, arr);
  }

  const rows: ScoredTeam[] = teams
    .filter((t) => t.category_id === category.id)
    .map((team) => {
      const all = byTeam.get(team.id) || [];
      const submitted = onlySubmitted(all);
      const vals = submitted.map((s) => Number(s.total_score));
      const keyVals = submitted
        .map((s) => Number(s.criteria_scores?.[keyCrit]))
        .filter((v) => Number.isFinite(v));
      const score = vals.length ? round2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
      const keyAvg = keyVals.length ? round2(keyVals.reduce((a, b) => a + b, 0) / keyVals.length) : null;
      const spread = vals.length >= 2 ? round2(Math.max(...vals) - Math.min(...vals)) : null;
      return {
        team,
        submitted,
        allScores: all,
        draftCount: all.length - submitted.length,
        judgeCount: submitted.length,
        complianceFlagged: all.some((s) => isComplianceFlagged(s.compliance_status)),
        score,
        keyAvg,
        spread,
        rank: null,
        status: 'Belum Dinilai' as TeamStatus,
        isFinalist: false,
      };
    });

  const rankable = rows.filter((r) => r.score !== null && !r.team.is_disqualified);
  assignRanks(rankable);

  for (const r of rows) {
    r.status = resolveStatus(
      Boolean(r.team.is_disqualified),
      r.judgeCount,
      r.spread,
      r.rank,
      category.finalist_quota
    );
    r.isFinalist = !r.team.is_disqualified && r.rank !== null && r.rank <= category.finalist_quota;
  }

  return rows.sort((a, b) => {
    const ad = a.team.is_disqualified ? 1 : 0;
    const bd = b.team.is_disqualified ? 1 : 0;
    if (ad !== bd) return ad - bd;
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank || a.team.sort_order - b.team.sort_order;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.team.sort_order - b.team.sort_order;
  });
}

export const STATUS_STYLE: Record<TeamStatus, string> = {
  Diskualifikasi: 'bg-red-50 text-red-700',
  'Belum Dinilai': 'bg-neutral-100 text-neutral-500',
  Sebagian: 'bg-sky-50 text-sky-700',
  'Perlu Kalibrasi': 'bg-amber-50 text-amber-800',
  'Lolos Final': 'bg-emerald-50 text-emerald-700',
  'Tidak Lolos': 'bg-neutral-100 text-neutral-500',
};
