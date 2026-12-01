import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  LayoutGrid,
  LogOut,
  Save,
  Search,
  Swords,
  Users,
} from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import { downloadCsv, GROUP_PANEL_DEFINITIONS } from '../lib/rubrics';
import type {
  ArenaResult,
  Category,
  Judge,
  OnlineScore,
  PortalAccount,
  PortalSettings,
  Team,
  TeamAllocation,
} from '../types';
import { ArenaConsole } from './ArenaConsole';

interface AdminPortalProps {
  account: PortalAccount;
  categories: Category[];
  accounts: PortalAccount[];
  judges: Judge[];
  teams: Team[];
  onlineScores: OnlineScore[];
  arenaResults: ArenaResult[];
  allocations: TeamAllocation[];
  settings: PortalSettings;
  onSaveFinalScore: (teamId: string, finalScore: number | null) => Promise<void>;
  onSaveLinks: (teamId: string, docUrl: string, videoUrl: string) => Promise<void>;
  onSaveArena: (result: ArenaResult) => Promise<void>;
  onReassignGroup: (
    teamId: string,
    categoryId: string,
    groupName: string,
    panelJudgeIds: string[],
    assignedDay: number
  ) => Promise<void>;
  onToggleSetting: (key: 'results_published' | 'submission_open', nextVal: boolean) => Promise<void>;
  onLogout: () => void;
}

type AdminSection = 'overview' | 'allocations' | 'rekap' | 'files' | 'arena' | 'accounts';

export const AdminPortal: React.FC<AdminPortalProps> = ({
  account,
  categories,
  accounts,
  judges,
  teams,
  onlineScores,
  arenaResults,
  allocations,
  settings,
  onSaveFinalScore,
  onSaveLinks,
  onSaveArena,
  onReassignGroup,
  onToggleSetting,
  onLogout,
}) => {
  const [section, setSection] = useState<AdminSection>('overview');
  const onlineCats = useMemo(() => categories.filter((c) => c.mode === 'online'), [categories]);
  const arenaCats = useMemo(() => categories.filter((c) => c.mode === 'arena'), [categories]);

  const [allocCatId, setAllocCatId] = useState(onlineCats[0]?.id || 'ci-sd');
  const [allocSearch, setAllocSearch] = useState('');
  const [savingAllocTeam, setSavingAllocTeam] = useState<string | null>(null);

  const [rekapCatId, setRekapCatId] = useState(onlineCats[0]?.id || 'ci-sd');
  const [rekapSearch, setRekapSearch] = useState('');
  const [rekapFilter, setRekapFilter] = useState<'all' | 'top10' | 'calibrate'>('all');
  const [scoreMode, setScoreMode] = useState<'raw' | 'zscore'>('raw');
  const [finalDrafts, setFinalDrafts] = useState<Record<string, string>>({});

  const [filesCatId, setFilesCatId] = useState(onlineCats[0]?.id || 'ci-sd');
  const [filesSearch, setFilesSearch] = useState('');
  const [linkDrafts, setLinkDrafts] = useState<Record<string, { doc_url: string; video_url: string }>>({});
  const [savingTeamId, setSavingTeamId] = useState<string | null>(null);

  const [teamLookup, setTeamLookup] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const onlineTeams = useMemo(
    () => teams.filter((t) => onlineCats.some((c) => c.id === t.category_id)),
    [teams, onlineCats]
  );
  const arenaTeams = useMemo(
    () => teams.filter((t) => arenaCats.some((c) => c.id === t.category_id)),
    [teams, arenaCats]
  );
  const onlineJudges = useMemo(() => judges.filter((j) => j.round === 'online'), [judges]);

  const submittedOnlineCount = onlineTeams.filter((t) => t.doc_url && t.video_url).length;
  const scoredOnlineTeamsCount = new Set(onlineScores.map((s) => s.team_id)).size;

  // Map team_id -> allocation
  const teamAllocMap = useMemo(() => {
    const m = new Map<string, TeamAllocation>();
    for (const a of allocations) m.set(a.team_id, a);
    return m;
  }, [allocations]);

  // Cross-category workload summary per unique Judge person
  const judgeWorkloadByPerson = useMemo(() => {
    const judgeAccounts = accounts.filter((a) => a.role === 'judge');
    return judgeAccounts
      .map((acc) => {
        const myJudgeRows = onlineJudges.filter((j) => j.account_id === acc.id);
        if (myJudgeRows.length === 0) return null;
        const myJudgeIds = new Set(myJudgeRows.map((j) => j.id));
        const myAllocs = allocations.filter((a) => myJudgeIds.has(a.judge_id));
        const d1 = myAllocs.filter((a) => a.assigned_day === 1).length;
        const d2 = myAllocs.filter((a) => a.assigned_day === 2).length;
        const d3 = myAllocs.filter((a) => a.assigned_day === 3).length;
        const breakdown = myJudgeRows
          .map((jr) => {
            const cat = categories.find((c) => c.id === jr.category_id);
            const cnt = allocations.filter((a) => a.judge_id === jr.id).length;
            return `${cat?.short_name}: ${cnt}`;
          })
          .join(' · ');
        return {
          account: acc,
          total: myAllocs.length,
          d1,
          d2,
          d3,
          perDay: (myAllocs.length / 3).toFixed(1),
          breakdown,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [accounts, onlineJudges, allocations, categories]);

  // Compute Rekap Leaderboard for active category
  const activeRekapCat = onlineCats.find((c) => c.id === rekapCatId) || onlineCats[0];
  const activeRekapJudges = useMemo(
    () => onlineJudges.filter((j) => j.category_id === activeRekapCat?.id),
    [onlineJudges, activeRekapCat]
  );

  // Per-judge statistics across their pool (for Z-Score normalization)
  const judgeStatsMap = useMemo(() => {
    const byJudge = new Map<string, number[]>();
    for (const s of onlineScores) {
      if (s.category_id === activeRekapCat?.id) {
        const arr = byJudge.get(s.judge_id) || [];
        arr.push(Number(s.total_score));
        byJudge.set(s.judge_id, arr);
      }
    }
    const stats = new Map<string, { n: number; mean: number; std: number }>();
    for (const [jid, vals] of byJudge.entries()) {
      const n = vals.length;
      const mean = vals.reduce((a, b) => a + b, 0) / n;
      const variance = n > 1 ? vals.reduce((a, v) => a + (v - mean) ** 2, 0) / n : 0;
      const std = Math.sqrt(variance);
      stats.set(jid, {
        n,
        mean: Math.round(mean * 100) / 100,
        std: Math.round(std * 100) / 100,
      });
    }
    return stats;
  }, [onlineScores, activeRekapCat?.id]);

  const leaderboardRows = useMemo(() => {
    if (!activeRekapCat) return [];
    const catTeams = teams.filter((t) => t.category_id === activeRekapCat.id);
    const scoreIndex = new Map<string, OnlineScore>();
    const allCatRawVals: number[] = [];
    for (const s of onlineScores) {
      if (s.category_id === activeRekapCat.id) {
        scoreIndex.set(`${s.team_id}__${s.judge_id}`, s);
        allCatRawVals.push(Number(s.total_score));
      }
    }
    const catMean =
      allCatRawVals.length > 0
        ? allCatRawVals.reduce((a, b) => a + b, 0) / allCatRawVals.length
        : 75;
    const catStd =
      allCatRawVals.length > 1
        ? Math.sqrt(
            allCatRawVals.reduce((a, v) => a + (v - catMean) ** 2, 0) / allCatRawVals.length
          )
        : 10;

    const rows = catTeams.map((team) => {
      const perJudge: Record<string, number | null> = {};
      const vals: number[] = [];
      const zVals: number[] = [];
      let isDisq = false;
      for (const j of activeRekapJudges) {
        const s = scoreIndex.get(`${team.id}__${j.id}`);
        if (s) {
          const v = Number(s.total_score);
          perJudge[j.id] = v;
          vals.push(v);
          const js = judgeStatsMap.get(j.id);
          if (js && js.std > 0) {
            zVals.push((v - js.mean) / js.std);
          } else {
            zVals.push(0);
          }
          if (
            s.compliance_status.toLowerCase().includes('diskualifikasi') ||
            s.similarity_check.toLowerCase().includes('diskualifikasi')
          ) {
            isDisq = true;
          }
        } else {
          perJudge[j.id] = null;
        }
      }
      const avg = vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null;
      const avgZ = zVals.length > 0 ? Math.round((zVals.reduce((a, b) => a + b, 0) / zVals.length) * 1000) / 1000 : null;
      const zScaled =
        avgZ !== null
          ? Math.round(Math.max(0, Math.min(100, catMean + avgZ * (catStd || 10))) * 100) / 100
          : null;
      const effectiveOnline = scoreMode === 'zscore' ? zScaled : avg;

      const spread = vals.length >= 2 ? Math.round((Math.max(...vals) - Math.min(...vals)) * 100) / 100 : null;
      const finalTotal =
        effectiveOnline !== null && team.final_offline_score !== null && team.final_offline_score !== undefined
          ? Math.round((effectiveOnline * 0.4 + Number(team.final_offline_score) * 0.6) * 100) / 100
          : null;

      return {
        team,
        perJudge,
        avg,
        avgZ,
        zScaled,
        effectiveOnline,
        spread,
        onlineRank: null as number | null,
        statusLolos: 'Belum Dinilai' as 'LOLOS FINAL' | 'TIDAK LOLOS' | 'Belum Dinilai',
        finalTotal,
        finalRank: null as number | null,
        isDisq,
      };
    });

    const rankedOnline = rows
      .filter((r) => r.effectiveOnline !== null && !r.isDisq)
      .sort((a, b) => (b.effectiveOnline ?? 0) - (a.effectiveOnline ?? 0));
    rankedOnline.forEach((r, idx) => {
      r.onlineRank =
        idx > 0 && r.effectiveOnline === rankedOnline[idx - 1].effectiveOnline
          ? rankedOnline[idx - 1].onlineRank
          : idx + 1;
      r.statusLolos =
        r.onlineRank !== null && r.onlineRank <= activeRekapCat.finalist_quota
          ? 'LOLOS FINAL'
          : 'TIDAK LOLOS';
    });

    const rankedFinal = rows
      .filter((r) => r.finalTotal !== null && !r.isDisq)
      .sort((a, b) => (b.finalTotal ?? 0) - (a.finalTotal ?? 0));
    rankedFinal.forEach((r, idx) => {
      r.finalRank =
        idx > 0 && r.finalTotal === rankedFinal[idx - 1].finalTotal
          ? rankedFinal[idx - 1].finalRank
          : idx + 1;
    });

    return rows.sort(
      (a, b) => (a.onlineRank ?? 9999) - (b.onlineRank ?? 9999) || a.team.sort_order - b.team.sort_order
    );
  }, [activeRekapCat, teams, onlineScores, activeRekapJudges, judgeStatsMap, scoreMode]);

  const filteredLeaderboard = useMemo(() => {
    const q = rekapSearch.trim().toLowerCase();
    return leaderboardRows.filter((r) => {
      if (rekapFilter === 'top10' && r.statusLolos !== 'LOLOS FINAL') return false;
      if (rekapFilter === 'calibrate' && (r.spread === null || r.spread <= 20)) return false;
      if (!q) return true;
      return (
        r.team.team_code.toLowerCase().includes(q) ||
        r.team.team_name.toLowerCase().includes(q) ||
        r.team.institution.toLowerCase().includes(q)
      );
    });
  }, [leaderboardRows, rekapSearch, rekapFilter]);

  const exportRekap = () => {
    if (!activeRekapCat) return;
    const headers = [
      'Rank',
      'Grup',
      'Kode Tim',
      'Nama Tim',
      'Instansi',
      ...activeRekapJudges.map((j) => `${j.judge_code} (${j.name})`),
      'Rata-Rata Mentah',
      'Avg Z-Score',
      'Skor Z-Normalized',
      'Selisih Max-Min',
      'Status',
      'Nilai Final Offline',
      'Skor Akhir (40%+60%)',
      'Rank Final',
    ];
    const rows = filteredLeaderboard.map((r) => [
      r.onlineRank ?? '-',
      r.team.group_name || '-',
      r.team.team_code,
      r.team.team_name,
      r.team.institution,
      ...activeRekapJudges.map((j) => r.perJudge[j.id] ?? ''),
      r.avg ?? '',
      r.avgZ ?? '',
      r.zScaled ?? '',
      r.spread ?? '',
      r.isDisq ? 'DISKUALIFIKASI' : r.statusLolos,
      r.team.final_offline_score ?? '',
      r.finalTotal ?? '',
      r.finalRank ?? '',
    ]);
    downloadCsv(`Rekap_${activeRekapCat.short_name}_${scoreMode}_BRC2026.csv`, headers, rows);
  };

  const navItems: { id: AdminSection; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Ringkasan', icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'allocations', label: 'Alokasi Juri (3 Hari)', icon: <Users className="h-4 w-4" /> },
    { id: 'rekap', label: 'Rekap & Peringkat', icon: <Award className="h-4 w-4" /> },
    { id: 'files', label: 'Tim & Berkas', icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: 'arena', label: 'Arena Luring', icon: <Swords className="h-4 w-4" /> },
    { id: 'accounts', label: 'Akun & Kredensial', icon: <KeyRound className="h-4 w-4" /> },
  ];

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const buildWaSummary = () => {
    const groupLines: string[] = [];
    for (const cat of onlineCats) {
      const gDefs = GROUP_PANEL_DEFINITIONS[cat.id] || [];
      groupLines.push(`\n*${cat.name}*`);
      for (const g of gDefs) {
        const gTeams = teams.filter((t) => t.category_id === cat.id && t.group_name === g.group_name);
        const range =
          gTeams.length > 0
            ? `${gTeams[0].team_code} s.d. ${gTeams[gTeams.length - 1].team_code}`
            : '-';
        const jNames = g.judge_ids
          .map((jid) => judges.find((j) => j.id === jid)?.name || jid)
          .join(', ');
        groupLines.push(`- ${g.group_name} (${gTeams.length} tim: ${range}): ${jNames}`);
      }
    }
    const lines = [
      '*PEMBAGIAN GRUP PANEL DEWAN JURI BRC 2026 (3 JURI PER GRUP)*',
      'Batas Akhir Penjurian: 4 Des 2026 pukul 17.00 WIB | Pengumuman 15 Finalis: 4 Des 2026 pukul 20.00 WIB',
      ...groupLines,
      '\n*Beban Total per Dewan Juri (3 Hari):*',
      ...judgeWorkloadByPerson.map(
        (w, i) => `${i + 1}. ${w.account.full_name}: ${w.total} tim (~${w.perDay} tim/hari)`
      ),
      '\nAdmin Portal: Reynaldo (0821-1449-9617) & Hamra (0851-5916-4493)',
    ];
    return lines.join('\n');
  };

  const activeCategoryGroupDefs = GROUP_PANEL_DEFINITIONS[allocCatId] || [];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FAFAFA] text-neutral-900">
      {/* FIXED / STICKY Left Navigation Sidebar (does NOT move when right content scrolls!) */}
      <aside className="sticky top-0 z-20 border-b border-neutral-200 bg-white lg:w-64 lg:shrink-0 lg:h-screen lg:border-b-0 lg:border-r lg:overflow-y-auto flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3 border-b border-neutral-100 px-5 py-4">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-8 w-8 rounded-md object-cover border border-neutral-200"
            />
            <div>
              <p className="text-xs font-semibold text-neutral-900">Panel Panitia</p>
              <p className="text-[11px] text-neutral-400">BRC 2026 Admin</p>
            </div>
          </div>

          <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#0B1F33] text-white'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden border-t border-neutral-100 p-4 lg:block">
          <p className="text-xs font-semibold text-neutral-900">{account.full_name}</p>
          <p className="text-[11px] text-neutral-500">{account.phone || 'Admin BRC 2026'}</p>
          <p className="mt-0.5 text-[10px] font-medium text-emerald-700">Supabase Live</p>
          <button
            onClick={onLogout}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-neutral-200 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Scrollable Admin Workspace */}
      <main className="flex-1 p-5 sm:p-8 min-w-0">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <span className="text-xs text-neutral-500">
              {account.full_name} {account.phone ? `(${account.phone})` : ''}
            </span>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1 rounded border border-neutral-200 bg-white px-2.5 py-1 text-xs text-neutral-600"
            >
              <LogOut className="h-3 w-3" /> Keluar
            </button>
          </div>

          {section === 'overview' && (
            <>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Ringkasan Operasional Penjurian
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Pantau progres submisi peserta, beban kerja 3 hari Dewan Juri, dan kontrol publikasi hasil.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                    Total Tim Terverifikasi
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-neutral-900 tabular-nums">
                    {teams.length}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">8 kategori resmi</p>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                    Submisi Online Lengkap
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-neutral-900 tabular-nums">
                    {submittedOnlineCount}
                    <span className="text-sm font-normal text-neutral-400"> / {onlineTeams.length}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">Makalah &amp; Video terisi</p>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                    Tim Online Dinilai
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F33] tabular-nums">
                    {scoredOnlineTeamsCount}
                    <span className="text-sm font-normal text-neutral-400"> / {onlineTeams.length}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">Kuota 15 finalis / kategori</p>
                </div>

                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                    Tim Arena Luring
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-neutral-900 tabular-nums">
                    {arenaTeams.length}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">Sumo, Soccer, Line Follower</p>
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-900">
                    Publikasikan Pengumuman 15 Finalis ke Portal Peserta
                  </p>
                  <p className="text-xs text-neutral-500">
                    Batas akhir penjurian: <b>4 Des 2026 pukul 17.00 WIB</b> &middot; Jadwal publikasi resmi: <b>4 Des 2026 pukul 20.00 WIB</b>.
                  </p>
                </div>
                <button
                  onClick={() => onToggleSetting('results_published', !settings.results_published)}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                    settings.results_published
                      ? 'bg-[#0B1F33] text-white'
                      : 'border border-neutral-300 bg-neutral-100 text-neutral-600'
                  }`}
                >
                  {settings.results_published ? 'Dipublikasikan' : 'Disembunyikan'}
                </button>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white">
                <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-neutral-900">
                    Monitoring Progres Penilaian per Slot Juri (Berdasarkan Alokasi Tim)
                  </h2>
                  <button
                    onClick={() => setSection('allocations')}
                    className="text-xs font-medium text-[#0B1F33] hover:underline"
                  >
                    Atur Alokasi &rarr;
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                        <th className="px-5 py-2.5">Kategori</th>
                        <th className="px-4 py-2.5">Kode</th>
                        <th className="px-4 py-2.5">Nama Juri</th>
                        <th className="px-4 py-2.5 text-right">Dinilai / Alokasi</th>
                        <th className="px-5 py-2.5">Progres</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {onlineJudges.map((j) => {
                        const cat = categories.find((c) => c.id === j.category_id);
                        const allocated = allocations.filter((a) => a.judge_id === j.id).length;
                        const total = allocated > 0 ? allocated : teams.filter((t) => t.category_id === j.category_id).length;
                        const done = onlineScores.filter((s) => s.judge_id === j.id).length;
                        const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
                        return (
                          <tr key={j.id} className="hover:bg-neutral-50/70">
                            <td className="px-5 py-2.5 font-medium text-neutral-700">
                              {cat?.short_name}
                            </td>
                            <td className="px-4 py-2.5 text-neutral-500">{j.judge_code}</td>
                            <td className="px-4 py-2.5 font-medium text-neutral-900">{j.name}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-neutral-700">
                              {done} / {total} tim
                            </td>
                            <td className="px-5 py-2.5 w-48">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
                                  <div className="h-full bg-[#0B1F33]" style={{ width: `${pct}%` }} />
                                </div>
                                <span className="w-9 text-right font-mono text-[11px] text-neutral-500">
                                  {pct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {section === 'allocations' && (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Alokasi Grup Panel Juri (3 Juri per Grup)
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Sesuai Sheet3 Data Juri: 10 grup panel, setiap tim dinilai oleh 3 Dewan Juri independen (beban 36 - 40 tim / 12 - 13 tim per hari).
                </p>
              </div>
                <button
                  onClick={() => copyText('wa-alloc', buildWaSummary())}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#14304d]"
                >
                  {copiedId === 'wa-alloc' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === 'wa-alloc' ? 'Tersalin ke Clipboard' : 'Salin Rekap untuk Grup WA'}
                </button>
              </div>

              {/* Workload Balance Summary per Unique Judge */}
              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <div className="border-b border-neutral-100 px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-neutral-900">
                    Ringkasan Beban Kerja per Orang (Lintas Kategori, Batas Akhir 4 Des 2026 · 17.00 WIB)
                  </h2>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-5 py-2.5">Nama Dewan Juri</th>
                      <th className="px-4 py-2.5">Rincian Kategori</th>
                      <th className="px-3 py-2.5 text-center">Hari 1</th>
                      <th className="px-3 py-2.5 text-center">Hari 2</th>
                      <th className="px-3 py-2.5 text-center">Hari 3</th>
                      <th className="px-3 py-2.5 text-center">Total Tim</th>
                      <th className="px-4 py-2.5 text-right">Rata-Rata / Hari</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {judgeWorkloadByPerson.map((w) => (
                      <tr key={w.account.id} className="hover:bg-neutral-50/70">
                        <td className="px-5 py-2.5 font-medium text-neutral-900">{w.account.full_name}</td>
                        <td className="px-4 py-2.5 text-neutral-500">{w.breakdown}</td>
                        <td className="px-3 py-2.5 text-center font-mono">{w.d1}</td>
                        <td className="px-3 py-2.5 text-center font-mono">{w.d2}</td>
                        <td className="px-3 py-2.5 text-center font-mono">{w.d3}</td>
                        <td className="px-3 py-2.5 text-center font-mono font-semibold text-[#0B1F33]">
                          {w.total}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-neutral-600">
                          {w.perDay} tim/hari
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Matriks 10 Grup Panel Penjurian */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {onlineCats.map((cat) => {
                  const gDefs = GROUP_PANEL_DEFINITIONS[cat.id] || [];
                  return (
                    <div key={cat.id} className="rounded-xl border border-neutral-200 bg-white p-4">
                      <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
                        <h3 className="text-xs font-semibold text-neutral-900">{cat.name}</h3>
                        <span className="font-mono text-[11px] text-neutral-500">
                          {gDefs.length} Grup
                        </span>
                      </div>
                      <div className="mt-3 space-y-2.5">
                        {gDefs.map((g) => {
                          const gTeams = teams.filter(
                            (t) => t.category_id === cat.id && t.group_name === g.group_name
                          );
                          const range =
                            gTeams.length > 0
                              ? `${gTeams[0].team_code} - ${gTeams[gTeams.length - 1].team_code}`
                              : '-';
                          return (
                            <div
                              key={g.group_name}
                              className="rounded-lg border border-neutral-100 bg-neutral-50/70 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-[#0B1F33]">{g.group_name}</span>
                                <span className="font-mono text-[11px] text-neutral-500">
                                  {gTeams.length} tim ({range})
                                </span>
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
                                {g.judge_ids
                                  .map((jid) => judges.find((j) => j.id === jid)?.name || jid)
                                  .join(' · ')}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Per-Team Group & Day Editor */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {onlineCats.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setAllocCatId(c.id)}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                          c.id === allocCatId
                            ? 'bg-[#0B1F33] text-white'
                            : 'border border-neutral-200 bg-white text-neutral-600'
                        }`}
                      >
                        {c.short_name}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
                    <input
                      type="text"
                      value={allocSearch}
                      onChange={(e) => setAllocSearch(e.target.value)}
                      placeholder="Cari tim..."
                      className="rounded-md border border-neutral-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                        <th className="px-4 py-2.5">Kode</th>
                        <th className="px-4 py-2.5">Tim &amp; Instansi</th>
                        <th className="px-4 py-2.5">Grup Panel (3 Juri)</th>
                        <th className="px-4 py-2.5">Jadwal Hari</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {teams
                        .filter((t) => {
                          if (t.category_id !== allocCatId) return false;
                          const q = allocSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            t.team_code.toLowerCase().includes(q) ||
                            t.team_name.toLowerCase().includes(q) ||
                            t.institution.toLowerCase().includes(q)
                          );
                        })
                        .map((t) => {
                          const alloc = teamAllocMap.get(t.id);
                          const currGroup = t.group_name || alloc?.group_name || activeCategoryGroupDefs[0]?.group_name || 'Grup 1';
                          const currDay = alloc?.assigned_day || 1;
                          return (
                            <tr key={t.id} className="hover:bg-neutral-50/70">
                              <td className="px-4 py-2 font-mono font-semibold text-neutral-800">
                                {t.team_code}
                              </td>
                              <td className="px-4 py-2">
                                <div className="font-medium text-neutral-900">{t.team_name}</div>
                                <div className="text-[11px] text-neutral-400">{t.institution}</div>
                              </td>
                              <td className="px-4 py-2">
                                <select
                                  disabled={savingAllocTeam === t.id}
                                  value={currGroup}
                                  onChange={async (e) => {
                                    const nextG = activeCategoryGroupDefs.find((g) => g.group_name === e.target.value);
                                    if (!nextG) return;
                                    setSavingAllocTeam(t.id);
                                    try {
                                      await onReassignGroup(t.id, t.category_id, nextG.group_name, nextG.judge_ids, currDay);
                                    } finally {
                                      setSavingAllocTeam(null);
                                    }
                                  }}
                                  className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                                >
                                  {activeCategoryGroupDefs.map((g) => (
                                    <option key={g.group_name} value={g.group_name}>
                                      {g.group_name} (
                                      {g.judge_ids
                                        .map((jid) => (judges.find((j) => j.id === jid)?.name || jid).split(',')[0])
                                        .join(', ')}
                                      )
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-4 py-2">
                                <select
                                  disabled={savingAllocTeam === t.id}
                                  value={currDay}
                                  onChange={async (e) => {
                                    const gDef = activeCategoryGroupDefs.find((g) => g.group_name === currGroup);
                                    if (!gDef) return;
                                    setSavingAllocTeam(t.id);
                                    try {
                                      await onReassignGroup(t.id, t.category_id, gDef.group_name, gDef.judge_ids, Number(e.target.value));
                                    } finally {
                                      setSavingAllocTeam(null);
                                    }
                                  }}
                                  className="rounded border border-neutral-300 bg-white px-2.5 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                                >
                                  <option value={1}>Hari 1</option>
                                  <option value={2}>Hari 2</option>
                                  <option value={3}>Hari 3 (maks 4 Des 17.00)</option>
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {section === 'rekap' && activeRekapCat && (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                    Rekapitulasi &amp; Peringkat Penjurian
                  </h1>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Akumulasi 40% Babak Penyisihan Online + 60% Babak Final Offline.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-xs">
                    <button
                      onClick={() => setScoreMode('raw')}
                      className={`rounded-md px-3 py-1.5 font-medium transition ${
                        scoreMode === 'raw' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
                      }`}
                    >
                      Nilai Mentah
                    </button>
                    <button
                      onClick={() => setScoreMode('zscore')}
                      className={`rounded-md px-3 py-1.5 font-medium transition ${
                        scoreMode === 'zscore' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
                      }`}
                    >
                      Normalisasi Z-Score
                    </button>
                  </div>
                  <button
                    onClick={exportRekap}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#14304d]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export CSV ({activeRekapCat.short_name})
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {onlineCats.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setRekapCatId(c.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                        c.id === activeRekapCat.id
                          ? 'bg-[#0B1F33] text-white'
                          : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                      }`}
                    >
                      {c.short_name}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
                    <input
                      type="text"
                      value={rekapSearch}
                      onChange={(e) => setRekapSearch(e.target.value)}
                      placeholder="Cari tim..."
                      className="rounded-md border border-neutral-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:outline-none"
                    />
                  </div>
                  {(
                    [
                      ['all', 'Semua'],
                      ['top10', 'Top 15 Finalis'],
                      ['calibrate', 'Selisih > 20'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      onClick={() => setRekapFilter(k)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${
                        rekapFilter === k
                          ? 'bg-neutral-900 text-white'
                          : 'border border-neutral-200 bg-white text-neutral-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-3 py-3 text-center">Rank</th>
                      <th className="px-3 py-3">Tim</th>
                      {activeRekapJudges.map((j) => (
                        <th key={j.id} className="px-3 py-3 text-center">
                          {j.judge_code}
                          <div className="text-[10px] font-normal normal-case text-neutral-400">
                            {j.name.split(',')[0]}
                          </div>
                        </th>
                      ))}
                      <th className="px-3 py-3 text-center">
                        {scoreMode === 'zscore' ? 'Skor Z-Norm' : 'Rata-Rata'}
                      </th>
                      <th className="px-3 py-3 text-center">Selisih</th>
                      <th className="px-3 py-3 text-center">Status</th>
                      <th className="px-3 py-3 text-center">Final (60%)</th>
                      <th className="px-3 py-3 text-center">Skor Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredLeaderboard.map((r) => {
                      const draftVal =
                        finalDrafts[r.team.id] ??
                        (r.team.final_offline_score !== null && r.team.final_offline_score !== undefined
                          ? String(r.team.final_offline_score)
                          : '');
                      return (
                        <tr key={r.team.id} className="hover:bg-neutral-50/70">
                          <td className="px-3 py-2.5 text-center font-mono font-semibold text-neutral-800">
                            {r.onlineRank ?? '-'}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-neutral-500">
                                {r.team.team_code}
                              </span>
                              <span className="font-medium text-neutral-900">
                                {r.team.team_name}
                              </span>
                            </div>
                            <p className="text-[11px] text-neutral-400">{r.team.institution}</p>
                          </td>
                          {activeRekapJudges.map((j) => (
                            <td
                              key={j.id}
                              className="px-3 py-2.5 text-center font-mono tabular-nums text-neutral-600"
                            >
                              {r.perJudge[j.id] !== null ? r.perJudge[j.id]!.toFixed(2) : '-'}
                            </td>
                          ))}
                          <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-[#0B1F33]">
                            {r.effectiveOnline !== null ? (
                              <div>
                                <span>{r.effectiveOnline.toFixed(2)}</span>
                                {scoreMode === 'zscore' && r.avgZ !== null && (
                                  <div className="text-[10px] font-normal text-neutral-400">
                                    z={r.avgZ >= 0 ? `+${r.avgZ.toFixed(2)}` : r.avgZ.toFixed(2)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                            {r.spread !== null ? (
                              <span
                                className={
                                  r.spread > 20
                                    ? 'inline-flex items-center gap-1 font-semibold text-red-700'
                                    : 'text-neutral-500'
                                }
                              >
                                {r.spread > 20 && <AlertCircle className="h-3 w-3" />}
                                {r.spread.toFixed(1)}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {r.isDisq ? (
                              <span className="rounded bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                                Diskualifikasi
                              </span>
                            ) : r.statusLolos === 'LOLOS FINAL' ? (
                              <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Lolos Final
                              </span>
                            ) : r.statusLolos === 'TIDAK LOLOS' ? (
                              <span className="text-[11px] text-neutral-400">Tidak Lolos</span>
                            ) : (
                              <span className="text-[11px] text-neutral-400">Belum Dinilai</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.01}
                              value={draftVal}
                              placeholder="-"
                              onChange={(e) =>
                                setFinalDrafts((prev) => ({ ...prev, [r.team.id]: e.target.value }))
                              }
                              onBlur={() => {
                                const raw = finalDrafts[r.team.id];
                                if (raw === undefined) return;
                                const parsed =
                                  raw.trim() === '' ? null : Math.max(0, Math.min(100, Number(raw)));
                                if (parsed !== r.team.final_offline_score) {
                                  onSaveFinalScore(r.team.id, parsed);
                                }
                              }}
                              className="w-16 rounded border border-neutral-300 px-1.5 py-1 text-center font-mono text-xs focus:border-[#0B1F33] focus:outline-none"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-neutral-900">
                            {r.finalTotal !== null ? `${r.finalTotal.toFixed(2)} (#${r.finalRank})` : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Per-Judge Calibration Stats for Z-Score Transparency */}
              <div className="rounded-xl border border-neutral-200 bg-white p-4">
                <p className="text-xs font-semibold text-neutral-800">
                  Statistik Distribusi Nilai per Juri ({activeRekapCat.name}) untuk Kalibrasi Z-Score
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {activeRekapJudges.map((j) => {
                    const st = judgeStatsMap.get(j.id);
                    return (
                      <div
                        key={j.id}
                        className="flex items-center justify-between rounded-lg border border-neutral-100 bg-neutral-50 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-neutral-700 pr-2">{j.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-neutral-600">
                          {st ? `n=${st.n} · μ=${st.mean} · σ=${st.std}` : 'Belum ada nilai'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {section === 'files' && (
            <>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Manajemen Berkas Submisi Tim (Input Panitia)
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Panitia menginput tautan Makalah/Proposal &amp; Video peserta di sini agar otomatis tampil di Ruang Dewan Juri dan status berkas peserta.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {onlineCats.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setFilesCatId(c.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                        c.id === filesCatId
                          ? 'bg-[#0B1F33] text-white'
                          : 'border border-neutral-200 bg-white text-neutral-600'
                      }`}
                    >
                      {c.short_name}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
                  <input
                    type="text"
                    value={filesSearch}
                    onChange={(e) => setFilesSearch(e.target.value)}
                    placeholder="Cari tim..."
                    className="rounded-md border border-neutral-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-3">Kode</th>
                      <th className="px-3 py-3">Tim &amp; Instansi</th>
                      <th className="px-3 py-3">Link Makalah / Proposal</th>
                      <th className="px-3 py-3">Link Video</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {teams
                      .filter((t) => {
                        if (t.category_id !== filesCatId) return false;
                        const q = filesSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          t.team_code.toLowerCase().includes(q) ||
                          t.team_name.toLowerCase().includes(q) ||
                          t.institution.toLowerCase().includes(q)
                        );
                      })
                      .map((t) => {
                        const d = linkDrafts[t.id] || { doc_url: t.doc_url, video_url: t.video_url };
                        const dirty = Boolean(linkDrafts[t.id]);
                        return (
                          <tr key={t.id} className={dirty ? 'bg-amber-50/30' : 'hover:bg-neutral-50/70'}>
                            <td className="px-4 py-2.5 font-mono font-semibold text-neutral-800">
                              {t.team_code}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-neutral-900">{t.team_name}</div>
                              <div className="text-[11px] text-neutral-400">{t.institution}</div>
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                type="url"
                                value={d.doc_url}
                                onChange={(e) =>
                                  setLinkDrafts((prev) => ({
                                    ...prev,
                                    [t.id]: { ...d, doc_url: e.target.value },
                                  }))
                                }
                                placeholder="https://drive.google.com/..."
                                className="w-full min-w-[200px] rounded border border-neutral-300 px-2 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                type="url"
                                value={d.video_url}
                                onChange={(e) =>
                                  setLinkDrafts((prev) => ({
                                    ...prev,
                                    [t.id]: { ...d, video_url: e.target.value },
                                  }))
                                }
                                placeholder="https://youtu.be/..."
                                className="w-full min-w-[200px] rounded border border-neutral-300 px-2 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                disabled={!dirty || savingTeamId === t.id}
                                onClick={async () => {
                                  setSavingTeamId(t.id);
                                  try {
                                    await onSaveLinks(t.id, d.doc_url.trim(), d.video_url.trim());
                                    setLinkDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[t.id];
                                      return next;
                                    });
                                  } finally {
                                    setSavingTeamId(null);
                                  }
                                }}
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                                  dirty
                                    ? 'bg-[#0B1F33] text-white'
                                    : 'bg-neutral-100 text-neutral-400'
                                }`}
                              >
                                <Save className="h-3 w-3" />
                                Simpan
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {section === 'arena' && (
            <>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Penjurian Arena Luring
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Inspeksi robot, skor pool, dan waktu time trial (Sumobot 500gr, 3kg, Soccer Bot, Line Follower).
                </p>
              </div>
              <ArenaConsole
                categories={arenaCats}
                judges={judges}
                teams={teams}
                arenaResults={arenaResults}
                onSaveArena={onSaveArena}
              />
            </>
          )}

          {section === 'accounts' && (
            <>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Kredensial Login Admin, Dewan Juri &amp; Peserta
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Salin pesan kredensial di bawah untuk dibagikan langsung kepada masing-masing Dewan Juri.
                </p>
              </div>

              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Nama &amp; Kontak</th>
                      <th className="px-4 py-3">Username</th>
                      <th className="px-4 py-3">PIN Akses</th>
                      <th className="px-4 py-3">Penugasan</th>
                      <th className="px-4 py-3 text-right">Salin Info</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {accounts.map((acc) => {
                      const assigned = judges
                        .filter((j) => j.account_id === acc.id && j.round !== 'final')
                        .map((j) => {
                          const cat = categories.find((c) => c.id === j.category_id);
                          const allocCnt = allocations.filter((a) => a.judge_id === j.id).length;
                          return allocCnt > 0
                            ? `${cat?.short_name} (${allocCnt} tim)`
                            : `${cat?.short_name} (${j.round})`;
                        })
                        .join(', ');
                      const msg = `Akses Portal Penjurian BRC 2026\nNama: ${acc.full_name}\nRole: ${acc.role === 'admin' ? 'Panitia' : 'Dewan Juri'}\nUsername: ${acc.username}\nPIN: ${acc.access_pin}`;
                      return (
                        <tr key={acc.id} className="hover:bg-neutral-50/70">
                          <td className="px-4 py-2.5 capitalize text-neutral-500">{acc.role}</td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-neutral-900">{acc.full_name}</div>
                            {acc.phone && (
                              <div className="font-mono text-[11px] text-neutral-400">{acc.phone}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-neutral-700">{acc.username}</td>
                          <td className="px-4 py-2.5 font-mono font-semibold text-[#0B1F33]">
                            {acc.access_pin}
                          </td>
                          <td className="px-4 py-2.5 text-neutral-500">
                            {acc.role === 'admin' ? 'Admin Penuh (Semua Kategori)' : assigned || '-'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              onClick={() => copyText(acc.id, msg)}
                              className="inline-flex items-center gap-1 rounded border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                            >
                              {copiedId === acc.id ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedId === acc.id ? 'Tersalin' : 'Salin'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-neutral-900">
                      Cek Kredensial Login Peserta (315 Tim)
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Peserta login menggunakan <b>Kode Tim</b> + <b>Email Ketua</b> atau <b>4 Digit Akhir WA Ketua</b>.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
                    <input
                      type="text"
                      value={teamLookup}
                      onChange={(e) => setTeamLookup(e.target.value)}
                      placeholder="Cari kode/nama tim..."
                      className="w-full rounded-md border border-neutral-200 bg-neutral-50 py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto max-h-72 overflow-y-auto border border-neutral-100 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-neutral-50 border-b border-neutral-200">
                      <tr className="text-[11px] font-medium uppercase text-neutral-500">
                        <th className="px-3 py-2">Kode Tim</th>
                        <th className="px-3 py-2">Nama Tim</th>
                        <th className="px-3 py-2">Email Ketua</th>
                        <th className="px-3 py-2 text-center">4 Digit WA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100">
                      {teams
                        .filter((t) => {
                          const q = teamLookup.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            t.team_code.toLowerCase().includes(q) ||
                            t.team_name.toLowerCase().includes(q) ||
                            t.leader_email.toLowerCase().includes(q)
                          );
                        })
                        .slice(0, 50)
                        .map((t) => (
                          <tr key={t.id} className="hover:bg-neutral-50">
                            <td className="px-3 py-2 font-mono font-semibold text-neutral-800">
                              {t.team_code}
                            </td>
                            <td className="px-3 py-2 text-neutral-800">{t.team_name}</td>
                            <td className="px-3 py-2 font-mono text-[11px] text-neutral-500">
                              {t.leader_email || '-'}
                            </td>
                            <td className="px-3 py-2 text-center font-mono font-semibold text-[#0B1F33]">
                              {t.leader_phone_last4}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
