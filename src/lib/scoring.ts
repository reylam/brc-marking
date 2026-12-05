import type { Category, OnlineScore, RubricType, Team, TeamAllocation } from '../types';
import { isComplianceFlagged } from './rubrics';

/**
 * SATU-SATUNYA sumber perhitungan nilai babak penyisihan online.
 * Dipakai oleh Admin (Rekap & Peringkat, Kalibrasi, detail tim), Portal Peserta, dan Leaderboard publik
 * supaya angka & peringkat yang tampil di mana pun selalu identik.
 *
 * Alur: Raw Score (juri) -> validasi -> statistik per juri per kategori -> Z-Score per penilaian
 *       -> agregasi per tim -> Final Score (sesuai metode resmi) -> ranking + tie-breaker -> status/finalis.
 */

export const PANEL_SIZE = 3;
export const CALIBRATION_THRESHOLD = 20;
/** Juri dengan jumlah penilaian valid di bawah ini ditandai "sampel kecil" (z kurang stabil). */
export const MIN_JUDGE_SAMPLE = 5;
const SD_EPSILON = 1e-9;
const RANK_EPSILON = 1e-9;

export type ScoreMethod = 'raw' | 'zscore';

export const SCORE_METHOD_LABEL: Record<ScoreMethod, string> = {
  raw: 'Rata-rata Nilai Mentah',
  zscore: 'Normalisasi Z-Score per Juri',
};

export type TeamStatus =
  | 'Diskualifikasi'
  | 'Belum Dinilai'
  | 'Sebagian'
  | 'Perlu Kalibrasi'
  | 'Menunggu Kelengkapan'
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

function mean(vals: number[]): number {
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Standar deviasi populasi (seluruh penilaian final juri di kategori dianggap populasi). */
function popSd(vals: number[], mu: number): number {
  return Math.sqrt(vals.reduce((a, v) => a + (v - mu) ** 2, 0) / vals.length);
}

export interface RankableFields {
  /** Nilai utama peringkat (raw: rata-rata mentah, zscore: rata-rata z, tanpa pembulatan). */
  rankValue: number | null;
  keyAvg: number | null;
  spread: number | null;
}

/**
 * Urutan tie-breaker resmi:
 * (1) nilai utama lebih tinggi, (2) rata-rata kriteria bobot terbesar lebih tinggi,
 * (3) selisih max-min lebih kecil.
 */
export function compareRankable(a: RankableFields, b: RankableFields): number {
  const sa = a.rankValue ?? -Infinity;
  const sb = b.rankValue ?? -Infinity;
  // Nilai yang sama secara matematis (beda hanya karena galat floating point) dianggap seri,
  // sehingga tie-breaker resmi yang menentukan, bukan sisa pembulatan komputer.
  if (Math.abs(sb - sa) > RANK_EPSILON || !Number.isFinite(sb - sa)) return sb > sa ? 1 : -1;
  const ka = a.keyAvg ?? -1;
  const kb = b.keyAvg ?? -1;
  if (kb !== ka) return kb - ka;
  const pa = a.spread ?? 0;
  const pb = b.spread ?? 0;
  return pa - pb;
}

/** Memberi peringkat (seri identik di ketiga kriteria mendapat peringkat sama). */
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

export interface JudgeStat {
  judgeId: string;
  n: number;
  mean: number;
  sd: number;
  /** false bila SD = 0 (semua nilai sama): z juri ini = 0 untuk semua tim. */
  normalizable: boolean;
  lowSample: boolean;
}

export interface ScoreEntry {
  score: OnlineScore;
  raw: number;
  z: number;
}

export interface ScoredTeam extends RankableFields {
  team: Team;
  /** Penilaian valid (submitted, juri teralokasi, nilai 0-100) yang dipakai untuk perhitungan. */
  entries: ScoreEntry[];
  /** Alias kompatibilitas: skor valid. */
  submitted: OnlineScore[];
  /** Semua baris nilai tim ini di kategori (termasuk draf & tidak valid), untuk audit. */
  allScores: OnlineScore[];
  draftCount: number;
  /** Nilai submitted yang diabaikan (juri tidak teralokasi / nilai di luar 0-100). */
  invalidCount: number;
  judgeCount: number;
  expectedJudges: number;
  isComplete: boolean;
  complianceFlagged: boolean;
  rawAvg: number | null;
  avgZ: number | null;
  /** Z rata-rata dikonversi ke skala nilai kategori: mean_kat + avgZ x SD_kat (hanya tampilan). */
  standardized: number | null;
  /** Final Score yang tampil & dipakai untuk 40% skor akhir (sesuai metode resmi). */
  score: number | null;
  rank: number | null;
  status: TeamStatus;
  isFinalist: boolean;
}

export interface CategoryRanking {
  method: ScoreMethod;
  rows: ScoredTeam[];
  judgeStats: Map<string, JudgeStat>;
  categoryMean: number | null;
  categorySd: number | null;
  /** true bila seluruh tim aktif sudah dinilai lengkap oleh semua juri yang dialokasikan. */
  isComplete: boolean;
  completeTeams: number;
  totalTeams: number;
  warnings: string[];
}

export function resolveStatus(row: ScoredTeam, categoryComplete: boolean): TeamStatus {
  if (row.team.is_disqualified) return 'Diskualifikasi';
  if (row.judgeCount === 0) return 'Belum Dinilai';
  if (!row.isComplete) return 'Sebagian';
  if (row.spread !== null && row.spread > CALIBRATION_THRESHOLD) return 'Perlu Kalibrasi';
  if (!categoryComplete) return 'Menunggu Kelengkapan';
  if (row.isFinalist) return 'Lolos Final';
  return 'Tidak Lolos';
}

/**
 * Hitung peringkat satu kategori.
 *
 * Validitas penilaian: status `submitted`, tim aktif (tidak diskualifikasi), pasangan tim-juri ada di
 * `team_allocations` (bila kategori punya alokasi), dan total 0-100. Draf & nilai juri yang tidak
 * dialokasikan TIDAK ikut ke rata-rata maupun distribusi Z-Score.
 *
 * Z(i,j) = (X(i,j) - Mean(j)) / SD(j) dengan Mean & SD populasi dari seluruh penilaian valid juri j
 * di kategori ini. SD = 0 -> z = 0 (juri tidak membedakan tim). Final Z tim = rata-rata z juri valid.
 *
 * Finalis hanya ditetapkan bila seluruh tim aktif di kategori sudah lengkap dinilai.
 */
export function computeCategoryRanking(
  category: Category,
  teams: Team[],
  scores: OnlineScore[],
  allocations: TeamAllocation[],
  method: ScoreMethod
): CategoryRanking {
  const keyCrit = keyCriterionOf(category.rubric_type);
  const catTeams = teams.filter((t) => t.category_id === category.id);
  const teamById = new Map(catTeams.map((t) => [t.id, t]));

  const catAllocs = allocations.filter((a) => a.category_id === category.id);
  const useAllocations = catAllocs.length > 0;
  const allocPairs = new Set(catAllocs.map((a) => `${a.team_id}|${a.judge_id}`));
  const expectedByTeam = new Map<string, number>();
  for (const a of catAllocs) expectedByTeam.set(a.team_id, (expectedByTeam.get(a.team_id) || 0) + 1);

  const allByTeam = new Map<string, OnlineScore[]>();
  const validByTeam = new Map<string, OnlineScore[]>();
  const validRawByJudge = new Map<string, number[]>();
  const allValidRaw: number[] = [];
  let ignoredUnallocated = 0;

  for (const s of scores) {
    if (s.category_id !== category.id) continue;
    const team = teamById.get(s.team_id);
    if (!team) continue;
    const arr = allByTeam.get(s.team_id) || [];
    arr.push(s);
    allByTeam.set(s.team_id, arr);

    if ((s.status || 'submitted') !== 'submitted') continue;
    if (team.is_disqualified) continue;
    if (useAllocations && !allocPairs.has(`${s.team_id}|${s.judge_id}`)) {
      ignoredUnallocated += 1;
      continue;
    }
    const raw = Number(s.total_score);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;

    const v = validByTeam.get(s.team_id) || [];
    v.push(s);
    validByTeam.set(s.team_id, v);
    const jr = validRawByJudge.get(s.judge_id) || [];
    jr.push(raw);
    validRawByJudge.set(s.judge_id, jr);
    allValidRaw.push(raw);
  }

  const judgeStats = new Map<string, JudgeStat>();
  for (const [judgeId, vals] of validRawByJudge.entries()) {
    const mu = mean(vals);
    const sd = popSd(vals, mu);
    judgeStats.set(judgeId, {
      judgeId,
      n: vals.length,
      mean: mu,
      sd,
      normalizable: sd > SD_EPSILON,
      lowSample: vals.length < MIN_JUDGE_SAMPLE,
    });
  }

  const categoryMean = allValidRaw.length ? mean(allValidRaw) : null;
  const categorySd = categoryMean !== null ? popSd(allValidRaw, categoryMean) : null;

  const rows: ScoredTeam[] = catTeams.map((team) => {
    const all = allByTeam.get(team.id) || [];
    const valid = validByTeam.get(team.id) || [];
    const entries: ScoreEntry[] = valid.map((s) => {
      const raw = Number(s.total_score);
      const st = judgeStats.get(s.judge_id)!;
      return { score: s, raw, z: st.normalizable ? (raw - st.mean) / st.sd : 0 };
    });
    const raws = entries.map((e) => e.raw);
    const keyVals = valid
      .map((s) => Number(s.criteria_scores?.[keyCrit]))
      .filter((v) => Number.isFinite(v));
    const rawAvgExact = raws.length ? mean(raws) : null;
    const avgZExact = entries.length ? mean(entries.map((e) => e.z)) : null;
    const standardized =
      avgZExact !== null && categoryMean !== null
        ? round2(categoryMean + avgZExact * (categorySd || 0))
        : null;
    const expectedJudges = useAllocations ? expectedByTeam.get(team.id) || 0 : PANEL_SIZE;
    const submittedCount = all.filter((s) => (s.status || 'submitted') === 'submitted').length;
    const rawAvg = rawAvgExact !== null ? round2(rawAvgExact) : null;

    return {
      team,
      entries,
      submitted: valid,
      allScores: all,
      draftCount: all.length - submittedCount,
      invalidCount: team.is_disqualified ? 0 : submittedCount - valid.length,
      judgeCount: valid.length,
      expectedJudges,
      isComplete: expectedJudges > 0 && valid.length >= expectedJudges,
      complianceFlagged: all.some((s) => isComplianceFlagged(s.compliance_status)),
      rawAvg,
      avgZ: avgZExact !== null ? Math.round(avgZExact * 1000) / 1000 : null,
      standardized,
      score: method === 'zscore' ? standardized : rawAvg,
      rankValue: method === 'zscore' ? avgZExact : rawAvgExact,
      keyAvg: keyVals.length ? round2(mean(keyVals)) : null,
      spread: raws.length >= 2 ? round2(Math.max(...raws) - Math.min(...raws)) : null,
      rank: null,
      status: 'Belum Dinilai',
      isFinalist: false,
    };
  });

  const activeRows = rows.filter(
    (r) => !r.team.is_disqualified && (!useAllocations || r.expectedJudges > 0)
  );
  const completeTeams = activeRows.filter((r) => r.isComplete).length;
  const isComplete = activeRows.length > 0 && completeTeams === activeRows.length;

  // Peringkat sementara untuk semua tim aktif yang sudah punya nilai valid.
  assignRanks(rows.filter((r) => r.rankValue !== null && !r.team.is_disqualified));
  for (const r of rows) {
    r.isFinalist =
      isComplete && !r.team.is_disqualified && r.rank !== null && r.rank <= category.finalist_quota;
    r.status = resolveStatus(r, isComplete);
  }

  const warnings: string[] = [];
  if (!isComplete) {
    warnings.push(
      `${activeRows.length - completeTeams} dari ${activeRows.length} tim belum lengkap dinilai; finalis belum ditetapkan.`
    );
  }
  if (ignoredUnallocated > 0) {
    warnings.push(`${ignoredUnallocated} nilai dari juri yang tidak dialokasikan ke tim tersebut diabaikan.`);
  }
  for (const st of judgeStats.values()) {
    if (!st.normalizable) warnings.push(`Juri ${st.judgeId}: semua nilai sama (SD = 0), z = 0 untuk semua timnya.`);
    else if (st.lowSample && method === 'zscore')
      warnings.push(`Juri ${st.judgeId}: hanya ${st.n} penilaian, Z-Score kurang stabil.`);
  }

  rows.sort((a, b) => {
    const ad = a.team.is_disqualified ? 1 : 0;
    const bd = b.team.is_disqualified ? 1 : 0;
    if (ad !== bd) return ad - bd;
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank || a.team.sort_order - b.team.sort_order;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.team.sort_order - b.team.sort_order;
  });

  return {
    method,
    rows,
    judgeStats,
    categoryMean,
    categorySd,
    isComplete,
    completeTeams,
    totalTeams: activeRows.length,
    warnings,
  };
}

/** Kompatibilitas: daftar baris tim sebuah kategori dengan metode resmi. */
export function computeCategoryRows(
  category: Category,
  teams: Team[],
  scores: OnlineScore[],
  allocations: TeamAllocation[],
  method: ScoreMethod
): ScoredTeam[] {
  return computeCategoryRanking(category, teams, scores, allocations, method).rows;
}

/** Skor akhir babak final: 40% Final Score penyisihan + 60% nilai final offline. */
export function finalCombinedScore(onlineScore: number | null, offlineScore: number | null | undefined): number | null {
  if (onlineScore === null || offlineScore === null || offlineScore === undefined) return null;
  return round2(onlineScore * 0.4 + Number(offlineScore) * 0.6);
}

export const STATUS_STYLE: Record<TeamStatus, string> = {
  Diskualifikasi: 'bg-red-50 text-red-700',
  'Belum Dinilai': 'bg-neutral-100 text-neutral-500',
  Sebagian: 'bg-sky-50 text-sky-700',
  'Perlu Kalibrasi': 'bg-amber-50 text-amber-800',
  'Menunggu Kelengkapan': 'bg-indigo-50 text-indigo-700',
  'Lolos Final': 'bg-emerald-50 text-emerald-700',
  'Tidak Lolos': 'bg-neutral-100 text-neutral-500',
};
