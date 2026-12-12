import { describe, expect, it } from 'vitest';
import type { Category, OnlineScore, Team, TeamAllocation } from '../types';
import { computeCategoryRanking, finalCombinedScore, type ScoreMethod } from './scoring';

const CAT: Category = {
  id: 'ci-test',
  name: 'Creative Robot (TEST)',
  short_name: 'TEST',
  mode: 'online',
  rubric_type: 'creative_robot',
  finalist_quota: 2,
  tech_reminder: '',
  pic_name: '',
  pic_phone: '',
  sort_order: 1,
};

function team(id: string, sort: number, extra: Partial<Team> = {}): Team {
  return {
    id,
    category_id: CAT.id,
    team_code: id,
    team_name: id,
    institution: '',
    leader_name: '',
    leader_email: '',
    leader_phone_last4: '',
    member_1: '',
    member_2: '',
    registration_source: '',
    group_name: 'G1',
    project_title: '',
    subtheme: '',
    doc_url: '',
    video_url: '',
    submitted_at: null,
    final_offline_score: null,
    is_disqualified: false,
    disqualified_reason: '',
    committee_notes: '',
    is_present: false,
    checked_in_at: null,
    sort_order: sort,
    ...extra,
  };
}

function score(
  teamId: string,
  judgeId: string,
  total: number,
  status: 'submitted' | 'draft' = 'submitted',
  orisinalitas = 50
): OnlineScore {
  return {
    team_id: teamId,
    judge_id: judgeId,
    category_id: CAT.id,
    status,
    criteria_scores: { orisinalitas },
    total_score: total,
    similarity_check: '',
    compliance_status: 'Sesuai batasan',
    feedback: '',
  };
}

function alloc(teamId: string, judgeId: string): TeamAllocation {
  return { team_id: teamId, judge_id: judgeId, category_id: CAT.id, group_name: 'G1', assigned_day: 1 };
}

/** Semua tim dinilai oleh semua juri yang diberikan. */
function fullPanel(teams: Team[], judges: string[]): TeamAllocation[] {
  return teams.flatMap((t) => judges.map((j) => alloc(t.id, j)));
}

function run(
  teams: Team[],
  scores: OnlineScore[],
  allocations: TeamAllocation[],
  method: ScoreMethod,
  quota = CAT.finalist_quota
) {
  return computeCategoryRanking({ ...CAT, finalist_quota: quota }, teams, scores, allocations, method);
}

const byId = (r: ReturnType<typeof run>, id: string) => r.rows.find((x) => x.team.id === id)!;

describe('Z-Score per juri per kategori', () => {
  const T = [team('T1', 1), team('T2', 2), team('T3', 3)];
  const allocs = fullPanel(T, ['A', 'B']);

  it('juri A (90/80/70) dan juri B (70/60/50) menghasilkan z identik karena pola distribusinya sama', () => {
    const scores = [
      score('T1', 'A', 90), score('T2', 'A', 80), score('T3', 'A', 70),
      score('T1', 'B', 70), score('T2', 'B', 60), score('T3', 'B', 50),
    ];
    const r = run(T, scores, allocs, 'zscore');
    const sdPop = Math.sqrt(200 / 3); // populasi: ((10^2 + 0 + 10^2) / 3)
    for (const id of ['T1', 'T2', 'T3']) {
      const row = byId(r, id);
      expect(row.entries).toHaveLength(2);
      expect(row.entries[0].z).toBeCloseTo(row.entries[1].z, 12);
    }
    expect(byId(r, 'T1').entries[0].z).toBeCloseTo(10 / sdPop, 12);
    expect(byId(r, 'T2').entries[0].z).toBeCloseTo(0, 12);
    expect(byId(r, 'T3').entries[0].z).toBeCloseTo(-10 / sdPop, 12);
    expect(r.judgeStats.get('A')!.mean).toBeCloseTo(80, 12);
    expect(r.judgeStats.get('B')!.mean).toBeCloseTo(60, 12);
    expect(r.judgeStats.get('A')!.sd).toBeCloseTo(sdPop, 12);
    expect(r.rows.map((x) => x.team.id)).toEqual(['T1', 'T2', 'T3']);
  });

  it('juri "pelit" dan juri "royal" tidak lagi menentukan pemenang: z menetralkan level penilaian', () => {
    // 4 tim, panel tidak sama: T1 & T2 dinilai juri royal (H), T3 & T4 oleh juri pelit (L); semua juga oleh M.
    const T4 = [team('T1', 1), team('T2', 2), team('T3', 3), team('T4', 4)];
    const allocations = [
      alloc('T1', 'H'), alloc('T2', 'H'), alloc('T3', 'L'), alloc('T4', 'L'),
      ...T4.map((t) => alloc(t.id, 'M')),
    ];
    const scores = [
      score('T1', 'H', 95), score('T2', 'H', 90),
      score('T3', 'L', 62), score('T4', 'L', 55),
      score('T1', 'M', 70), score('T2', 'M', 60), score('T3', 'M', 80), score('T4', 'M', 50),
    ];
    const raw = run(T4, scores, allocations, 'raw', 4);
    const z = run(T4, scores, allocations, 'zscore', 4);
    // Raw: T1 (82.5) > T2 (75) > T3 (71) > T4 (52.5) -> T3 kalah karena juri L pelit.
    expect(raw.rows.map((x) => x.team.id)).toEqual(['T1', 'T2', 'T3', 'T4']);
    // Z: T3 terbaik di mata juri L (z=+1) dan juri M (z tertinggi) -> peringkat 1.
    expect(z.rows[0].team.id).toBe('T3');
    expect(byId(z, 'T3').rank).toBe(1);
  });

  it('juri yang memberi nilai sangat berdekatan tetap terstandar (SD kecil, z bisa besar)', () => {
    const scores = [
      score('T1', 'A', 80.2), score('T2', 'A', 80.0), score('T3', 'A', 79.8),
      score('T1', 'B', 60), score('T2', 'B', 90), score('T3', 'B', 75),
    ];
    const r = run(T, scores, allocs, 'zscore');
    const zA = byId(r, 'T1').entries.find((e) => e.score.judge_id === 'A')!.z;
    expect(zA).toBeCloseTo(0.2 / Math.sqrt(0.08 / 3), 9);
    expect(r.judgeStats.get('A')!.normalizable).toBe(true);
  });

  it('distribusi ekstrem: hasil tetap terhingga, dan selisih kecil dari juri ber-SD kecil ikut membesar', () => {
    // Juri A ekstrem (100/10/11), juri B sangat rapat (70/71/72).
    const scores = [
      score('T1', 'A', 100), score('T2', 'A', 10), score('T3', 'A', 11),
      score('T1', 'B', 70), score('T2', 'B', 71), score('T3', 'B', 72),
    ];
    const r = run(T, scores, allocs, 'zscore');
    for (const row of r.rows) {
      expect(Number.isFinite(row.avgZ!)).toBe(true);
      expect(Number.isFinite(row.standardized!)).toBe(true);
    }
    // Lonjakan 89 poin dari A hanya bernilai z +1.414, sedangkan selisih 1 poin dari B bernilai z +-1.22.
    // Akibatnya T3 (urutan ke-2 di A, ke-1 di B) mengungguli T1. Ini perilaku matematis Z-Score
    // yang harus disadari panitia, bukan bug.
    expect(byId(r, 'T1').entries.find((e) => e.score.judge_id === 'A')!.z).toBeCloseTo(1.41415, 4);
    expect(byId(r, 'T3').entries.find((e) => e.score.judge_id === 'B')!.z).toBeCloseTo(1.2247, 3);
    expect(r.rows.map((x) => x.team.id)).toEqual(['T3', 'T1', 'T2']);
    // Mode raw tetap memilih T1 (rata-rata 85).
    expect(run(T, scores, allocs, 'raw').rows[0].team.id).toBe('T1');
  });

  it('SD = 0 (semua nilai juri sama) -> z = 0, tanpa pembagian nol, dan diberi peringatan', () => {
    const scores = [
      score('T1', 'A', 80), score('T2', 'A', 80), score('T3', 'A', 80),
      score('T1', 'B', 90), score('T2', 'B', 70), score('T3', 'B', 80),
    ];
    const r = run(T, scores, allocs, 'zscore');
    expect(r.judgeStats.get('A')!.normalizable).toBe(false);
    for (const row of r.rows) {
      const e = row.entries.find((x) => x.score.judge_id === 'A')!;
      expect(e.z).toBe(0);
    }
    expect(r.rows.map((x) => x.team.id)).toEqual(['T1', 'T3', 'T2']);
    expect(r.warnings.some((w) => w.includes('SD = 0'))).toBe(true);
  });

  it('juri dengan satu penilaian saja -> SD = 0 -> z = 0 dan ditandai sampel kecil', () => {
    const allocations = [...fullPanel(T, ['A']), alloc('T1', 'S')];
    const scores = [score('T1', 'A', 90), score('T2', 'A', 80), score('T3', 'A', 70), score('T1', 'S', 40)];
    const r = run(T, scores, allocations, 'zscore');
    const st = r.judgeStats.get('S')!;
    expect(st.n).toBe(1);
    expect(st.lowSample).toBe(true);
    expect(byId(r, 'T1').entries.find((e) => e.score.judge_id === 'S')!.z).toBe(0);
  });

  it('tidak mencampur kategori: nilai kategori lain tidak memengaruhi statistik juri', () => {
    const base = [
      score('T1', 'A', 90), score('T2', 'A', 80), score('T3', 'A', 70),
      score('T1', 'B', 70), score('T2', 'B', 60), score('T3', 'B', 50),
    ];
    const otherCat = { ...score('X1', 'A', 10), category_id: 'other' };
    const r1 = run(T, base, allocs, 'zscore');
    const r2 = run(T, [...base, otherCat], allocs, 'zscore');
    expect(r2.judgeStats.get('A')!.mean).toBe(r1.judgeStats.get('A')!.mean);
    expect(r2.rows.map((x) => x.avgZ)).toEqual(r1.rows.map((x) => x.avgZ));
  });
});

describe('Validitas & kelengkapan data', () => {
  const T = [team('T1', 1), team('T2', 2), team('T3', 3)];
  const allocs = fullPanel(T, ['A', 'B']);
  const complete = [
    score('T1', 'A', 90), score('T2', 'A', 80), score('T3', 'A', 70),
    score('T1', 'B', 70), score('T2', 'B', 60), score('T3', 'B', 50),
  ];

  it('draf tidak ikut ke rata-rata maupun distribusi juri', () => {
    const scores = complete.filter((s) => !(s.team_id === 'T3' && s.judge_id === 'B'));
    scores.push(score('T3', 'B', 5, 'draft'));
    const r = run(T, scores, allocs, 'zscore');
    expect(r.judgeStats.get('B')!.n).toBe(2);
    expect(byId(r, 'T3').judgeCount).toBe(1);
    expect(byId(r, 'T3').draftCount).toBe(1);
    expect(byId(r, 'T3').rawAvg).toBe(70);
  });

  it('nilai dari juri yang tidak dialokasikan ke tim diabaikan', () => {
    const r = run(T, [...complete, score('T1', 'Z', 0)], allocs, 'raw');
    expect(byId(r, 'T1').rawAvg).toBe(80);
    expect(byId(r, 'T1').invalidCount).toBe(1);
    expect(r.judgeStats.has('Z')).toBe(false);
  });

  it('nilai di luar 0-100 dianggap tidak valid', () => {
    const r = run(T, [...complete.filter((s) => !(s.team_id === 'T1' && s.judge_id === 'A')), score('T1', 'A', 150)], allocs, 'raw');
    expect(byId(r, 'T1').judgeCount).toBe(1);
    expect(byId(r, 'T1').isComplete).toBe(false);
  });

  it('tim diskualifikasi tidak dihitung ke distribusi juri dan tidak diberi peringkat', () => {
    const TD = [team('T1', 1), team('T2', 2), team('T3', 3, { is_disqualified: true })];
    const r = run(TD, complete, allocs, 'zscore');
    expect(r.judgeStats.get('A')!.n).toBe(2);
    expect(byId(r, 'T3').rank).toBeNull();
    expect(byId(r, 'T3').status).toBe('Diskualifikasi');
  });

  it('penilaian belum lengkap -> peringkat sementara, finalis BELUM ditetapkan', () => {
    const r = run(T, complete.filter((s) => !(s.team_id === 'T3' && s.judge_id === 'B')), allocs, 'raw');
    expect(r.isComplete).toBe(false);
    expect(r.rows.every((x) => !x.isFinalist)).toBe(true);
    expect(byId(r, 'T1').rank).toBe(1);
    expect(byId(r, 'T1').status).toBe('Menunggu Kelengkapan');
    expect(byId(r, 'T3').status).toBe('Sebagian');
  });

  it('penilaian lengkap -> finalis sesuai kuota', () => {
    const r = run(T, complete, allocs, 'raw');
    expect(r.isComplete).toBe(true);
    expect(r.rows.filter((x) => x.isFinalist).map((x) => x.team.id)).toEqual(['T1', 'T2']);
    expect(byId(r, 'T3').status).toBe('Tidak Lolos');
  });

  it('perubahan nilai (edit setelah disimpan) langsung menghitung ulang z & peringkat', () => {
    const before = run(T, complete, allocs, 'zscore');
    const edited = complete.map((s) => (s.team_id === 'T3' && s.judge_id === 'A' ? score('T3', 'A', 99) : s));
    const after = run(T, edited, allocs, 'zscore');
    expect(after.judgeStats.get('A')!.mean).not.toBe(before.judgeStats.get('A')!.mean);
    expect(byId(after, 'T3').avgZ).not.toBe(byId(before, 'T3').avgZ);
  });

  it('peserta dengan jumlah juri berbeda dibandingkan lewat rata-rata (bukan jumlah)', () => {
    const allocations = [...fullPanel(T, ['A']), alloc('T1', 'B'), alloc('T2', 'B')];
    const scores = [score('T1', 'A', 90), score('T2', 'A', 80), score('T3', 'A', 70), score('T1', 'B', 60), score('T2', 'B', 50)];
    const r = run(T, scores, allocations, 'raw', 3);
    expect(byId(r, 'T3').expectedJudges).toBe(1);
    expect(byId(r, 'T3').isComplete).toBe(true);
    expect(byId(r, 'T1').rawAvg).toBe(75);
    expect(r.isComplete).toBe(true);
  });
});

describe('Ranking, konversi tampilan & tie-breaker', () => {
  it('konversi tampilan (mean + z x SD kategori) tidak mengubah urutan dibanding rata-rata z', () => {
    const T = Array.from({ length: 6 }, (_, i) => team(`T${i + 1}`, i + 1));
    const allocs = fullPanel(T, ['A', 'B', 'C']);
    const vals: Record<string, number[]> = { A: [95, 40, 77, 63, 88, 70], B: [60, 61, 59, 64, 58, 62], C: [10, 90, 55, 30, 75, 45] };
    const scores = Object.entries(vals).flatMap(([j, v]) => v.map((x, i) => score(`T${i + 1}`, j, x)));
    const r = run(T, scores, allocs, 'zscore', 6);
    const byZ = [...r.rows].sort((a, b) => b.avgZ! - a.avgZ!).map((x) => x.team.id);
    const byStd = [...r.rows].sort((a, b) => b.standardized! - a.standardized!).map((x) => x.team.id);
    expect(r.rows.map((x) => x.team.id)).toEqual(byZ);
    expect(byStd).toEqual(byZ);
    // Mode z: Final Score yang tampil = nilai terstandar; mode raw: rata-rata mentah.
    expect(r.rows[0].score).toBe(r.rows[0].standardized);
  });

  it('tie-breaker resmi: nilai sama -> kriteria bobot terbesar -> selisih terkecil', () => {
    const T = [team('T1', 1), team('T2', 2), team('T3', 3)];
    const allocs = fullPanel(T, ['A', 'B']);
    const scores = [
      score('T1', 'A', 80, 'submitted', 70), score('T1', 'B', 80, 'submitted', 70), // avg 80, key 70, spread 0
      score('T2', 'A', 90, 'submitted', 80), score('T2', 'B', 70, 'submitted', 80), // avg 80, key 80
      score('T3', 'A', 85, 'submitted', 70), score('T3', 'B', 75, 'submitted', 70), // avg 80, key 70, spread 10
    ];
    const r = run(T, scores, allocs, 'raw', 3);
    expect(r.rows.map((x) => [x.team.id, x.rank])).toEqual([['T2', 1], ['T1', 2], ['T3', 3]]);
  });

  it('rata-rata yang sama secara matematis tetap seri walau beda galat floating point -> tie-breaker resmi', () => {
    // Kasus nyata SMP-01 vs SMP-35: 79 + 75.65 + 81.05 = 89.4 + 79.15 + 67.15 = 235.70
    const T = [team('T1', 1), team('T2', 2)];
    const allocs = fullPanel(T, ['A', 'B', 'C']);
    const scores = [
      score('T1', 'A', 79, 'submitted', 70), score('T1', 'B', 75.65, 'submitted', 70), score('T1', 'C', 81.05, 'submitted', 70),
      score('T2', 'A', 89.4, 'submitted', 80), score('T2', 'B', 79.15, 'submitted', 80), score('T2', 'C', 67.15, 'submitted', 80),
    ];
    const r = run(T, scores, allocs, 'raw', 2);
    expect(r.rows[0].team.id).toBe('T2'); // kriteria bobot terbesar lebih tinggi
    expect(r.rows.map((x) => x.rank)).toEqual([1, 2]);
  });

  it('seri identik di semua kriteria mendapat peringkat sama', () => {
    const T = [team('T1', 1), team('T2', 2)];
    const r = run(T, [score('T1', 'A', 80), score('T2', 'A', 80)], fullPanel(T, ['A']), 'raw');
    expect(r.rows.map((x) => x.rank)).toEqual([1, 1]);
  });

  it('skor akhir 40/60 memakai Final Score sesuai metode resmi', () => {
    expect(finalCombinedScore(80, 90)).toBe(86);
    expect(finalCombinedScore(null, 90)).toBeNull();
    expect(finalCombinedScore(80, null)).toBeNull();
  });
});
