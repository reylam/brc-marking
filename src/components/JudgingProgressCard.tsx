import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CircleDashed, Clock, RefreshCw, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Category, OnlineScore, Team, TeamAllocation } from '../types';

const REFRESH_MS = 30_000;

type AllocLite = Pick<TeamAllocation, 'team_id' | 'judge_id' | 'category_id'>;
type ScoreLite = Pick<OnlineScore, 'team_id' | 'judge_id' | 'status'>;
type JudgingStatus = 'sudah' | 'draf' | 'belum';

interface JudgingProgressCardProps {
  categories: Category[];
  teams: Team[];
  initialAllocations: AllocLite[];
  initialScores: ScoreLite[];
}

const STATUS_META: Record<JudgingStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  sudah: {
    label: 'Sudah Dinilai',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />,
  },
  draf: {
    label: 'Draf',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: <Clock className="h-3.5 w-3.5 text-amber-600" />,
  },
  belum: {
    label: 'Belum Dinilai',
    cls: 'border-neutral-200 bg-neutral-50 text-neutral-500',
    icon: <CircleDashed className="h-3.5 w-3.5 text-neutral-400" />,
  },
};

/**
 * Public, score-free judging status board shown while the leaderboard is hidden:
 * every team with Sudah / Draf / Belum dinilai. Polls Supabase for near real-time updates.
 */
export const JudgingProgressCard: React.FC<JudgingProgressCardProps> = ({
  categories,
  teams,
  initialAllocations,
  initialScores,
}) => {
  const onlineCats = useMemo(() => categories.filter((c) => c.mode === 'online'), [categories]);
  const [activeCatId, setActiveCatId] = useState(onlineCats[0]?.id || 'ci-sd');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | JudgingStatus>('all');
  const [allocations, setAllocations] = useState<AllocLite[]>(initialAllocations);
  const [scores, setScores] = useState<ScoreLite[]>(initialScores);
  const [updatedAt, setUpdatedAt] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [allocRes, scoreRes] = await Promise.all([
        supabase.from('team_allocations').select('team_id,judge_id,category_id'),
        supabase.from('online_scores').select('team_id,judge_id,status'),
      ]);
      if (!allocRes.error && allocRes.data) setAllocations(allocRes.data as AllocLite[]);
      if (!scoreRes.error && scoreRes.data) setScores(scoreRes.data as ScoreLite[]);
      if (!allocRes.error && !scoreRes.error) setUpdatedAt(new Date());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  // team_id -> { total allocated judges, submitted, draft }
  const teamProgress = useMemo(() => {
    const status = new Map<string, string>();
    for (const s of scores) status.set(`${s.team_id}|${s.judge_id}`, s.status || 'submitted');
    const m = new Map<string, { total: number; done: number; draft: number }>();
    for (const a of allocations) {
      const p = m.get(a.team_id) || { total: 0, done: 0, draft: 0 };
      const st = status.get(`${a.team_id}|${a.judge_id}`);
      p.total += 1;
      if (st === 'submitted') p.done += 1;
      else if (st === 'draft') p.draft += 1;
      m.set(a.team_id, p);
    }
    return m;
  }, [allocations, scores]);

  const statusOf = useCallback(
    (teamId: string): JudgingStatus => {
      const p = teamProgress.get(teamId);
      if (!p || p.total === 0) return 'belum';
      if (p.done >= p.total) return 'sudah';
      if (p.done > 0 || p.draft > 0) return 'draf';
      return 'belum';
    },
    [teamProgress]
  );

  const activeCat = onlineCats.find((c) => c.id === activeCatId) || onlineCats[0];

  const catTeams = useMemo(
    () =>
      teams
        .filter((t) => t.category_id === activeCat?.id && !t.is_disqualified && teamProgress.has(t.id))
        .sort((a, b) => a.sort_order - b.sort_order),
    [teams, activeCat, teamProgress]
  );

  const counts = useMemo(() => {
    const c = { sudah: 0, draf: 0, belum: 0 };
    for (const t of catTeams) c[statusOf(t.id)] += 1;
    return c;
  }, [catTeams, statusOf]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catTeams.filter((t) => {
      if (filter !== 'all' && statusOf(t.id) !== filter) return false;
      if (!q) return true;
      return (
        t.team_code.toLowerCase().includes(q) ||
        t.team_name.toLowerCase().includes(q) ||
        t.institution.toLowerCase().includes(q)
      );
    });
  }, [catTeams, search, filter, statusOf]);

  if (!activeCat) return null;

  const timeText = updatedAt.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Jakarta',
  });

  return (
    <div className="space-y-4">
      {/* Category Switcher */}
      <div className="flex flex-wrap gap-1.5">
        {onlineCats.map((cat) => {
          const cnt = teams.filter(
            (t) => t.category_id === cat.id && !t.is_disqualified && teamProgress.has(t.id)
          ).length;
          const active = cat.id === activeCat.id;
          return (
            <button
              key={cat.id}
              onClick={() => {
                setActiveCatId(cat.id);
                setSearch('');
                setFilter('all');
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

      <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xs">
        {/* Summary + filters */}
        <div className="flex flex-col gap-3 border-b border-neutral-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `Semua (${catTeams.length})`],
                ['sudah', `Sudah (${counts.sudah})`],
                ['draf', `Draf (${counts.draf})`],
                ['belum', `Belum (${counts.belum})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition ${
                  filter === key
                    ? 'bg-[#0B1F33] text-white'
                    : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode, nama tim, atau sekolah..."
              className="w-full rounded-lg border border-neutral-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-[#0B1F33]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                <th className="px-4 py-2.5">Kode</th>
                <th className="px-4 py-2.5">Nama Tim</th>
                <th className="hidden px-4 py-2.5 sm:table-cell">Asal Sekolah / Instansi</th>
                <th className="px-4 py-2.5 text-right">Status Penilaian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((t) => {
                const st = statusOf(t.id);
                const meta = STATUS_META[st];
                return (
                  <tr key={t.id} className="hover:bg-neutral-50/70">
                    <td className="px-4 py-2.5 font-mono text-neutral-500">{t.team_code}</td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-neutral-900">{t.team_name}</p>
                      <p className="text-[11px] text-neutral-400 sm:hidden">{t.institution}</p>
                    </td>
                    <td className="hidden px-4 py-2.5 text-neutral-500 sm:table-cell">{t.institution}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${meta.cls}`}
                      >
                        {meta.icon}
                        {meta.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-neutral-400">
                    Tidak ada tim yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-1 border-t border-neutral-100 px-4 py-3 text-[10px] text-neutral-400 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Sudah = seluruh juri selesai menilai · Draf = penilaian sedang berjalan · Belum = belum ada
            penilaian. Skor &amp; peringkat dirahasiakan hingga pengumuman resmi.
          </span>
          <span className="inline-flex shrink-0 items-center gap-2">
            Diperbarui otomatis · {timeText} WIB
            <button
              type="button"
              onClick={refresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
              Muat ulang
            </button>
          </span>
        </div>
      </section>
    </div>
  );
};
