import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Category, OnlineScore, TeamAllocation } from '../types';

const REFRESH_MS = 30_000;

type AllocLite = Pick<TeamAllocation, 'team_id' | 'judge_id' | 'category_id'>;
type ScoreLite = Pick<OnlineScore, 'team_id' | 'judge_id' | 'status'>;

interface JudgingProgressCardProps {
  categories: Category[];
  initialAllocations: AllocLite[];
  initialScores: ScoreLite[];
}

interface ProgressStat {
  done: number;
  draft: number;
  total: number;
  teamsComplete: number;
  teamsTotal: number;
}

function pct(done: number, total: number): number {
  return total ? Math.floor((done / total) * 1000) / 10 : 0;
}

/**
 * Public, score-free judging progress: share of allocated (team, judge) slots that already
 * have a submitted score. Polls Supabase so participants see it move in near real time.
 */
export const JudgingProgressCard: React.FC<JudgingProgressCardProps> = ({
  categories,
  initialAllocations,
  initialScores,
}) => {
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

  const { overall, perCat } = useMemo(() => {
    const status = new Map<string, string>();
    for (const s of scores) status.set(`${s.team_id}|${s.judge_id}`, s.status || 'submitted');

    const empty = (): ProgressStat => ({ done: 0, draft: 0, total: 0, teamsComplete: 0, teamsTotal: 0 });
    const byCat = new Map<string, ProgressStat>();
    const teamSlots = new Map<string, { cat: string; total: number; done: number }>();
    const all = empty();

    for (const a of allocations) {
      const st = status.get(`${a.team_id}|${a.judge_id}`);
      const c = byCat.get(a.category_id) || empty();
      c.total += 1;
      all.total += 1;
      if (st === 'submitted') {
        c.done += 1;
        all.done += 1;
      } else if (st === 'draft') {
        c.draft += 1;
        all.draft += 1;
      }
      byCat.set(a.category_id, c);

      const t = teamSlots.get(a.team_id) || { cat: a.category_id, total: 0, done: 0 };
      t.total += 1;
      if (st === 'submitted') t.done += 1;
      teamSlots.set(a.team_id, t);
    }

    for (const t of teamSlots.values()) {
      const c = byCat.get(t.cat);
      if (!c) continue;
      c.teamsTotal += 1;
      all.teamsTotal += 1;
      if (t.done >= t.total) {
        c.teamsComplete += 1;
        all.teamsComplete += 1;
      }
    }

    const perCat = categories
      .filter((c) => c.mode === 'online' && byCat.has(c.id))
      .map((c) => ({ cat: c, stat: byCat.get(c.id)! }));
    return { overall: all, perCat };
  }, [allocations, scores, categories]);

  if (overall.total === 0) return null;

  const overallPct = pct(overall.done, overall.total);
  const timeText = updatedAt.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Jakarta',
  });

  return (
    <div className="mt-6 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 text-left">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
          <Activity className="h-3.5 w-3.5 text-[#F39200]" />
          Progres Penjurian (Real-Time)
        </p>
        <span className="inline-flex items-center gap-1 text-[10px] text-neutral-400">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
          </span>
          Live
        </span>
      </div>

      <div className="mt-3 flex items-end justify-between">
        <p className="font-mono text-3xl font-extrabold tabular-nums text-[#0B1F33]">
          {overallPct.toFixed(1)}%
        </p>
        <p className="pb-1 text-right text-[11px] text-neutral-500">
          {overall.done} / {overall.total} penilaian selesai
        </p>
      </div>
      <div
        className="mt-2 h-3 overflow-hidden rounded-full bg-neutral-200"
        role="progressbar"
        aria-valuenow={overallPct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progres penjurian keseluruhan"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#0B1F33] to-[#F39200] transition-all duration-700"
          style={{ width: `${overallPct}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-neutral-500">
        {overall.teamsComplete} / {overall.teamsTotal} tim sudah lengkap dinilai seluruh juri
        {overall.draft > 0 ? ` · ${overall.draft} penilaian sedang berjalan` : ''}
      </p>

      <div className="mt-4 space-y-2.5">
        {perCat.map(({ cat, stat }) => {
          const p = pct(stat.done, stat.total);
          return (
            <div key={cat.id}>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-neutral-700">{cat.name}</span>
                <span className="font-mono tabular-nums text-neutral-500">
                  {p.toFixed(1)}% · {stat.teamsComplete}/{stat.teamsTotal} tim lengkap
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-200">
                <div
                  className="h-full rounded-full bg-[#0B1F33] transition-all duration-700"
                  style={{ width: `${p}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-3 text-[10px] text-neutral-400">
        <span>Diperbarui otomatis tiap 30 detik · terakhir {timeText} WIB</span>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
          Muat ulang
        </button>
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-neutral-400">
        Persentase dihitung dari penilaian juri yang sudah dikirim (final). Skor dan peringkat tetap
        dirahasiakan hingga pengumuman resmi.
      </p>
    </div>
  );
};
