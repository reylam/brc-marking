import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Lock,
  LogIn,
  Medal,
  Search,
  Share2,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import { JudgingProgressCard } from './JudgingProgressCard';
import { getCalibrationLabel, getRubric } from '../lib/rubrics';
import { assignRanks, keyCriterionOf, onlySubmitted, round2 } from '../lib/scoring';
import type { Category, Judge, OnlineScore, PortalSettings, Team, TeamAllocation } from '../types';

interface PublicLeaderboardViewProps {
  categories: Category[];
  judges: Judge[];
  teams: Team[];
  onlineScores: OnlineScore[];
  allocations: TeamAllocation[];
  settings: PortalSettings;
  onGoLogin: () => void;
}

interface PublicRow {
  team: Team;
  avgScore: number | null;
  weighted40: number | null;
  score: number | null;
  keyAvg: number | null;
  spread: number | null;
  rank: number | null;
  isFinalist: boolean;
  isDisq: boolean;
  judgeCount: number;
  assignedJudges: Judge[];
  judgeBreakdown: { judgeName: string; score: number | null }[];
  avgCriteria: Record<string, number>;
  feedbacks: string[];
}

export const PublicLeaderboardView: React.FC<PublicLeaderboardViewProps> = ({
  categories,
  judges,
  teams,
  onlineScores,
  allocations,
  settings,
  onGoLogin,
}) => {
  const onlineCats = useMemo(() => categories.filter((c) => c.mode === 'online'), [categories]);
  const [activeCatId, setActiveCatId] = useState(onlineCats[0]?.id || 'ci-sd');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'finalist' | 'non-finalist'>('all');
  const [modalTeamId, setModalTeamId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const activeCat = onlineCats.find((c) => c.id === activeCatId) || onlineCats[0];
  const rubric = activeCat ? getRubric(activeCat.rubric_type) : [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalTeamId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const allRows = useMemo<PublicRow[]>(() => {
    if (!activeCat) return [];
    const catTeams = teams.filter((t) => t.category_id === activeCat.id);
    const judgeMap = new Map(judges.map((j) => [j.id, j]));

    const scoresByTeam = new Map<string, OnlineScore[]>();
    for (const s of onlineScores) {
      if (s.category_id === activeCat.id) {
        const arr = scoresByTeam.get(s.team_id) || [];
        arr.push(s);
        scoresByTeam.set(s.team_id, arr);
      }
    }

    const allocsByTeam = new Map<string, Judge[]>();
    for (const a of allocations) {
      if (a.category_id === activeCat.id) {
        const j = judgeMap.get(a.judge_id);
        if (j) {
          const arr = allocsByTeam.get(a.team_id) || [];
          arr.push(j);
          allocsByTeam.set(a.team_id, arr);
        }
      }
    }

    const rows: PublicRow[] = catTeams.map((team) => {
      const list = onlySubmitted(scoresByTeam.get(team.id) || []);
      const assignedJudges = allocsByTeam.get(team.id) || [];
      const isDisq = Boolean(team.is_disqualified);
      const totals: number[] = [];
      const criteriaSums: Record<string, number> = {};
      const criteriaCounts: Record<string, number> = {};
      const feedbacks: string[] = [];

      for (const s of list) {
        totals.push(Number(s.total_score));
        if (s.feedback && s.feedback.trim()) feedbacks.push(s.feedback.trim());
        for (const c of rubric) {
          const v = Number(s.criteria_scores?.[c.key]);
          if (Number.isFinite(v)) {
            criteriaSums[c.key] = (criteriaSums[c.key] || 0) + v;
            criteriaCounts[c.key] = (criteriaCounts[c.key] || 0) + 1;
          }
        }
      }

      const avgScore =
        totals.length > 0
          ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 100) / 100
          : null;
      const weighted40 = avgScore !== null ? Math.round(avgScore * 0.4 * 100) / 100 : null;
      const avgCriteria: Record<string, number> = {};
      for (const c of rubric) {
        if (criteriaCounts[c.key]) {
          avgCriteria[c.key] = Math.round((criteriaSums[c.key] / criteriaCounts[c.key]) * 10) / 10;
        }
      }

      const judgeBreakdown = assignedJudges.map((j) => {
        const found = list.find((s) => s.judge_id === j.id);
        return {
          judgeName: j.name,
          score: found ? Number(found.total_score) : null,
        };
      });

      const keyCrit = keyCriterionOf(activeCat.rubric_type);
      const spread = totals.length >= 2 ? round2(Math.max(...totals) - Math.min(...totals)) : null;

      return {
        team,
        avgScore,
        weighted40,
        score: avgScore,
        keyAvg: avgCriteria[keyCrit] ?? null,
        spread,
        rank: null,
        isFinalist: false,
        isDisq,
        judgeCount: list.length,
        assignedJudges,
        judgeBreakdown,
        avgCriteria,
        feedbacks,
      };
    });

    assignRanks(rows.filter((r) => r.avgScore !== null && !r.isDisq));
    for (const r of rows) {
      r.isFinalist = !r.isDisq && r.rank !== null && r.rank <= activeCat.finalist_quota;
    }

    return rows.sort((a, b) => {
      if (a.isDisq !== b.isDisq) return a.isDisq ? 1 : -1;
      if (a.rank !== null && b.rank !== null) return a.rank - b.rank || a.team.sort_order - b.team.sort_order;
      if (a.rank !== null) return -1;
      if (b.rank !== null) return 1;
      return a.team.sort_order - b.team.sort_order;
    });
  }, [activeCat, teams, judges, onlineScores, allocations, rubric]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((r) => {
      if (filterStatus === 'finalist' && !r.isFinalist) return false;
      if (filterStatus === 'non-finalist' && r.isFinalist) return false;
      if (!q) return true;
      return (
        r.team.team_code.toLowerCase().includes(q) ||
        r.team.team_name.toLowerCase().includes(q) ||
        r.team.institution.toLowerCase().includes(q) ||
        (r.team.group_name || '').toLowerCase().includes(q)
      );
    });
  }, [allRows, search, filterStatus]);

  const modalRow = allRows.find((r) => r.team.id === modalTeamId) || null;
  const scoredCount = allRows.filter((r) => r.avgScore !== null).length;
  const finalistCount = allRows.filter((r) => r.isFinalist).length;
  const cutoffRow = allRows.filter((r) => r.isFinalist).slice(-1)[0];

  const rank1 = allRows.find((r) => r.rank === 1) || null;
  const rank2 = allRows.find((r) => r.rank === 2) || null;
  const rank3 = allRows.find((r) => r.rank === 3) || null;

  const handleCopyShareLink = () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#leaderboard`;
    navigator.clipboard?.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  if (!activeCat) return null;

  if (!settings.results_published) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] text-neutral-900 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <img
                src={logoImg}
                alt="BRC 2026"
                className="h-9 w-9 rounded-md object-cover border border-neutral-200"
              />
              <div>
                <p className="text-sm font-semibold leading-tight text-neutral-900">
                  Leaderboard BRC 2026
                </p>
                <p className="text-[11px] text-neutral-500">
                  Maker Innovation Space, BINUS University
                </p>
              </div>
            </div>
            <button
              onClick={onGoLogin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#14304d]"
            >
              <LogIn className="h-3.5 w-3.5" />
              Masuk Portal
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-lg rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-neutral-900">
              Leaderboard Belum Dipublikasikan
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-neutral-500">
              Penjurian babak penyisihan sedang berlangsung. Peringkat dan skor finalis saat ini
              disembunyikan oleh panitia hingga pengumuman resmi dibuka.
            </p>
            <JudgingProgressCard
              categories={categories}
              initialAllocations={allocations}
              initialScores={onlineScores}
            />
            <button
              onClick={onGoLogin}
              className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#14304d]"
            >
              <LogIn className="h-3.5 w-3.5" />
              Kembali ke Halaman Login
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-9 w-9 rounded-md object-cover border border-neutral-200"
            />
            <div>
              <p className="text-sm font-semibold leading-tight text-neutral-900">
                Leaderboard BRC 2026
              </p>
              <p className="text-[11px] text-neutral-500">
                Maker Innovation Space, BINUS University
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyShareLink}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50 hover:text-neutral-900"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
              {copiedLink ? 'Tersalin' : 'Bagikan'}
            </button>
            <button
              onClick={onGoLogin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#14304d]"
            >
              <LogIn className="h-3.5 w-3.5" />
              Masuk Portal
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Category Switcher + Status Pill */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {onlineCats.map((cat) => {
              const cnt = teams.filter((t) => t.category_id === cat.id).length;
              const active = cat.id === activeCat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => {
                    setActiveCatId(cat.id);
                    setSearch('');
                    setFilterStatus('all');
                    setModalTeamId(null);
                  }}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#0B1F33] text-white shadow-xs'
                      : 'border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300 hover:text-neutral-900'
                  }`}
                >
                  <span>{cat.short_name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-neutral-100 text-neutral-500'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
              settings.results_published
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50/70 text-amber-900'
            }`}
          >
            {settings.results_published ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>Hasil Resmi Finalis Top {activeCat.finalist_quota}</span>
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5 text-amber-700" />
                <span>Penjurian s.d. 5 Des 15.00 · Pengumuman 20.00 WIB</span>
              </>
            )}
          </div>
        </div>

        {/* PLAYFUL CHAMPIONSHIP PODIUM 2 - 1 - 3 */}
        <section className="relative overflow-hidden rounded-2xl border border-neutral-200 bg-white px-5 pt-7 pb-6 shadow-xs">
          <div className="flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B1F33]/5 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0B1F33]">
              <Sparkles className="h-3.5 w-3.5 text-[#F39200]" />
              Podium Sementara · {activeCat.name}
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900">
              Peringkat Babak Penyisihan
            </h1>
            <p className="mt-1 text-xs text-neutral-500">
              Klik nama tim mana saja untuk melihat rincian nilai per kriteria &amp; panel 3 dewan juri.
            </p>
          </div>

          {/* 3-Step Stepped Podium */}
          <div className="mx-auto mt-8 grid max-w-4xl grid-cols-1 items-end gap-4 md:grid-cols-3">
            {/* 2ND PLACE (Left) */}
            <div className="order-2 md:order-1">
              <button
                type="button"
                disabled={!rank2}
                onClick={() => rank2 && setModalTeamId(rank2.team.id)}
                className={`group flex w-full flex-col items-center rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-5 text-center transition ${
                  rank2 ? 'cursor-pointer hover:-translate-y-1 hover:border-slate-300 hover:shadow-md' : 'opacity-75 cursor-default'
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-200/80 text-slate-700 ring-4 ring-slate-100">
                  <Medal className="h-5 w-5" />
                </div>
                <span className="mt-2.5 rounded-full bg-slate-200 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-slate-700">
                  2ND PLACE
                </span>
                <p className="mt-2.5 line-clamp-1 text-sm font-bold text-neutral-900 group-hover:text-[#0B1F33]">
                  {rank2 ? rank2.team.team_name : 'Menunggu Penilaian'}
                </p>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-neutral-500">
                  {rank2 ? `${rank2.team.team_code} · ${rank2.team.institution}` : 'Posisi Juara 2'}
                </p>
                <div className="mt-3 w-full rounded-xl bg-slate-100/90 py-2">
                  <p className="font-mono text-2xl font-bold text-slate-800 tabular-nums">
                    {rank2?.avgScore !== null && rank2?.avgScore !== undefined
                      ? rank2.avgScore.toFixed(2)
                      : '--.--'}
                  </p>
                </div>
              </button>
              <div className="hidden md:flex h-10 items-center justify-center rounded-b-xl bg-slate-200/70 font-mono text-lg font-extrabold text-slate-600">
                2
              </div>
            </div>

            {/* 1ST PLACE (Center, Tallest!) */}
            <div className="order-1 md:order-2">
              <button
                type="button"
                disabled={!rank1}
                onClick={() => rank1 && setModalTeamId(rank1.team.id)}
                className={`group relative flex w-full flex-col items-center rounded-2xl border-2 border-amber-300 bg-gradient-to-b from-amber-50/90 via-white to-white p-6 text-center shadow-sm transition ${
                  rank1 ? 'cursor-pointer hover:-translate-y-1.5 hover:shadow-lg' : 'opacity-85 cursor-default'
                }`}
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-400 text-amber-950 ring-4 ring-amber-100 shadow-xs">
                  <Crown className="h-7 w-7" />
                </div>
                <span className="mt-3 rounded-full bg-amber-100 px-3 py-0.5 font-mono text-[11px] font-bold tracking-wider text-amber-900">
                  1ST PLACE
                </span>
                <p className="mt-2.5 line-clamp-1 text-base font-extrabold text-neutral-900 group-hover:text-[#0B1F33]">
                  {rank1 ? rank1.team.team_name : 'Menunggu Penilaian'}
                </p>
                <p className="mt-0.5 line-clamp-1 text-xs text-neutral-500">
                  {rank1 ? `${rank1.team.team_code} · ${rank1.team.institution}` : 'Posisi Juara 1'}
                </p>
                <div className="mt-4 w-full rounded-xl bg-[#0B1F33] py-2.5 text-white">
                  <p className="font-mono text-3xl font-extrabold tabular-nums">
                    {rank1?.avgScore !== null && rank1?.avgScore !== undefined
                      ? rank1.avgScore.toFixed(2)
                      : '--.--'}
                  </p>
                  <p className="text-[10px] font-medium text-amber-300">SKOR TERTINGGI</p>
                </div>
              </button>
              <div className="hidden md:flex h-16 items-center justify-center rounded-b-xl bg-amber-300/70 font-mono text-2xl font-extrabold text-amber-950">
                1
              </div>
            </div>

            {/* 3RD PLACE (Right) */}
            <div className="order-3">
              <button
                type="button"
                disabled={!rank3}
                onClick={() => rank3 && setModalTeamId(rank3.team.id)}
                className={`group flex w-full flex-col items-center rounded-2xl border border-orange-200 bg-gradient-to-b from-orange-50/70 to-white p-5 text-center transition ${
                  rank3 ? 'cursor-pointer hover:-translate-y-1 hover:border-orange-300 hover:shadow-md' : 'opacity-75 cursor-default'
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-200/80 text-orange-800 ring-4 ring-orange-100">
                  <Trophy className="h-5 w-5" />
                </div>
                <span className="mt-2.5 rounded-full bg-orange-100 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-orange-800">
                  3RD PLACE
                </span>
                <p className="mt-2.5 line-clamp-1 text-sm font-bold text-neutral-900 group-hover:text-[#0B1F33]">
                  {rank3 ? rank3.team.team_name : 'Menunggu Penilaian'}
                </p>
                <p className="mt-0.5 line-clamp-1 text-[11px] text-neutral-500">
                  {rank3 ? `${rank3.team.team_code} · ${rank3.team.institution}` : 'Posisi Juara 3'}
                </p>
                <div className="mt-3 w-full rounded-xl bg-orange-50 py-2">
                  <p className="font-mono text-2xl font-bold text-orange-900 tabular-nums">
                    {rank3?.avgScore !== null && rank3?.avgScore !== undefined
                      ? rank3.avgScore.toFixed(2)
                      : '--.--'}
                  </p>
                </div>
              </button>
              <div className="hidden md:flex h-8 items-center justify-center rounded-b-xl bg-orange-200/70 font-mono text-base font-extrabold text-orange-900">
                3
              </div>
            </div>
          </div>

          {/* Compact Metric Footer Strip inside Podium Card */}
          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-neutral-100 pt-4 text-center sm:grid-cols-4">
            <div>
              <p className="text-[11px] text-neutral-400">Total Peserta</p>
              <p className="font-mono text-base font-bold text-neutral-900">{allRows.length} Tim</p>
            </div>
            <div>
              <p className="text-[11px] text-neutral-400">Sudah Dinilai</p>
              <p className="font-mono text-base font-bold text-[#0B1F33]">
                {scoredCount} / {allRows.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-neutral-400">Kuota Finalis</p>
              <p className="font-mono text-base font-bold text-emerald-700">
                Top {Math.min(activeCat.finalist_quota, allRows.length)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-neutral-400">Skor Batas Lolos</p>
              <p className="font-mono text-base font-bold text-neutral-900">
                {cutoffRow?.avgScore !== null && cutoffRow?.avgScore !== undefined
                  ? cutoffRow.avgScore.toFixed(2)
                  : '-'}
              </p>
            </div>
          </div>
        </section>

        {/* FULL-WIDTH ALL-TEAMS STANDINGS TABLE */}
        <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-neutral-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama tim, kode tim, grup, atau sekolah..."
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-xs focus:border-[#0B1F33] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `Semua Tim (${allRows.length})`],
                  ['finalist', `Lolos Final (${finalistCount})`],
                  ['non-finalist', `Di Luar Top ${activeCat.finalist_quota}`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setFilterStatus(k)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    filterStatus === k
                      ? 'bg-[#0B1F33] text-white'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  <th className="px-4 py-3 text-center w-16">Rank</th>
                  <th className="px-3 py-3 w-20">Grup</th>
                  <th className="px-3 py-3">Tim &amp; Asal Sekolah / Instansi</th>
                  <th className="px-3 py-3 text-right w-36">Nilai Penyisihan</th>
                  <th className="hidden sm:table-cell px-3 py-3 text-right w-24">Bobot 40%</th>
                  <th className="px-4 py-3 text-right w-36">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-xs text-neutral-400">
                      Tidak ada tim yang cocok dengan pencarian Anda.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => {
                    const prev = idx > 0 ? filteredRows[idx - 1] : null;
                    const showCutoff =
                      filterStatus === 'all' && !search.trim() && prev?.isFinalist && !row.isFinalist;

                    return (
                      <React.Fragment key={row.team.id}>
                        {showCutoff && (
                          <tr className="bg-emerald-50">
                            <td
                              colSpan={6}
                              className="px-4 py-2 text-center font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800"
                            >
                              Batas Kuota {activeCat.finalist_quota} Besar Lolos ke Babak Final Luring
                            </td>
                          </tr>
                        )}
                        <tr
                          onClick={() => setModalTeamId(row.team.id)}
                          className="group cursor-pointer transition hover:bg-[#0B1F33]/[0.03]"
                        >
                          <td className="px-4 py-3 text-center">
                            {row.rank ? (
                              <span
                                className={`inline-flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-bold ${
                                  row.rank === 1
                                    ? 'bg-amber-400 text-amber-950'
                                    : row.rank === 2
                                    ? 'bg-slate-200 text-slate-800'
                                    : row.rank === 3
                                    ? 'bg-orange-200 text-orange-900'
                                    : row.isFinalist
                                    ? 'bg-[#0B1F33]/10 text-[#0B1F33]'
                                    : 'text-neutral-500'
                                }`}
                              >
                                {row.rank}
                              </span>
                            ) : (
                              <span className="font-mono text-neutral-300">-</span>
                            )}
                          </td>

                          <td className="px-3 py-3">
                            <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-neutral-600">
                              {row.team.group_name || 'Grup 1'}
                            </span>
                          </td>

                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-neutral-400">
                                {row.team.team_code}
                              </span>
                              <span className="text-sm font-semibold text-neutral-900 group-hover:text-[#0B1F33] group-hover:underline">
                                {row.team.team_name}
                              </span>
                              <ChevronRight className="h-3.5 w-3.5 text-neutral-300 transition group-hover:translate-x-0.5 group-hover:text-[#0B1F33]" />
                            </div>
                            <p className="mt-0.5 text-[11px] text-neutral-500">
                              {row.team.institution}
                            </p>
                          </td>

                          <td className="px-3 py-3 text-right">
                            {row.avgScore !== null ? (
                              <div className="inline-flex flex-col items-end">
                                <span className="font-mono text-sm font-bold text-neutral-900 tabular-nums">
                                  {row.avgScore.toFixed(2)}
                                </span>
                                <div className="mt-1 h-1.5 w-20 overflow-hidden rounded-full bg-neutral-100">
                                  <div
                                    className={`h-full rounded-full ${
                                      row.rank === 1
                                        ? 'bg-amber-400'
                                        : row.isFinalist
                                        ? 'bg-[#0B1F33]'
                                        : 'bg-neutral-400'
                                    }`}
                                    style={{ width: `${Math.min(100, row.avgScore)}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="font-mono text-neutral-300">-</span>
                            )}
                          </td>

                          <td className="hidden sm:table-cell px-3 py-3 text-right font-mono text-neutral-600 tabular-nums">
                            {row.weighted40 !== null ? row.weighted40.toFixed(2) : '-'}
                          </td>

                          <td className="px-4 py-3 text-right">
                            {row.isDisq ? (
                              <span className="inline-block rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                                Diskualifikasi
                              </span>
                            ) : row.isFinalist ? (
                              <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Lolos Final
                              </span>
                            ) : row.avgScore !== null ? (
                              <span className="inline-block rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-500">
                                Belum Lolos
                              </span>
                            ) : (
                              <span className="text-[11px] text-neutral-400">Menunggu Nilai</span>
                            )}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* CLICK-TO-OPEN TEAM SCORE BREAKDOWN MODAL */}
      {modalRow && (
        <div
          onClick={() => setModalTeamId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/50 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-6 py-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#0B1F33] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    {modalRow.team.team_code}
                  </span>
                  <span className="rounded-md bg-neutral-100 px-2 py-0.5 font-mono text-[11px] font-medium text-neutral-600">
                    {modalRow.team.group_name || 'Grup 1'}
                  </span>
                  {modalRow.rank && (
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-900">
                      Peringkat #{modalRow.rank}
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-lg font-bold text-neutral-900">
                  {modalRow.team.team_name}
                </h2>
                <p className="text-xs text-neutral-500">{modalRow.team.institution}</p>
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-neutral-500">
                  <Users className="h-3.5 w-3.5 text-neutral-400" />
                  {[modalRow.team.leader_name, modalRow.team.member_1, modalRow.team.member_2]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
              <button
                onClick={() => setModalTeamId(null)}
                className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-5 p-6">
              {/* Big Score Summary */}
              <div className="grid grid-cols-3 gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-center">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                    Nilai Total
                  </p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-[#0B1F33] tabular-nums">
                    {modalRow.avgScore !== null ? modalRow.avgScore.toFixed(2) : '-'}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {modalRow.avgScore !== null
                      ? getCalibrationLabel(modalRow.avgScore)
                      : 'Belum dinilai'}
                  </p>
                </div>
                <div className="border-x border-neutral-200">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                    Bobot 40%
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-neutral-900 tabular-nums">
                    {modalRow.weighted40 !== null ? modalRow.weighted40.toFixed(2) : '-'}
                  </p>
                  <p className="text-[11px] text-neutral-500">Kontribusi Final</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                    Status
                  </p>
                  <p
                    className={`mt-2 text-xs font-bold ${
                      modalRow.isDisq
                        ? 'text-red-700'
                        : modalRow.isFinalist
                        ? 'text-emerald-700'
                        : 'text-neutral-600'
                    }`}
                  >
                    {modalRow.isDisq
                      ? 'Diskualifikasi'
                      : modalRow.isFinalist
                      ? 'LOLOS FINAL'
                      : modalRow.avgScore !== null
                      ? 'Belum Lolos'
                      : 'Menunggu Nilai'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-neutral-400">
                    {modalRow.judgeCount}/{modalRow.assignedJudges.length || 3} Juri
                  </p>
                </div>
              </div>

              {/* 3-Judge Panel Breakdown */}
              <div>
                <p className="text-xs font-semibold text-neutral-800">
                  Panel Dewan Juri ({modalRow.team.group_name || 'Grup 1'})
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {modalRow.judgeBreakdown.map((jb, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-xs"
                    >
                      <p className="truncate font-medium text-neutral-700" title={jb.judgeName}>
                        {jb.judgeName}
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-[#0B1F33]">
                        {jb.score !== null ? jb.score.toFixed(2) : 'Belum'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Rubric Criteria Breakdown */}
              <div>
                <p className="text-xs font-semibold text-neutral-800">
                  Rincian Rata-Rata Nilai per Kriteria Rubrik
                </p>
                <div className="mt-3 space-y-2.5">
                  {rubric.map((item) => {
                    const val = modalRow.avgCriteria[item.key];
                    const hasVal = val !== undefined;
                    return (
                      <div key={item.key}>
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-neutral-700">
                            <span className="font-mono text-[10px] text-neutral-400 mr-1.5">
                              {item.code}
                            </span>
                            {item.label}{' '}
                            <span className="font-mono text-[10px] text-neutral-400">
                              ({item.weightLabel})
                            </span>
                          </span>
                          <span className="font-mono font-bold text-neutral-900 tabular-nums">
                            {hasVal ? val.toFixed(1) : '-'}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
                          <div
                            className="h-full rounded-full bg-[#0B1F33] transition-all"
                            style={{ width: hasVal ? `${Math.min(100, val)}%` : '0%' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {settings.results_published && modalRow.feedbacks.length > 0 && (
                <div className="border-t border-neutral-100 pt-4">
                  <p className="text-xs font-semibold text-neutral-800">Catatan Dewan Juri</p>
                  <ul className="mt-2 space-y-1.5">
                    {modalRow.feedbacks.map((fb, i) => (
                      <li
                        key={i}
                        className="rounded-lg bg-neutral-50 px-3 py-2 text-xs leading-relaxed text-neutral-600"
                      >
                        {fb}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
