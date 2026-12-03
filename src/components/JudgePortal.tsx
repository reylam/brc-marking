import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Info,
  Lock,
  LogOut,
  Save,
  Search,
  Send,
  Video,
  X,
} from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import {
  CALIBRATION_SCALE,
  calculateAiotSubtotals,
  calculateWeightedTotal,
  COMPLIANCE_OPTIONS,
  getCalibrationLabel,
  getRubric,
  isComplianceFlagged,
  JUDGE_UNIVERSAL_CODES,
} from '../lib/rubrics';
import type {
  ArenaResult,
  Category,
  Judge,
  OnlineScore,
  PortalAccount,
  PortalSettings,
  RubricCriterion,
  Team,
  TeamAllocation,
} from '../types';
import { ArenaConsole } from './ArenaConsole';

interface JudgePortalProps {
  account: PortalAccount;
  categories: Category[];
  judges: Judge[];
  teams: Team[];
  onlineScores: OnlineScore[];
  arenaResults: ArenaResult[];
  allocations: TeamAllocation[];
  settings: PortalSettings;
  onSaveOnlineScore: (score: OnlineScore, silent?: boolean) => Promise<void>;
  onSaveArena: (result: ArenaResult) => Promise<void>;
  onLogout: () => void;
}

const DEADLINE_ISO = '2026-12-04T17:00:00+07:00';

interface TeamSubmissionMeta {
  status_karya?: string;
  surat_pernyataan?: string;
  dokumen_pendukung?: string;
  late_submission?: boolean;
}

function parseTeamSubmissionMeta(notes?: string): TeamSubmissionMeta {
  if (!notes) return {};
  try {
    const parsed = JSON.parse(notes);
    if (parsed && typeof parsed === 'object') return parsed as TeamSubmissionMeta;
  } catch {
    // ignore non-JSON notes
  }
  return {};
}

function extractFirstUrl(text?: string): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s]+/i);
  return match ? match[0] : null;
}

function getCountdownText(): string {
  const diff = new Date(DEADLINE_ISO).getTime() - Date.now();
  if (diff <= 0) return 'Batas waktu telah berakhir';
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  if (days > 0) return `${days}h ${hours}j ${mins}m tersisa`;
  return `${hours}j ${mins}m tersisa`;
}

export const JudgePortal: React.FC<JudgePortalProps> = ({
  account,
  categories,
  judges,
  teams,
  onlineScores,
  arenaResults,
  allocations,
  settings,
  onSaveOnlineScore,
  onSaveArena,
  onLogout,
}) => {
  const myOnlineAssignments = useMemo(
    () => judges.filter((j) => j.account_id === account.id && j.round === 'online'),
    [judges, account.id]
  );
  const myArenaAssignments = useMemo(
    () => judges.filter((j) => j.account_id === account.id && j.round === 'arena'),
    [judges, account.id]
  );

  const [modeView, setModeView] = useState<'online' | 'arena'>(
    myOnlineAssignments.length > 0 ? 'online' : 'arena'
  );
  const [activeAssignmentId, setActiveAssignmentId] = useState<string>(
    myOnlineAssignments[0]?.id || ''
  );
  const [showGuide, setShowGuide] = useState(false);
  const [countdown, setCountdown] = useState(getCountdownText);

  useEffect(() => {
    const id = setInterval(() => setCountdown(getCountdownText()), 30000);
    return () => clearInterval(id);
  }, []);

  const activeAssignment =
    myOnlineAssignments.find((j) => j.id === activeAssignmentId) || myOnlineAssignments[0];
  const activeCategory = categories.find((c) => c.id === activeAssignment?.category_id);

  const myArenaCategories = useMemo(
    () => categories.filter((c) => myArenaAssignments.some((a) => a.category_id === c.id)),
    [categories, myArenaAssignments]
  );

  const myAllocationMap = useMemo(() => {
    const m = new Map<string, TeamAllocation>();
    for (const a of allocations) {
      if (a.judge_id === activeAssignment?.id) m.set(a.team_id, a);
    }
    return m;
  }, [allocations, activeAssignment?.id]);

  // Strict panel-scoped team list
  const catTeams = useMemo(() => {
    const allInCat = teams.filter((t) => t.category_id === activeCategory?.id);
    if (myAllocationMap.size === 0) return [];
    return allInCat.filter((t) => myAllocationMap.has(t.id));
  }, [teams, activeCategory?.id, myAllocationMap]);

  const myGroups = useMemo(() => {
    const set = new Set<string>();
    for (const a of myAllocationMap.values()) {
      if (a.group_name) set.add(a.group_name);
    }
    return Array.from(set).sort();
  }, [myAllocationMap]);

  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [dayFilter, setDayFilter] = useState<0 | 1 | 2 | 3>(0);
  const [statusFilter, setStatusFilter] = useState<'all' | 'unsubmitted' | 'submitted'>('all');
  const [selectedTeamId, setSelectedTeamId] = useState('');

  // Form state: string map so blank inputs stay genuinely empty for draft validation
  const [criteriaInputs, setCriteriaInputs] = useState<Record<string, string>>({});
  const [compliance, setCompliance] = useState('');
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState('');
  const [savingMode, setSavingMode] = useState<'draft' | 'submit' | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const dirtyRef = useRef(false);

  useEffect(() => {
    setGroupFilter('all');
    setDayFilter(0);
    setStatusFilter('all');
  }, [activeAssignment?.id]);

  const myScoreMap = useMemo(() => {
    const m = new Map<string, OnlineScore>();
    for (const s of onlineScores) {
      if (s.judge_id === activeAssignment?.id) m.set(s.team_id, s);
    }
    return m;
  }, [onlineScores, activeAssignment?.id]);

  const submittedCount = useMemo(
    () => Array.from(myScoreMap.values()).filter((s) => s.status === 'submitted').length,
    [myScoreMap]
  );

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catTeams.filter((t) => {
      const alloc = myAllocationMap.get(t.id);
      const sc = myScoreMap.get(t.id);
      if (groupFilter !== 'all' && alloc?.group_name !== groupFilter) return false;
      if (dayFilter !== 0 && alloc?.assigned_day !== dayFilter) return false;
      if (statusFilter === 'submitted' && sc?.status !== 'submitted') return false;
      if (statusFilter === 'unsubmitted' && sc?.status === 'submitted') return false;
      if (!q) return true;
      return (
        t.team_code.toLowerCase().includes(q) ||
        t.team_name.toLowerCase().includes(q) ||
        t.institution.toLowerCase().includes(q)
      );
    });
  }, [catTeams, search, groupFilter, dayFilter, statusFilter, myScoreMap, myAllocationMap]);

  useEffect(() => {
    if (!catTeams.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(catTeams[0]?.id || '');
    }
  }, [catTeams, selectedTeamId]);

  const activeTeam = catTeams.find((t) => t.id === selectedTeamId) || catTeams[0];
  const rubric = activeCategory ? getRubric(activeCategory.rubric_type) : [];
  const isAiot = activeCategory?.rubric_type === 'aiot';
  const complianceChoices = isAiot ? COMPLIANCE_OPTIONS.aiot : COMPLIANCE_OPTIONS.creative_robot;
  const existingScore = activeTeam ? myScoreMap.get(activeTeam.id) : undefined;
  const isLocked = settings.round_locked;

  // Load selected team's existing draft/submitted score into form
  useEffect(() => {
    if (!activeTeam || !activeAssignment || !activeCategory) return;
    dirtyRef.current = false;
    setFormError('');
    setAutosaveStatus('idle');
    const existing = myScoreMap.get(activeTeam.id);
    if (existing) {
      const map: Record<string, string> = {};
      for (const c of rubric) {
        const v = existing.criteria_scores?.[c.key];
        map[c.key] = v !== undefined && v !== null ? String(v) : '';
      }
      setCriteriaInputs(map);
      setCompliance(existing.compliance_status || complianceChoices[0]);
      setFeedback(existing.feedback || '');
    } else {
      const blank: Record<string, string> = {};
      for (const c of rubric) blank[c.key] = '';
      setCriteriaInputs(blank);
      setCompliance(complianceChoices[0]);
      setFeedback('');
    }
  }, [activeTeam?.id, activeAssignment?.id, activeCategory?.id]);

  // Convert string inputs -> numeric map (only filled values)
  const numericCriteria = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of rubric) {
      const raw = criteriaInputs[c.key];
      if (raw !== undefined && raw.trim() !== '') {
        const n = Math.round(Math.max(0, Math.min(100, Number(raw))));
        if (Number.isFinite(n)) out[c.key] = n;
      }
    }
    return out;
  }, [criteriaInputs, rubric]);

  const totalScore = activeCategory
    ? calculateWeightedTotal(activeCategory.rubric_type, numericCriteria)
    : 0;
  const aiotSub = isAiot ? calculateAiotSubtotals(numericCriteria) : null;
  const filledCount = Object.keys(numericCriteria).length;
  const allFilled = rubric.length > 0 && filledCount === rubric.length;
  const calibration = getCalibrationLabel(totalScore);
  const flaggedCompliance = isComplianceFlagged(compliance);

  const handleCriterionChange = (key: string, raw: string) => {
    if (isLocked) return;
    setFormError('');
    dirtyRef.current = true;
    if (raw === '') {
      setCriteriaInputs((prev) => ({ ...prev, [key]: '' }));
      return;
    }
    const n = Math.max(0, Math.min(100, Math.round(Number(raw))));
    setCriteriaInputs((prev) => ({ ...prev, [key]: Number.isFinite(n) ? String(n) : '' }));
  };

  // Debounced autosave draft (only when not locked and not already submitted)
  useEffect(() => {
    if (isLocked || !activeTeam || !activeAssignment || !activeCategory) return;
    if (!dirtyRef.current || filledCount === 0) return;
    if (existingScore?.status === 'submitted') return;

    const timer = setTimeout(async () => {
      setAutosaveStatus('saving');
      try {
        await onSaveOnlineScore(
          {
            team_id: activeTeam.id,
            judge_id: activeAssignment.id,
            category_id: activeCategory.id,
            status: 'draft',
            criteria_scores: numericCriteria,
            total_score: totalScore,
            similarity_check: isAiot && compliance === 'Similarity > 20%' ? '>20% (Diskualifikasi)' : '',
            compliance_status: compliance || complianceChoices[0],
            feedback: feedback.trim(),
          },
          true
        );
        dirtyRef.current = false;
        setAutosaveStatus('saved');
      } catch {
        setAutosaveStatus('idle');
      }
    }, 3000);

    return () => clearTimeout(timer);
  }, [
    criteriaInputs,
    compliance,
    feedback,
    isLocked,
    activeTeam?.id,
    activeAssignment?.id,
    activeCategory?.id,
  ]);

  const handleSave = async (mode: 'draft' | 'submit', advanceNext = false) => {
    if (isLocked || !activeTeam || !activeAssignment || !activeCategory) return;
    setFormError('');

    if (mode === 'submit') {
      if (!allFilled) {
        setFormError(
          `Semua kriteria penilaian wajib diisi sebelum Submit (${filledCount}/${rubric.length} terisi). Gunakan "Simpan Draft" jika belum selesai.`
        );
        return;
      }
      if (!compliance) {
        setFormError('Pilih status kepatuhan terlebih dahulu sebelum Submit.');
        return;
      }
      if (flaggedCompliance && feedback.trim().length < 5) {
        setFormError(
          'Catatan wajib diisi untuk menjelaskan alasan ketika status kepatuhan bukan "Sesuai".'
        );
        return;
      }
    }

    setSavingMode(mode);
    try {
      await onSaveOnlineScore({
        team_id: activeTeam.id,
        judge_id: activeAssignment.id,
        category_id: activeCategory.id,
        status: mode === 'submit' ? 'submitted' : 'draft',
        criteria_scores: numericCriteria,
        total_score: totalScore,
        similarity_check: isAiot && compliance === 'Similarity > 20%' ? '>20% (Diskualifikasi)' : isAiot ? '<=20% (Aman)' : '',
        compliance_status: compliance || complianceChoices[0],
        feedback: feedback.trim(),
      });
      dirtyRef.current = false;
      setAutosaveStatus('idle');
      if (advanceNext) {
        const idx = filteredTeams.findIndex((t) => t.id === activeTeam.id);
        if (idx >= 0 && idx + 1 < filteredTeams.length) {
          setSelectedTeamId(filteredTeams[idx + 1].id);
        }
      }
    } finally {
      setSavingMode(null);
    }
  };

  const renderCriterionRow = (item: RubricCriterion) => {
    const strVal = criteriaInputs[item.key] ?? '';
    const numVal = strVal === '' ? 0 : Number(strVal);
    const contrib = strVal === '' ? '-' : `+${(numVal * item.weight).toFixed(2)}`;

    return (
      <div
        key={item.key}
        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="max-w-lg">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-neutral-400">
              {item.code}
            </span>
            <span className="text-sm font-medium text-neutral-900">{item.label}</span>
            <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-neutral-600">
              {item.weightLabel}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-neutral-500">{item.description}</p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <input
            type="range"
            disabled={isLocked}
            min={0}
            max={100}
            step={1}
            value={numVal}
            onChange={(e) => handleCriterionChange(item.key, e.target.value)}
            className="h-1 w-28 cursor-pointer accent-[#0B1F33] disabled:opacity-40"
          />
          <input
            type="number"
            disabled={isLocked}
            min={0}
            max={100}
            step={1}
            placeholder="-"
            value={strVal}
            onChange={(e) => handleCriterionChange(item.key, e.target.value)}
            className="w-16 rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-center font-mono text-sm font-semibold text-neutral-900 tabular-nums focus:border-[#0B1F33] focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-500"
          />
          <span className="w-14 text-right font-mono text-xs text-neutral-400 tabular-nums">
            {contrib}
          </span>
        </div>
      </div>
    );
  };

  const universalCode = JUDGE_UNIVERSAL_CODES[account.id] || '';
  const proposalCriteria = isAiot ? rubric.filter((r) => r.section.startsWith('Proposal')) : [];
  const videoCriteria = isAiot ? rubric.filter((r) => !r.section.startsWith('Proposal')) : [];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-neutral-900">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-8 w-8 rounded-md object-cover border border-neutral-200"
            />
            <div>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold leading-tight text-neutral-900">
                  Ruang Penilaian Dewan Juri
                </p>
                {universalCode && (
                  <span className="rounded bg-[#0B1F33]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0B1F33]">
                    {universalCode}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-neutral-500">
                {account.full_name} &middot; {account.affiliation}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Deadline Countdown */}
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 font-mono text-[11px] text-neutral-600">
              <Clock className="h-3.5 w-3.5 text-[#0B1F33]" />
              4 Des 19.00 WIB ({countdown})
            </span>

            {myOnlineAssignments.length > 0 && myArenaAssignments.length > 0 && (
              <div className="flex rounded-md border border-neutral-200 bg-neutral-100 p-0.5 text-xs">
                <button
                  onClick={() => setModeView('online')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    modeView === 'online' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
                  }`}
                >
                  Penjurian Online
                </button>
                <button
                  onClick={() => setModeView('arena')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    modeView === 'arena' ? 'bg-white text-neutral-900 shadow-xs' : 'text-neutral-500'
                  }`}
                >
                  Arena Luring
                </button>
              </div>
            )}

            {modeView === 'online' && myOnlineAssignments.length > 1 && (
              <div className="flex items-center gap-1">
                {myOnlineAssignments.map((asgn) => {
                  const cat = categories.find((c) => c.id === asgn.category_id);
                  const active = asgn.id === activeAssignment?.id;
                  return (
                    <button
                      key={asgn.id}
                      onClick={() => setActiveAssignmentId(asgn.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'bg-[#0B1F33] text-white'
                          : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                      }`}
                    >
                      {cat?.short_name}
                    </button>
                  );
                })}
              </div>
            )}

            {modeView === 'online' && (
              <button
                onClick={() => setShowGuide(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#0B1F33]" />
                Panduan
              </button>
            )}

            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {modeView === 'arena' ? (
        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6">
          <div className="mb-4">
            <h1 className="text-lg font-semibold text-neutral-900">Konsol Juri Arena Luring</h1>
            <p className="text-xs text-neutral-500">
              Menampilkan kategori arena yang ditugaskan kepada {account.full_name}.
            </p>
          </div>
          <ArenaConsole
            categories={myArenaCategories}
            judges={judges}
            teams={teams}
            arenaResults={arenaResults}
            onSaveArena={onSaveArena}
          />
        </main>
      ) : activeCategory && activeAssignment ? (
        <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Sticky Left Team Queue Sidebar */}
          <aside className="border-b border-neutral-200 bg-white lg:col-span-3 lg:border-b-0 lg:border-r lg:h-[calc(100vh-61px)] lg:sticky lg:top-[61px] flex flex-col">
            <div className="border-b border-neutral-100 p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <p className="text-xs font-semibold text-neutral-900">{activeCategory.name}</p>
                  <p className="text-[11px] text-neutral-500">
                    Terkirim: {submittedCount} / {catTeams.length} tim
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#0B1F33]">
                  {catTeams.length ? Math.round((submittedCount / catTeams.length) * 100) : 0}%
                </span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
                <div
                  className="h-full bg-[#0B1F33] transition-all"
                  style={{
                    width: `${catTeams.length ? Math.round((submittedCount / catTeams.length) * 100) : 0}%`,
                  }}
                />
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-neutral-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode atau nama tim..."
                  className="w-full rounded-md border border-neutral-200 bg-neutral-50 py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:bg-white focus:outline-none"
                />
              </div>

              {myGroups.length > 1 && (
                <div className="flex flex-wrap gap-1">
                  <button
                    onClick={() => setGroupFilter('all')}
                    className={`rounded px-2 py-1 text-[10px] font-medium ${
                      groupFilter === 'all' ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-600'
                    }`}
                  >
                    Semua Grup
                  </button>
                  {myGroups.map((g) => (
                    <button
                      key={g}
                      onClick={() => setGroupFilter(g)}
                      className={`rounded px-2 py-1 text-[10px] font-medium ${
                        groupFilter === g ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    [0, 'Semua'],
                    [1, 'Hari 1'],
                    [2, 'Hari 2'],
                    [3, 'Hari 3'],
                  ] as const
                ).map(([d, lbl]) => (
                  <button
                    key={d}
                    onClick={() => setDayFilter(d)}
                    className={`rounded py-1 text-[10px] font-medium transition ${
                      dayFilter === d
                        ? 'bg-[#0B1F33] text-white'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['all', 'Semua'],
                    ['unsubmitted', 'Belum/Draft'],
                    ['submitted', 'Terkirim'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setStatusFilter(k)}
                    className={`rounded py-1 text-[10px] font-medium transition ${
                      statusFilter === k
                        ? 'bg-neutral-800 text-white'
                        : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 divide-y divide-neutral-100 overflow-y-auto max-h-72 lg:max-h-none">
              {filteredTeams.map((team) => {
                const sc = myScoreMap.get(team.id);
                const selected = team.id === activeTeam?.id;
                const alloc = myAllocationMap.get(team.id);
                const meta = parseTeamSubmissionMeta(team.committee_notes);
                const notSubmittedYet = meta.status_karya?.toLowerCase().includes('belum');
                return (
                  <button
                    key={team.id}
                    onClick={() => setSelectedTeamId(team.id)}
                    className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition ${
                      selected
                        ? 'bg-[#0B1F33]/5 border-l-2 border-l-[#0B1F33]'
                        : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-neutral-500">
                          {team.team_code}
                        </span>
                        {alloc?.group_name && (
                          <span className="rounded bg-[#0B1F33]/10 px-1 py-0.5 font-mono text-[9px] font-semibold text-[#0B1F33]">
                            {alloc.group_name.replace('Grup ', '')}
                          </span>
                        )}
                        <span className="truncate text-xs font-medium text-neutral-900">
                          {team.team_name}
                        </span>
                        {meta.late_submission && (
                          <span className="shrink-0 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-semibold text-rose-700">
                            Telat
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-neutral-400">
                        {notSubmittedYet
                          ? 'Belum mengumpulkan karya'
                          : team.project_title || team.institution || '-'}
                      </p>
                    </div>
                    {sc?.status === 'submitted' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-emerald-700">
                        <Check className="h-3 w-3" />
                        {Number(sc.total_score).toFixed(1)}
                      </span>
                    ) : sc?.status === 'draft' ? (
                      <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        Draft
                      </span>
                    ) : notSubmittedYet ? (
                      <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                        Belum
                      </span>
                    ) : (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Evaluation Form */}
          <main className="p-5 sm:p-8 lg:col-span-9">
            {activeTeam ? (
              <div className="mx-auto max-w-4xl space-y-5">
                {/* Round Locked Banner */}
                {isLocked && (
                  <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                    <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      Babak Penyisihan telah <b>dikunci oleh Panitia</b>. Seluruh lembar nilai bersifat hanya-baca (read-only). Hubungi Admin (Reynaldo / Hamra) bila ada koreksi mendesak.
                    </span>
                  </div>
                )}

                {/* Team Header + File Buttons */}
                {(() => {
                  const activeMeta = parseTeamSubmissionMeta(activeTeam.committee_notes);
                  const isNotSubmitted = activeMeta.status_karya?.toLowerCase().includes('belum');
                  const supportingDocRaw = (activeTeam.supporting_doc_url || activeMeta.dokumen_pendukung || '').trim();
                  const isPlaceholderDoc = /^(?:-|---|—|\.|tidak ada|n\/a)$/i.test(supportingDocRaw);
                  const supportingDoc = isPlaceholderDoc ? '' : supportingDocRaw;
                  const dokUrl =
                    extractFirstUrl(supportingDoc) ||
                    (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(supportingDoc) ? `https://${supportingDoc}` : null);
                  const dokHasExtraText = Boolean(
                    supportingDoc &&
                      supportingDoc !== dokUrl &&
                      `https://${supportingDoc}` !== dokUrl
                  );

                  return (
                    <div className="space-y-3 border-b border-neutral-200 pb-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                            <span className="font-mono font-semibold text-[#0B1F33]">
                              {activeTeam.team_code}
                            </span>
                            <span>&middot;</span>
                            <span>{activeTeam.group_name || 'Panel'}</span>
                            <span>&middot;</span>
                            <span>{activeCategory.name}</span>
                            {isNotSubmitted && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Belum Mengumpulkan Karya
                              </span>
                            )}
                            {activeMeta.late_submission && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                Telat Mengumpulkan
                              </span>
                            )}
                            {existingScore?.status === 'submitted' ? (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Terkirim
                              </span>
                            ) : existingScore?.status === 'draft' ? (
                              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                                Draft Tersimpan
                              </span>
                            ) : (
                              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500">
                                Belum Dinilai
                              </span>
                            )}
                          </div>
                          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-neutral-900">
                            {activeTeam.team_name}
                          </h1>
                          {activeTeam.project_title && (
                            <p className="mt-1 text-sm font-medium text-[#0B1F33]">
                              {activeTeam.project_title}
                            </p>
                          )}
                          {(activeTeam.institution || activeTeam.leader_name) && (
                            <p className="mt-1 text-xs text-neutral-500">
                              {[
                                activeTeam.institution,
                                activeTeam.leader_name ? `Ketua: ${activeTeam.leader_name}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                              {[activeTeam.member_1, activeTeam.member_2].filter(Boolean).length > 0
                                ? ` (${[activeTeam.member_1, activeTeam.member_2].filter(Boolean).join(', ')})`
                                : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {activeTeam.doc_url ? (
                            <a
                              href={activeTeam.doc_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 transition hover:border-neutral-400 hover:bg-neutral-50"
                            >
                              <FileText className="h-3.5 w-3.5 text-[#0B1F33]" />
                              {isAiot ? 'Buka Full Proposal' : 'Buka Makalah'}
                              <ExternalLink className="h-3 w-3 text-neutral-400" />
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-3 py-2 text-xs text-amber-800">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              {isNotSubmitted ? 'Belum mengumpulkan makalah' : 'Link berkas belum diisi'}
                            </span>
                          )}

                          {activeTeam.video_url ? (
                            <a
                              href={activeTeam.video_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 transition hover:border-neutral-400 hover:bg-neutral-50"
                            >
                              <Video className="h-3.5 w-3.5 text-[#0B1F33]" />
                              Buka Video
                              <ExternalLink className="h-3 w-3 text-neutral-400" />
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-3 py-2 text-xs text-amber-800">
                              <Video className="h-3.5 w-3.5" />
                              {isNotSubmitted ? 'Belum mengumpulkan video' : 'Link video belum diisi'}
                            </span>
                          )}

                          {dokUrl && (
                            <a
                              href={dokUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 transition hover:border-neutral-400 hover:bg-neutral-50"
                            >
                              <FileText className="h-3.5 w-3.5 text-[#0B1F33]" />
                              Dokumen Pendukung
                              <ExternalLink className="h-3 w-3 text-neutral-400" />
                            </a>
                          )}
                        </div>
                      </div>

                      {dokHasExtraText && (
                        <div className="rounded-lg border border-sky-200 bg-sky-50/60 px-3.5 py-2 text-xs text-sky-900">
                          <span className="font-semibold">Dokumen Pendukung: </span>
                          <span className="whitespace-pre-line break-words">
                            {supportingDoc}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Technical Rules Info Box */}
                <div className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-xs leading-relaxed text-neutral-600">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0B1F33]" />
                  <span>{activeCategory.tech_reminder}</span>
                </div>

                {/* Scoring Blocks: 2 Blocks for AIoT (70% Proposal + 30% Video), 1 Block for Creative Robot */}
                {isAiot ? (
                  <div className="space-y-4">
                    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
                      <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-5 py-3">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-600">
                          A. Full Proposal Penelitian (Bobot 70%)
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#0B1F33]">
                          Subtotal: {aiotSub?.proposal.toFixed(2)} / 70.00
                        </span>
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {proposalCriteria.map(renderCriterionRow)}
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
                      <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-5 py-3">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-600">
                          B. Video Purwarupa / Simulasi (Bobot 30%)
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#0B1F33]">
                          Subtotal: {aiotSub?.video.toFixed(2)} / 30.00
                        </span>
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {videoCriteria.map(renderCriterionRow)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
                    <div className="flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      <span>Aspek Penilaian Creative Robot (100%)</span>
                      <span>Input 0 - 100</span>
                    </div>
                    <div className="divide-y divide-neutral-100">
                      {rubric.map(renderCriterionRow)}
                    </div>
                  </div>
                )}

                {/* Total Summary Strip */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-200 bg-white px-5 py-4">
                  <div className="text-xs text-neutral-500">
                    Kriteria terisi:{' '}
                    <b className="font-mono text-neutral-800">
                      {filledCount}/{rubric.length}
                    </b>
                    {autosaveStatus === 'saving' && (
                      <span className="ml-3 text-neutral-400">Menyimpan draft otomatis...</span>
                    )}
                    {autosaveStatus === 'saved' && (
                      <span className="ml-3 text-emerald-700">Draft tersimpan otomatis</span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-xs font-medium text-neutral-500">
                      Total Nilai ({calibration})
                    </span>
                    <span className="font-mono text-2xl font-semibold text-[#0B1F33] tabular-nums">
                      {totalScore.toFixed(2)}
                    </span>
                  </div>
                </div>

                {/* Compliance & Feedback */}
                <div className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700">
                      Status Kepatuhan Teknis (Wajib Dipilih)
                    </label>
                    <select
                      disabled={isLocked}
                      value={compliance}
                      onChange={(e) => {
                        setCompliance(e.target.value);
                        dirtyRef.current = true;
                        setFormError('');
                      }}
                      className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 focus:border-[#0B1F33] focus:outline-none disabled:bg-neutral-100"
                    >
                      {complianceChoices.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    {flaggedCompliance && (
                      <p className="mt-1.5 text-[11px] text-amber-800">
                        Status ini akan menandai tim di Rekap Panitia untuk diverifikasi (tidak otomatis mendiskualifikasi). Mohon jelaskan temuan Anda pada kolom catatan di bawah.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-700">
                      Catatan &amp; Umpan Balik Juri{' '}
                      {flaggedCompliance && <span className="text-red-600">* (Wajib diisi)</span>}
                    </label>
                    <textarea
                      disabled={isLocked}
                      rows={3}
                      value={feedback}
                      onChange={(e) => {
                        setFeedback(e.target.value);
                        dirtyRef.current = true;
                        setFormError('');
                      }}
                      placeholder="Tuliskan keunggulan karya, catatan pelanggaran (jika ada), dan saran perbaikan..."
                      className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-[#0B1F33] focus:outline-none disabled:bg-neutral-100"
                    />
                  </div>

                  {formError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                      {formError}
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                {!isLocked && (
                  <div className="flex flex-wrap items-center justify-end gap-2.5 pb-6">
                    <button
                      disabled={savingMode !== null}
                      onClick={() => handleSave('draft', false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-medium text-neutral-800 transition hover:bg-neutral-50 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingMode === 'draft' ? 'Menyimpan...' : 'Simpan Draft'}
                    </button>
                    <button
                      disabled={savingMode !== null}
                      onClick={() => handleSave('submit', false)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {savingMode === 'submit' ? 'Mengirim...' : 'Submit Nilai'}
                    </button>
                    <button
                      disabled={savingMode !== null}
                      onClick={() => handleSave('submit', true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#14304d] disabled:opacity-50"
                    >
                      Submit &amp; Tim Berikutnya
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-12 text-center text-sm text-neutral-500">
                Tidak ada tim yang ditugaskan pada kategori ini.
              </div>
            )}
          </main>
        </div>
      ) : null}

      {/* Panduan Rubrik & Skala Kalibrasi Modal */}
      {showGuide && activeCategory && (
        <div
          onClick={() => setShowGuide(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/50 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-neutral-900">
                  Panduan Rubrik &amp; Skala Kalibrasi ({activeCategory.name})
                </h2>
                <p className="text-xs text-neutral-500">
                  Acuan standar penilaian Babak Penyisihan Online BRC 2026
                </p>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-6 text-xs">
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3.5 text-neutral-700">
                <p className="font-semibold text-neutral-900">Batasan Teknis Jenjang</p>
                <p className="mt-1 leading-relaxed">{activeCategory.tech_reminder}</p>
              </div>

              <div>
                <p className="font-semibold text-neutral-900">Skala Kalibrasi (0 - 100)</p>
                <div className="mt-2 divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                  {CALIBRATION_SCALE.map((row) => (
                    <div key={row.range} className="flex items-baseline gap-4 px-3.5 py-2.5">
                      <span className="w-16 shrink-0 font-mono font-semibold text-[#0B1F33]">
                        {row.range}
                      </span>
                      <span className="w-36 shrink-0 font-medium text-neutral-900">{row.label}</span>
                      <span className="text-neutral-500">{row.desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="font-semibold text-neutral-900">Bobot Kriteria Penilaian</p>
                <div className="mt-2 divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                  {rubric.map((r) => (
                    <div key={r.key} className="px-3.5 py-2.5">
                      <div className="flex justify-between font-medium text-neutral-900">
                        <span>
                          {r.code}. {r.label}
                        </span>
                        <span className="font-mono font-semibold text-[#0B1F33]">
                          {r.weightLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 text-neutral-500">{r.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
