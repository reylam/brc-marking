import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  History,
  KeyRound,
  LayoutGrid,
  Lock,
  LogOut,
  QrCode,
  Save,
  Search,
  ShieldAlert,
  Swords,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import {
  downloadCsv,
  getRubric,
  GROUP_PANEL_DEFINITIONS,
  isComplianceFlagged,
  isLateSubmission,
  JUDGE_UNIVERSAL_CODES,
} from '../lib/rubrics';
import {
  CALIBRATION_THRESHOLD,
  computeCategoryRanking,
  finalCombinedScore,
  onlySubmitted,
  round2,
  SCORE_METHOD_LABEL,
  STATUS_STYLE,
  type ScoreMethod,
  type TeamStatus,
} from '../lib/scoring';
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
import { AdminAttendancePanel } from './AdminAttendancePanel';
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
  auditLogs: AuditLog[];
  onSetDisqualification: (teamId: string, isDisq: boolean, reason: string) => Promise<void>;
  onSaveFinalScore: (teamId: string, finalScore: number | null) => Promise<void>;
  onSaveLinks: (
    teamId: string,
    docUrl: string,
    videoUrl: string,
    supportingDocUrl: string
  ) => Promise<void>;
  onSaveArena: (result: ArenaResult) => Promise<void>;
  onReassignGroup: (
    teamId: string,
    categoryId: string,
    groupName: string,
    panelJudgeIds: string[],
    assignedDay: number
  ) => Promise<void>;
  onToggleSetting: (
    key: 'results_published' | 'submission_open' | 'round_locked',
    nextVal: boolean
  ) => Promise<void>;
  onSetScoreMethod: (method: ScoreMethod) => Promise<void>;
  onSetTeamAttendance: (teamId: string, isPresent: boolean) => Promise<void>;
  onSaveCheckInSchedules: (next: CheckInScheduleConfig) => Promise<void>;
  onRefreshAttendance: () => Promise<void>;
  realtimeConnected: boolean;
  onLogout: () => void;
}

type AdminSection =
  | 'overview'
  | 'attendance'
  | 'allocations'
  | 'rekap'
  | 'kalibrasi'
  | 'files'
  | 'arena'
  | 'accounts'
  | 'audit';

function formatWib(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return (
      new Date(iso).toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB'
    );
  } catch {
    return iso;
  }
}

function judgeCodeFor(judge: { account_id: string | null; judge_code: string } | undefined): string {
  if (!judge) return '-';
  return (judge.account_id && JUDGE_UNIVERSAL_CODES[judge.account_id]) || judge.judge_code;
}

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
  auditLogs,
  onSetDisqualification,
  onSaveFinalScore,
  onSaveLinks,
  onSaveArena,
  onReassignGroup,
  onToggleSetting,
  onSetScoreMethod,
  onSetTeamAttendance,
  onSaveCheckInSchedules,
  onRefreshAttendance,
  realtimeConnected,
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
  const scoreMode: ScoreMethod = settings.score_method;
  const [methodConfirm, setMethodConfirm] = useState<ScoreMethod | null>(null);
  const [finalDrafts, setFinalDrafts] = useState<Record<string, string>>({});

  const [filesCatId, setFilesCatId] = useState(onlineCats[0]?.id || 'ci-sd');
  const [filesSearch, setFilesSearch] = useState('');
  const [linkDrafts, setLinkDrafts] = useState<
    Record<string, { doc_url: string; video_url: string; supporting_doc_url: string }>
  >({});
  const [savingTeamId, setSavingTeamId] = useState<string | null>(null);

  const [teamLookup, setTeamLookup] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [detailTeamId, setDetailTeamId] = useState<string | null>(null);
  const [disqReason, setDisqReason] = useState('');
  const [savingDisq, setSavingDisq] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [lockConfirm, setLockConfirm] = useState(false);

  const submittedScores = useMemo(() => onlySubmitted(onlineScores), [onlineScores]);
  const draftScoresCount = onlineScores.length - submittedScores.length;

  const onlineTeams = useMemo(
    () => teams.filter((t) => onlineCats.some((c) => c.id === t.category_id)),
    [teams, onlineCats]
  );
  const arenaTeams = useMemo(
    () => teams.filter((t) => arenaCats.some((c) => c.id === t.category_id)),
    [teams, arenaCats]
  );
  // Only judge slots that are actually in use (have allocated teams or existing scores).
  // Slots that were fully reassigned (e.g. Samson -> J11, Rinda AIoT -> Imam) are hidden.
  const onlineJudges = useMemo(() => {
    const activeIds = new Set<string>([
      ...allocations.map((a) => a.judge_id),
      ...onlineScores.map((s) => s.judge_id),
    ]);
    return judges.filter((j) => j.round === 'online' && activeIds.has(j.id));
  }, [judges, allocations, onlineScores]);

  const submittedOnlineCount = onlineTeams.filter((t) => t.doc_url && t.video_url).length;
  const scoredOnlineTeamsCount = new Set(submittedScores.map((s) => s.team_id)).size;
  const completeOnlineTeamsCount = useMemo(() => {
    const cnt = new Map<string, number>();
    for (const s of submittedScores) cnt.set(s.team_id, (cnt.get(s.team_id) || 0) + 1);
    return [...cnt.values()].filter((n) => n >= 3).length;
  }, [submittedScores]);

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

  // Satu sumber perhitungan (lib/scoring): sama persis dengan Portal Peserta & Leaderboard publik.
  const activeRanking = useMemo(
    () =>
      activeRekapCat
        ? computeCategoryRanking(activeRekapCat, teams, onlineScores, allocations, scoreMode)
        : null,
    [activeRekapCat, teams, onlineScores, allocations, scoreMode]
  );

  // Statistik distribusi per juri (penilaian valid saja) untuk transparansi Z-Score
  const judgeStatsMap = useMemo(() => {
    const stats = new Map<string, { n: number; mean: number; std: number; lowSample: boolean; normalizable: boolean }>();
    for (const st of activeRanking?.judgeStats.values() || []) {
      stats.set(st.judgeId, {
        n: st.n,
        mean: round2(st.mean),
        std: round2(st.sd),
        lowSample: st.lowSample,
        normalizable: st.normalizable,
      });
    }
    return stats;
  }, [activeRanking]);

  type RekapRow = {
    team: Team;
    perJudge: Record<string, number | null>;
    perJudgeState: Record<string, 'draft' | 'submitted' | null>;
    avg: number | null;
    avgZ: number | null;
    zScaled: number | null;
    score: number | null;
    keyAvg: number | null;
    spread: number | null;
    judgeCount: number;
    expectedJudges: number;
    draftCount: number;
    complianceFlagged: boolean;
    rank: number | null;
    status: TeamStatus;
    finalTotal: number | null;
    finalRank: number | null;
    isFinalist: boolean;
  };

  const leaderboardRows = useMemo<RekapRow[]>(() => {
    if (!activeRanking) return [];
    const rows: RekapRow[] = activeRanking.rows.map((r) => {
      const perJudge: Record<string, number | null> = {};
      const perJudgeState: Record<string, 'draft' | 'submitted' | null> = {};
      for (const j of activeRekapJudges) {
        const s = r.allScores.find((x) => x.judge_id === j.id);
        perJudge[j.id] = s ? Number(s.total_score) : null;
        perJudgeState[j.id] = s ? (s.status || 'submitted') : null;
      }
      return {
        team: r.team,
        perJudge,
        perJudgeState,
        avg: r.rawAvg,
        avgZ: r.avgZ,
        zScaled: r.standardized,
        score: r.score,
        keyAvg: r.keyAvg,
        spread: r.spread,
        judgeCount: r.judgeCount,
        expectedJudges: r.expectedJudges,
        draftCount: r.draftCount,
        complianceFlagged: r.complianceFlagged,
        rank: r.rank,
        status: r.status,
        finalTotal: finalCombinedScore(r.score, r.team.final_offline_score),
        finalRank: null,
        isFinalist: r.isFinalist,
      };
    });

    const rankedFinal = rows
      .filter((r) => r.finalTotal !== null && !r.team.is_disqualified)
      .sort((a, b) => (b.finalTotal ?? 0) - (a.finalTotal ?? 0));
    rankedFinal.forEach((r, idx) => {
      r.finalRank =
        idx > 0 && r.finalTotal === rankedFinal[idx - 1].finalTotal ? rankedFinal[idx - 1].finalRank : idx + 1;
    });
    return rows;
  }, [activeRanking, activeRekapJudges]);

  const filteredLeaderboard = useMemo(() => {
    const q = rekapSearch.trim().toLowerCase();
    return leaderboardRows.filter((r) => {
      if (rekapFilter === 'top10' && !r.isFinalist) return false;
      if (
        rekapFilter === 'calibrate' &&
        !((r.spread !== null && r.spread > CALIBRATION_THRESHOLD) || r.complianceFlagged)
      )
        return false;
      if (!q) return true;
      return (
        r.team.team_code.toLowerCase().includes(q) ||
        r.team.team_name.toLowerCase().includes(q) ||
        r.team.institution.toLowerCase().includes(q)
      );
    });
  }, [leaderboardRows, rekapSearch, rekapFilter]);

  // Kalibrasi & Kepatuhan lintas kategori (nilai mentah, hanya submitted untuk selisih)
  const reviewRows = useMemo(() => {
    const out: {
      cat: Category;
      row: ReturnType<typeof computeCategoryRanking>['rows'][number];
      reasons: string[];
    }[] = [];
    for (const cat of onlineCats) {
      for (const row of computeCategoryRanking(cat, teams, onlineScores, allocations, scoreMode).rows) {
        const reasons: string[] = [];
        if (row.spread !== null && row.spread > CALIBRATION_THRESHOLD) {
          reasons.push(`Selisih ${row.spread.toFixed(1)} poin`);
        }
        const flagged = row.allScores.filter((s) => isComplianceFlagged(s.compliance_status));
        for (const s of flagged) {
          const j = judges.find((x) => x.id === s.judge_id);
          reasons.push(`${judgeCodeFor(j)}: ${s.compliance_status}`);
        }
        if (reasons.length > 0) out.push({ cat, row, reasons });
      }
    }
    return out;
  }, [onlineCats, teams, onlineScores, judges, allocations, scoreMode]);

  const reviewOpenCount = reviewRows.filter((r) => !r.row.team.is_disqualified).length;

  const exportRekap = () => {
    if (!activeRekapCat) return;
    const headers = [
      'Rank',
      'Grup',
      'Kode Tim',
      'Nama Tim',
      'Instansi',
      ...activeRekapJudges.map((j) => `${judgeCodeFor(j)} (${j.name})`),
      'Jml Juri (Submit)',
      'Rata-Rata Mentah',
      'Avg Z-Score',
      'Skor Z-Normalized',
      'Selisih Max-Min',
      'Status',
      'Flag Kepatuhan',
      'Alasan Diskualifikasi',
      'Nilai Final Offline',
      'Skor Akhir (40%+60%)',
      'Rank Final',
    ];
    const rows = filteredLeaderboard.map((r) => [
      r.rank ?? '-',
      r.team.group_name || '-',
      r.team.team_code,
      r.team.team_name,
      r.team.institution,
      ...activeRekapJudges.map((j) =>
        r.perJudgeState[j.id] === 'submitted' ? r.perJudge[j.id] ?? '' : ''
      ),
      r.judgeCount,
      r.avg ?? '',
      r.avgZ ?? '',
      r.zScaled ?? '',
      r.spread ?? '',
      r.status,
      r.complianceFlagged ? 'Ya' : '',
      r.team.disqualified_reason || '',
      r.team.final_offline_score ?? '',
      r.finalTotal ?? '',
      r.finalRank ?? '',
    ]);
    downloadCsv(`Rekap_${activeRekapCat.short_name}_${scoreMode}_BRC2026.csv`, headers, rows);
  };

  const navItems: { id: AdminSection; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Ringkasan', icon: <LayoutGrid className="h-4 w-4" /> },
    {
      id: 'attendance',
      label: 'Kehadiran & QR',
      icon: <QrCode className="h-4 w-4" />,
      badge: teams.filter((t) => t.is_present || t.checked_in_at).length,
    },
    { id: 'allocations', label: 'Alokasi Juri (3 Hari)', icon: <Users className="h-4 w-4" /> },
    { id: 'rekap', label: 'Rekap & Peringkat', icon: <Award className="h-4 w-4" /> },
    {
      id: 'kalibrasi',
      label: 'Kalibrasi & Kepatuhan',
      icon: <ShieldAlert className="h-4 w-4" />,
      badge: reviewOpenCount,
    },
    { id: 'files', label: 'Tim & Berkas', icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: 'arena', label: 'Arena Luring', icon: <Swords className="h-4 w-4" /> },
    { id: 'accounts', label: 'Akun & Kredensial', icon: <KeyRound className="h-4 w-4" /> },
    { id: 'audit', label: 'Audit Log', icon: <History className="h-4 w-4" /> },
  ];

  // Detail Tim Modal data
  const detailTeam = detailTeamId ? teams.find((t) => t.id === detailTeamId) || null : null;
  const detailCat = detailTeam ? categories.find((c) => c.id === detailTeam.category_id) : undefined;
  const detailRubric = detailCat ? getRubric(detailCat.rubric_type) : [];
  const detailPanel = detailTeam
    ? allocations
        .filter((a) => a.team_id === detailTeam.id)
        .map((a) => judges.find((j) => j.id === a.judge_id))
        .filter((j): j is Judge => Boolean(j))
    : [];
  const detailScores = detailTeam ? onlineScores.filter((s) => s.team_id === detailTeam.id) : [];
  const detailPanelAll = [
    ...detailPanel,
    ...detailScores
      .filter((s) => !detailPanel.some((j) => j.id === s.judge_id))
      .map((s) => judges.find((j) => j.id === s.judge_id))
      .filter((j): j is Judge => Boolean(j)),
  ];
  const detailLogs = detailTeam
    ? auditLogs.filter((l) => l.entity_id === detailTeam.id).slice(0, 20)
    : [];
  const detailCatRow =
    detailTeam && detailCat
      ? computeCategoryRanking(detailCat, teams, onlineScores, allocations, scoreMode).rows.find(
          (r) => r.team.id === detailTeam.id
        )
      : undefined;

  const openDetail = (teamId: string) => {
    setDetailTeamId(teamId);
    setDisqReason('');
  };

  const submitDisqualification = async (isDisq: boolean) => {
    if (!detailTeam) return;
    if (isDisq && disqReason.trim().length < 5) return;
    setSavingDisq(true);
    try {
      await onSetDisqualification(detailTeam.id, isDisq, isDisq ? disqReason.trim() : '');
      setDisqReason('');
    } finally {
      setSavingDisq(false);
    }
  };

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      [l.actor_name, l.action, l.entity, l.entity_id, l.details].some((v) =>
        (v || '').toLowerCase().includes(q)
      )
    );
  }, [auditLogs, auditSearch]);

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
      'Batas Akhir Penjurian: 5 Des 2026 pukul 15.00 WIB | Pengumuman 15 Finalis: 5 Des 2026 pukul 21.00 WIB',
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
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.badge ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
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
                    Tim Online Dinilai Lengkap
                  </p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-[#0B1F33] tabular-nums">
                    {completeOnlineTeamsCount}
                    <span className="text-sm font-normal text-neutral-400"> / {onlineTeams.length}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Lengkap 3 juri · {scoredOnlineTeamsCount} sudah ada nilai
                    {draftScoresCount > 0 ? ` · ${draftScoresCount} draft` : ''}
                  </p>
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

              <div
                className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                  settings.round_locked ? 'border-[#0B1F33] bg-[#0B1F33]/[0.03]' : 'border-neutral-200 bg-white'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      settings.round_locked ? 'bg-[#0B1F33] text-white' : 'bg-neutral-100 text-neutral-500'
                    }`}
                  >
                    {settings.round_locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-neutral-900">
                      Kunci Babak Penyisihan {settings.round_locked ? '(Terkunci)' : '(Terbuka)'}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {settings.round_locked
                        ? 'Juri tidak bisa mengubah nilai. Peringkat dan 15 finalis per kategori menjadi resmi.'
                        : `Juri masih bisa mengisi dan mengedit nilai. ${completeOnlineTeamsCount}/${onlineTeams.length} tim sudah lengkap 3 juri, ${reviewOpenCount} perlu ditinjau.`}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {lockConfirm && !settings.round_locked ? (
                    <>
                      <span className="text-[11px] text-neutral-500">Yakin kunci?</span>
                      <button
                        onClick={() => setLockConfirm(false)}
                        className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-600"
                      >
                        Batal
                      </button>
                      <button
                        onClick={async () => {
                          setLockConfirm(false);
                          await onToggleSetting('round_locked', true);
                        }}
                        className="rounded-full bg-[#0B1F33] px-4 py-1.5 text-xs font-medium text-white"
                      >
                        Ya, Kunci
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        settings.round_locked ? onToggleSetting('round_locked', false) : setLockConfirm(true)
                      }
                      className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                        settings.round_locked
                          ? 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
                          : 'bg-[#0B1F33] text-white hover:bg-[#14304d]'
                      }`}
                    >
                      {settings.round_locked ? 'Buka Kunci' : 'Kunci Babak'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-900">
                    Publikasikan Pengumuman 15 Finalis ke Portal Peserta
                  </p>
                  <p className="text-xs text-neutral-500">
                    Batas akhir penjurian: <b>5 Des 2026 pukul 15.00 WIB</b> &middot; Jadwal publikasi resmi: <b>5 Des 2026 pukul 21.00 WIB</b>.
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
                        const allocTeamIds = new Set(
                          allocations.filter((a) => a.judge_id === j.id).map((a) => a.team_id)
                        );
                        const scopeIds = allocTeamIds;
                        const total = scopeIds.size;
                        const done = new Set(
                          submittedScores
                            .filter((s) => s.judge_id === j.id && scopeIds.has(s.team_id))
                            .map((s) => s.team_id)
                        ).size;
                        const drafts = new Set(
                          onlineScores
                            .filter(
                              (s) =>
                                s.judge_id === j.id &&
                                scopeIds.has(s.team_id) &&
                                (s.status || 'submitted') === 'draft'
                            )
                            .map((s) => s.team_id)
                        ).size;
                        const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
                        return (
                          <tr key={j.id} className="hover:bg-neutral-50/70">
                            <td className="px-5 py-2.5 font-medium text-neutral-700">
                              {cat?.short_name}
                            </td>
                            <td className="px-4 py-2.5 text-neutral-500 font-mono">{judgeCodeFor(j)}</td>
                            <td className="px-4 py-2.5 font-medium text-neutral-900">{j.name}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-neutral-700">
                              {done} / {total} tim
                              {drafts > 0 && (
                                <span className="ml-1.5 text-[10px] text-amber-700">+{drafts} draft</span>
                              )}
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
                    Ringkasan Beban Kerja per Orang (Lintas Kategori, Batas Akhir 5 Des 2026 · 15.00 WIB)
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
                                  <option value={3}>Hari 3 (maks 5 Des 15.00)</option>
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
                    Hanya nilai Terkirim dari juri yang dialokasikan yang dihitung. Metode resmi:{' '}
                    <b>{SCORE_METHOD_LABEL[scoreMode]}</b>. Tie-breaker:{' '}
                    {scoreMode === 'zscore' ? 'rata-rata Z' : 'rata-rata'}, lalu kriteria bobot terbesar, lalu
                    selisih terkecil. Klik nama tim untuk detail.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {methodConfirm ? (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      <span>
                        Jadikan <b>{SCORE_METHOD_LABEL[methodConfirm]}</b> metode resmi? Peringkat &amp; finalis di
                        semua halaman ikut berubah.
                      </span>
                      <button
                        onClick={() => setMethodConfirm(null)}
                        className="rounded-md border border-neutral-300 bg-white px-2 py-1 font-medium text-neutral-600"
                      >
                        Batal
                      </button>
                      <button
                        onClick={async () => {
                          const m = methodConfirm;
                          setMethodConfirm(null);
                          await onSetScoreMethod(m);
                        }}
                        className="rounded-md bg-[#0B1F33] px-2.5 py-1 font-medium text-white"
                      >
                        Ya, Terapkan
                      </button>
                    </div>
                  ) : (
                    <div
                      className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-xs"
                      title="Metode resmi penentuan peringkat (berlaku di Admin, Portal Peserta, dan Leaderboard)"
                    >
                      {(['raw', 'zscore'] as const).map((m) => (
                        <button
                          key={m}
                          disabled={settings.results_published}
                          title={
                            settings.results_published
                              ? 'Hasil sudah dipublikasikan. Sembunyikan hasil dulu untuk mengganti metode.'
                              : undefined
                          }
                          onClick={() => m !== scoreMode && setMethodConfirm(m)}
                          className={`rounded-md px-3 py-1.5 font-medium transition disabled:cursor-not-allowed ${
                            scoreMode === m ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
                          }`}
                        >
                          {m === 'raw' ? 'Nilai Mentah' : 'Normalisasi Z-Score'}
                        </button>
                      ))}
                    </div>
                  )}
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
                      ['calibrate', 'Perlu Tinjauan'],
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

              {activeRanking && (
                <div
                  className={`rounded-xl border px-4 py-3 text-xs ${
                    activeRanking.isComplete
                      ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                      : 'border-amber-200 bg-amber-50/70 text-amber-900'
                  }`}
                >
                  <p className="font-semibold">
                    {activeRanking.isComplete
                      ? `Penilaian lengkap: ${activeRanking.completeTeams}/${activeRanking.totalTeams} tim. Peringkat & finalis bersifat resmi.`
                      : `Penilaian belum lengkap: ${activeRanking.completeTeams}/${activeRanking.totalTeams} tim. Peringkat masih sementara dan finalis belum ditetapkan.`}
                  </p>
                  {activeRanking.warnings.filter((w) => !w.includes('belum lengkap dinilai')).length > 0 && (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                      {activeRanking.warnings
                        .filter((w) => !w.includes('belum lengkap dinilai'))
                        .map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-3 py-3 text-center">Rank</th>
                      <th className="px-3 py-3">Tim</th>
                      {activeRekapJudges.map((j) => (
                        <th key={j.id} className="px-3 py-3 text-center">
                          {judgeCodeFor(j)}
                          <div className="text-[10px] font-normal normal-case text-neutral-400">
                            {j.name.split(',')[0]}
                          </div>
                        </th>
                      ))}
                      <th className="px-3 py-3 text-center">Juri</th>
                      <th className="px-3 py-3 text-center">
                        {scoreMode === 'zscore' ? 'Final (Z-Norm)' : 'Rata-Rata'}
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
                      const isFinalistRow = r.isFinalist;
                      return (
                        <tr
                          key={r.team.id}
                          className={`hover:bg-neutral-50/70 ${r.team.is_disqualified ? 'opacity-70' : ''}`}
                        >
                          <td className="px-3 py-2.5 text-center font-mono font-semibold text-neutral-800">
                            {r.rank ?? '-'}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => openDetail(r.team.id)}
                              className="group text-left"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] text-neutral-500">
                                  {r.team.team_code}
                                </span>
                                <span className="font-medium text-neutral-900 group-hover:text-[#0B1F33] group-hover:underline">
                                  {r.team.team_name}
                                </span>
                                {r.complianceFlagged && (
                                  <span
                                    title="Ada juri yang menandai status kepatuhan tidak sesuai"
                                    className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                                  >
                                    <AlertTriangle className="h-3 w-3" />
                                    Kepatuhan
                                  </span>
                                )}
                                {isLateSubmission(r.team.committee_notes) && (
                                  <span
                                    title="Tim terlambat mengumpulkan karya"
                                    className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700"
                                  >
                                    Telat
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-neutral-400">{r.team.institution}</p>
                            </button>
                          </td>
                          {activeRekapJudges.map((j) => {
                            const st = r.perJudgeState[j.id];
                            const v = r.perJudge[j.id];
                            return (
                              <td
                                key={j.id}
                                className="px-3 py-2.5 text-center font-mono tabular-nums text-neutral-600"
                              >
                                {st === 'submitted' && v !== null ? (
                                  v.toFixed(2)
                                ) : st === 'draft' ? (
                                  <span className="text-[10px] font-sans text-amber-700">draft</span>
                                ) : (
                                  <span className="text-neutral-300">-</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5 text-center font-mono text-neutral-500">
                            {r.judgeCount}/{r.expectedJudges || 3}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-[#0B1F33]">
                            {r.score !== null ? (
                              <div>
                                <span>{r.score.toFixed(2)}</span>
                                {scoreMode === 'zscore' && r.avgZ !== null && (
                                  <div className="text-[10px] font-normal text-neutral-400">
                                    z={r.avgZ >= 0 ? `+${r.avgZ.toFixed(3)}` : r.avgZ.toFixed(3)} · mentah{' '}
                                    {r.avg?.toFixed(2)}
                                  </div>
                                )}
                                {scoreMode === 'raw' && r.avgZ !== null && (
                                  <div className="text-[10px] font-normal text-neutral-400">
                                    z={r.avgZ >= 0 ? `+${r.avgZ.toFixed(3)}` : r.avgZ.toFixed(3)}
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
                                  r.spread > CALIBRATION_THRESHOLD
                                    ? 'inline-flex items-center gap-1 font-semibold text-red-700'
                                    : 'text-neutral-500'
                                }
                              >
                                {r.spread > CALIBRATION_THRESHOLD && <AlertCircle className="h-3 w-3" />}
                                {r.spread.toFixed(1)}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[r.status]}`}
                            >
                              {r.status === 'Sebagian' ? `Sebagian (${r.judgeCount}/${r.expectedJudges || 3})` : r.status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.01}
                              value={draftVal}
                              disabled={!isFinalistRow && draftVal === ''}
                              title={isFinalistRow ? 'Nilai final offline' : 'Hanya untuk finalis'}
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
                              className="w-16 rounded border border-neutral-300 px-1.5 py-1 text-center font-mono text-xs focus:border-[#0B1F33] focus:outline-none disabled:border-neutral-100 disabled:bg-neutral-50"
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
                          {st
                            ? `n=${st.n} · μ=${st.mean} · σ=${st.std}${
                                !st.normalizable ? ' · σ=0 (z=0)' : st.lowSample ? ' · sampel kecil' : ''
                              }`
                            : 'Belum ada nilai'}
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
                      <th className="px-3 py-3">Dokumen Pendukung</th>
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
                        const d = linkDrafts[t.id] || {
                          doc_url: t.doc_url,
                          video_url: t.video_url,
                          supporting_doc_url: t.supporting_doc_url || '',
                        };
                        const dirty = Boolean(linkDrafts[t.id]);
                        return (
                          <tr key={t.id} className={dirty ? 'bg-amber-50/30' : 'hover:bg-neutral-50/70'}>
                            <td className="px-4 py-2.5 font-mono font-semibold text-neutral-800">
                              {t.team_code}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-neutral-900">{t.team_name}</span>
                                {isLateSubmission(t.committee_notes) && (
                                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                    Telat
                                  </span>
                                )}
                              </div>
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
                                className="w-full min-w-[180px] rounded border border-neutral-300 px-2 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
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
                                className="w-full min-w-[180px] rounded border border-neutral-300 px-2 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                type="text"
                                value={d.supporting_doc_url}
                                onChange={(e) =>
                                  setLinkDrafts((prev) => ({
                                    ...prev,
                                    [t.id]: { ...d, supporting_doc_url: e.target.value },
                                  }))
                                }
                                placeholder="Link / catatan dokumen pendukung..."
                                className="w-full min-w-[180px] rounded border border-neutral-300 px-2 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                disabled={!dirty || savingTeamId === t.id}
                                onClick={async () => {
                                  setSavingTeamId(t.id);
                                  try {
                                    await onSaveLinks(
                                      t.id,
                                      d.doc_url.trim(),
                                      d.video_url.trim(),
                                      d.supporting_doc_url.trim()
                                    );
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
                      const jCode = JUDGE_UNIVERSAL_CODES[acc.id];
                      const msg = `Akses Portal Penjurian BRC 2026\nNama: ${acc.full_name}\nRole: ${acc.role === 'admin' ? 'Panitia' : `Dewan Juri${jCode ? ` (${jCode})` : ''}`}\nUsername: ${acc.username}\nPassword: ${acc.access_pin}\nBatas akhir penjurian: 5 Des 2026 pukul 15.00 WIB`;
                      return (
                        <tr key={acc.id} className="hover:bg-neutral-50/70">
                          <td className="px-4 py-2.5 text-neutral-500">
                            <span className="capitalize">{acc.role}</span>
                            {JUDGE_UNIVERSAL_CODES[acc.id] && (
                              <span className="ml-1.5 rounded bg-[#0B1F33]/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0B1F33]">
                                {JUDGE_UNIVERSAL_CODES[acc.id]}
                              </span>
                            )}
                          </td>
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
          {section === 'kalibrasi' && (
            <>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Kalibrasi &amp; Kepatuhan
                </h1>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Tim dengan selisih nilai antar juri lebih dari {CALIBRATION_THRESHOLD} poin, atau ditandai juri
                  tidak sesuai ketentuan. Penandaan juri tidak otomatis mendiskualifikasi; keputusan ada di panitia.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Perlu Kalibrasi</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-red-700 tabular-nums">
                    {reviewRows.filter((r) => r.row.spread !== null && r.row.spread > CALIBRATION_THRESHOLD).length}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">Selisih max-min &gt; {CALIBRATION_THRESHOLD}</p>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Flag Kepatuhan</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
                    {reviewRows.filter((r) => r.row.complianceFlagged).length}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">Status kepatuhan bukan "Sesuai"</p>
                </div>
                <div className="rounded-xl border border-neutral-200 bg-white p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">Diskualifikasi</p>
                  <p className="mt-2 font-mono text-2xl font-semibold text-neutral-900 tabular-nums">
                    {onlineTeams.filter((t) => t.is_disqualified).length}
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">Diputuskan panitia</p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-3 py-3">Tim</th>
                      <th className="px-3 py-3 text-center">Juri</th>
                      <th className="px-3 py-3 text-center">Rata-Rata</th>
                      <th className="px-3 py-3">Temuan</th>
                      <th className="px-3 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {reviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-10 text-center text-xs text-neutral-400">
                          Belum ada tim yang perlu ditinjau.
                        </td>
                      </tr>
                    ) : (
                      reviewRows.map(({ cat, row, reasons }) => (
                        <tr key={row.team.id} className="hover:bg-neutral-50/70">
                          <td className="px-4 py-2.5 font-medium text-neutral-700">{cat.short_name}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-neutral-500">{row.team.team_code}</span>
                              <span className="font-medium text-neutral-900">{row.team.team_name}</span>
                            </div>
                            <p className="text-[11px] text-neutral-400">{row.team.group_name || '-'}</p>
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono text-neutral-500">{row.judgeCount}/3</td>
                          <td className="px-3 py-2.5 text-center font-mono font-semibold text-[#0B1F33]">
                            {row.score !== null ? row.score.toFixed(2) : '-'}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {reasons.map((rs, i) => (
                                <span
                                  key={i}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    rs.startsWith('Selisih') ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {rs}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[row.status]}`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              onClick={() => openDetail(row.team.id)}
                              className="rounded-md bg-[#0B1F33] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#14304d]"
                            >
                              Tinjau
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {section === 'audit' && (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-neutral-900">Audit Log</h1>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Jejak setiap submit/edit nilai juri, kunci babak, publikasi, diskualifikasi, dan perubahan grup.
                    Menampilkan 100 entri terbaru.
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Cari aktor, aksi, tim..."
                    className="rounded-md border border-neutral-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-3">Waktu</th>
                      <th className="px-3 py-3">Aktor</th>
                      <th className="px-3 py-3">Aksi</th>
                      <th className="px-3 py-3">Objek</th>
                      <th className="px-4 py-3">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filteredAudit.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-10 text-center text-xs text-neutral-400">
                          Belum ada aktivitas tercatat.
                        </td>
                      </tr>
                    ) : (
                      filteredAudit.map((l, i) => (
                        <tr key={l.id || i} className="hover:bg-neutral-50/70 align-top">
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-neutral-500">
                            {formatWib(l.created_at)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-neutral-900">{l.actor_name}</div>
                            <div className="text-[10px] uppercase tracking-wider text-neutral-400">{l.actor_role}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-neutral-700">
                              {l.action}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-neutral-600">
                            {l.entity}
                            {l.entity_id ? (
                              teams.some((t) => t.id === l.entity_id) ? (
                                <button
                                  onClick={() => openDetail(l.entity_id)}
                                  className="ml-1 text-[#0B1F33] hover:underline"
                                >
                                  {l.entity_id}
                                </button>
                              ) : (
                                <span className="ml-1">{l.entity_id}</span>
                              )
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 text-neutral-600">{l.details}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {section === 'attendance' && (
            <AdminAttendancePanel
              account={account}
              categories={categories}
              teams={teams}
              scheduleConfig={settings.checkin_schedules}
              realtimeConnected={realtimeConnected}
              onRefreshAttendance={onRefreshAttendance}
              onSaveScheduleConfig={onSaveCheckInSchedules}
              onSetTeamAttendance={onSetTeamAttendance}
            />
          )}
        </div>
      </main>

      {/* DETAIL TIM MODAL */}
      {detailTeam && detailCat && (
        <div
          onClick={() => setDetailTeamId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-neutral-100 bg-white px-6 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#0B1F33] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    {detailTeam.team_code}
                  </span>
                  <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] text-neutral-600">
                    {detailCat.short_name} · {detailTeam.group_name || '-'}
                  </span>
                  {detailCatRow && (
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[detailCatRow.status]}`}
                    >
                      {detailCatRow.status}
                      {detailCatRow.rank ? ` · #${detailCatRow.rank}` : ''}
                    </span>
                  )}
                  {isLateSubmission(detailTeam.committee_notes) && (
                    <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                      Telat Mengumpulkan
                    </span>
                  )}
                </div>
                <h2 className="mt-1.5 text-lg font-semibold text-neutral-900">{detailTeam.team_name}</h2>
                <p className="text-xs text-neutral-500">{detailTeam.institution}</p>
              </div>
              <div className="flex items-center gap-2">
                {detailTeam.doc_url && (
                  <a
                    href={detailTeam.doc_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    Berkas <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {detailTeam.video_url && (
                  <a
                    href={detailTeam.video_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    Video <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  onClick={() => setDetailTeamId(null)}
                  className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-6 p-6">
              {/* Per-criterion side-by-side */}
              <div className="overflow-x-auto rounded-xl border border-neutral-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-2.5">Kriteria</th>
                      {detailPanelAll.map((j) => {
                        const s = detailScores.find((x) => x.judge_id === j.id);
                        return (
                          <th key={j.id} className="px-3 py-2.5 text-center">
                            {judgeCodeFor(j)}
                            <div className="text-[10px] font-normal normal-case text-neutral-400">
                              {j.name.split(',')[0]}
                            </div>
                            <div
                              className={`mt-0.5 text-[10px] font-medium normal-case ${
                                !s
                                  ? 'text-neutral-400'
                                  : (s.status || 'submitted') === 'submitted'
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {!s ? 'Belum' : (s.status || 'submitted') === 'submitted' ? 'Terkirim' : 'Draft'}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {detailRubric.map((c) => (
                      <tr key={c.key}>
                        <td className="px-4 py-2">
                          <span className="mr-1.5 font-mono text-[10px] text-neutral-400">{c.code}</span>
                          <span className="text-neutral-800">{c.label}</span>
                          <span className="ml-1 font-mono text-[10px] text-neutral-400">({c.weightLabel})</span>
                        </td>
                        {detailPanelAll.map((j) => {
                          const s = detailScores.find((x) => x.judge_id === j.id);
                          const v = s?.criteria_scores?.[c.key];
                          return (
                            <td key={j.id} className="px-3 py-2 text-center font-mono tabular-nums text-neutral-700">
                              {v !== undefined && v !== null ? v : '-'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    <tr className="bg-neutral-50 font-semibold">
                      <td className="px-4 py-2.5 text-neutral-900">Total Tertimbang</td>
                      {detailPanelAll.map((j) => {
                        const s = detailScores.find((x) => x.judge_id === j.id);
                        return (
                          <td key={j.id} className="px-3 py-2.5 text-center font-mono text-[#0B1F33]">
                            {s ? Number(s.total_score).toFixed(2) : '-'}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>

              {detailCatRow && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    ['Rata-Rata (Terkirim)', detailCatRow.score !== null ? detailCatRow.score.toFixed(2) : '-'],
                    ['Jumlah Juri', `${detailCatRow.judgeCount}/3`],
                    ['Selisih Max-Min', detailCatRow.spread !== null ? detailCatRow.spread.toFixed(1) : '-'],
                    ['Peringkat', detailCatRow.rank ? `#${detailCatRow.rank}` : '-'],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-neutral-200 px-3 py-2.5">
                      <p className="text-[10px] uppercase tracking-wider text-neutral-400">{k}</p>
                      <p className="mt-0.5 font-mono text-base font-semibold text-neutral-900">{v}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Compliance & notes per judge */}
              <div>
                <p className="text-xs font-semibold text-neutral-800">Status Kepatuhan &amp; Catatan Juri</p>
                <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
                  {detailPanelAll.map((j) => {
                    const s = detailScores.find((x) => x.judge_id === j.id);
                    const flagged = s ? isComplianceFlagged(s.compliance_status) : false;
                    return (
                      <div
                        key={j.id}
                        className={`rounded-lg border px-3 py-2.5 text-xs ${
                          flagged ? 'border-amber-200 bg-amber-50/60' : 'border-neutral-200'
                        }`}
                      >
                        <p className="font-medium text-neutral-800">
                          <span className="mr-1 font-mono text-[10px] text-neutral-400">{judgeCodeFor(j)}</span>
                          {j.name.split(',')[0]}
                        </p>
                        <p className={`mt-1 font-medium ${flagged ? 'text-amber-800' : 'text-neutral-600'}`}>
                          {s ? s.compliance_status || '-' : 'Belum menilai'}
                        </p>
                        {s?.feedback && (
                          <p className="mt-1.5 whitespace-pre-line leading-relaxed text-neutral-600">{s.feedback}</p>
                        )}
                        {s?.updated_at && (
                          <p className="mt-1.5 font-mono text-[10px] text-neutral-400">
                            Diperbarui {formatWib(s.updated_at)}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Disqualification (Admin decision) */}
              <div
                className={`rounded-xl border p-4 ${
                  detailTeam.is_disqualified ? 'border-red-200 bg-red-50/50' : 'border-neutral-200'
                }`}
              >
                <p className="text-xs font-semibold text-neutral-900">Keputusan Diskualifikasi (Panitia)</p>
                {detailTeam.is_disqualified ? (
                  <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-red-800">
                      Tim didiskualifikasi. Alasan: <b>{detailTeam.disqualified_reason || '-'}</b>
                    </p>
                    <button
                      disabled={savingDisq || settings.round_locked}
                      onClick={() => submitDisqualification(false)}
                      className="shrink-0 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                    >
                      Batalkan Diskualifikasi
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={disqReason}
                      onChange={(e) => setDisqReason(e.target.value)}
                      placeholder="Alasan wajib diisi (misal: Similarity Turnitin 34% > 20%)"
                      className="flex-1 rounded-md border border-neutral-300 px-3 py-1.5 text-xs focus:border-[#0B1F33] focus:outline-none"
                    />
                    <button
                      disabled={savingDisq || disqReason.trim().length < 5 || settings.round_locked}
                      onClick={() => submitDisqualification(true)}
                      className="shrink-0 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-40"
                    >
                      Diskualifikasi Tim
                    </button>
                  </div>
                )}
                {settings.round_locked && (
                  <p className="mt-2 text-[11px] text-neutral-500">
                    Babak terkunci. Buka kunci di Ringkasan untuk mengubah keputusan.
                  </p>
                )}
              </div>

              {/* Team audit trail */}
              <div>
                <p className="text-xs font-semibold text-neutral-800">Riwayat Perubahan Tim</p>
                {detailLogs.length === 0 ? (
                  <p className="mt-2 text-xs text-neutral-400">Belum ada riwayat.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                    {detailLogs.map((l, i) => (
                      <li key={l.id || i} className="flex flex-col gap-0.5 px-3 py-2 text-xs sm:flex-row sm:gap-3">
                        <span className="shrink-0 font-mono text-[11px] text-neutral-400 sm:w-32">
                          {formatWib(l.created_at)}
                        </span>
                        <span className="shrink-0 font-medium text-neutral-800 sm:w-40">{l.actor_name}</span>
                        <span className="text-neutral-600">
                          <span className="mr-1.5 font-mono text-[10px] font-semibold text-neutral-500">{l.action}</span>
                          {l.details}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
