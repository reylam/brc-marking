import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Lock,
  Maximize2,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import logoImg from '../assets/logo.jpg';
import {
  buildVenueQrPayload,
  evaluateCheckInWindow,
  formatWibDate,
  formatWibTime,
  generateVenueToken,
  hashVenueToken,
  isTeamPresent,
} from '../lib/attendance';
import { downloadCsv } from '../lib/rubrics';
import {
  cacheAdminVenueToken,
  fetchAdminVenueToken,
  rotateAdminVenueToken,
  type VenueTokenInfo,
} from '../lib/supabase';
import type { Category, CategoryCheckInSlot, CheckInScheduleConfig, PortalAccount, Team } from '../types';

interface AdminAttendancePanelProps {
  account: PortalAccount;
  categories: Category[];
  teams: Team[];
  scheduleConfig: CheckInScheduleConfig;
  realtimeConnected: boolean;
  onRefreshAttendance: () => Promise<void>;
  onSaveScheduleConfig: (next: CheckInScheduleConfig) => Promise<void>;
  onSetTeamAttendance: (teamId: string, isPresent: boolean) => Promise<void>;
}

export const AdminAttendancePanel: React.FC<AdminAttendancePanelProps> = ({
  account,
  categories,
  teams,
  scheduleConfig,
  realtimeConnected,
  onRefreshAttendance,
  onSaveScheduleConfig,
  onSetTeamAttendance,
}) => {
  const [tokenInfo, setTokenInfo] = useState<VenueTokenInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [tokenLoading, setTokenLoading] = useState(true);
  const [tokenError, setTokenError] = useState('');

  const [showRotateForm, setShowRotateForm] = useState(false);
  const [draftToken, setDraftToken] = useState('');
  const [draftLabel, setDraftLabel] = useState('');
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [kioskOpen, setKioskOpen] = useState(false);

  const [catFilter, setCatFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'present' | 'absent'>('all');
  const [search, setSearch] = useState('');
  const [busyTeamId, setBusyTeamId] = useState<string | null>(null);
  const [syncingList, setSyncingList] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<CheckInScheduleConfig>(scheduleConfig);
  const [savingSchedule, setSavingSchedule] = useState(false);

  useEffect(() => {
    setScheduleDraft(scheduleConfig);
  }, [scheduleConfig]);

  const updateSlot = (catId: string, patch: Partial<CategoryCheckInSlot>) => {
    setScheduleDraft((prev) => {
      const current = prev.categories[catId] || {
        date: '2026-12-14',
        start: '07:30',
        end: '09:00',
        location: 'Atrium 1',
        enabled: true,
      };
      return {
        ...prev,
        categories: {
          ...prev.categories,
          [catId]: { ...current, ...patch },
        },
      };
    });
  };

  const handleToggleGlobalSchedule = async () => {
    const next: CheckInScheduleConfig = {
      ...scheduleDraft,
      enforce_schedule: !scheduleDraft.enforce_schedule,
    };
    setScheduleDraft(next);
    setSavingSchedule(true);
    try {
      await onSaveScheduleConfig(next);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSaveSchedule = async () => {
    setSavingSchedule(true);
    try {
      await onSaveScheduleConfig(scheduleDraft);
    } finally {
      setSavingSchedule(false);
    }
  };

  // Safety background sync every 20s while tab is open and visible
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void onRefreshAttendance();
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [onRefreshAttendance]);

  const handleManualSync = async () => {
    setSyncingList(true);
    try {
      await onRefreshAttendance();
    } finally {
      setSyncingList(false);
    }
  };

  const catMap = useMemo(() => {
    const m = new Map<string, Category>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  const loadToken = useCallback(async () => {
    setTokenLoading(true);
    setTokenError('');
    try {
      const info = await fetchAdminVenueToken(account.username, account.access_pin);
      setTokenInfo(info);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Gagal memuat token QR venue.');
    } finally {
      setTokenLoading(false);
    }
  }, [account.username, account.access_pin]);

  useEffect(() => {
    void loadToken();
  }, [loadToken]);

  useEffect(() => {
    if (!tokenInfo?.token) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(buildVenueQrPayload(tokenInfo.token), {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B1F33', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [tokenInfo?.token]);

  const presentCount = useMemo(() => teams.filter((t) => isTeamPresent(t)).length, [teams]);
  const absentCount = teams.length - presentCount;
  const pct = teams.length > 0 ? Math.round((presentCount / teams.length) * 100) : 0;

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((t) => {
      if (catFilter !== 'all' && t.category_id !== catFilter) return false;
      const present = isTeamPresent(t);
      if (statusFilter === 'present' && !present) return false;
      if (statusFilter === 'absent' && present) return false;
      if (!q) return true;
      return (
        t.team_code.toLowerCase().includes(q) ||
        t.team_name.toLowerCase().includes(q) ||
        t.leader_name.toLowerCase().includes(q) ||
        t.institution.toLowerCase().includes(q)
      );
    });
  }, [teams, catFilter, statusFilter, search]);

  const openRotate = () => {
    setDraftToken(generateVenueToken());
    setDraftLabel(tokenInfo?.label || 'Gate Registrasi Utama BRC 2026');
    setShowRotateForm(true);
    setTokenError('');
  };

  const handleRotateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftToken.trim().toUpperCase();
    if (cleaned.length < 6) return;
    setRotating(true);
    setTokenError('');
    try {
      const updated = await rotateAdminVenueToken(
        account.username,
        account.access_pin,
        cleaned,
        draftLabel.trim() || 'Gate Registrasi Utama BRC 2026',
        account.full_name
      );
      setTokenInfo(updated);
      setShowRotateForm(false);
      setUnlockInput('');
      setUnlockError('');
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Gagal memperbarui token venue.');
    } finally {
      setRotating(false);
    }
  };

  const handleUnlockQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInfo?.salt || !tokenInfo?.token_hash) return;
    const candidate = unlockInput.trim().toUpperCase();
    if (!candidate) return;
    const h = await hashVenueToken(candidate, tokenInfo.salt);
    if (h !== tokenInfo.token_hash) {
      setUnlockError('Kode tidak cocok dengan token venue yang sedang aktif.');
      return;
    }
    cacheAdminVenueToken(candidate, tokenInfo.label);
    setTokenInfo({ ...tokenInfo, token: candidate });
    setUnlockInput('');
    setUnlockError('');
  };

  const copyToken = async () => {
    if (!tokenInfo?.token) return;
    try {
      await navigator.clipboard.writeText(tokenInfo.token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const downloadQrPng = () => {
    if (!qrDataUrl || !tokenInfo) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QR_Kehadiran_BRC2026_${tokenInfo.token}.png`;
    link.click();
  };

  const handleToggleTeam = async (team: Team, nextPresent: boolean) => {
    setBusyTeamId(team.id);
    try {
      await onSetTeamAttendance(team.id, nextPresent);
    } finally {
      setBusyTeamId(null);
    }
  };

  const exportAttendanceCsv = () => {
    const headers = [
      'Kode Tim',
      'Nama Tim',
      'Kategori',
      'Ketua Tim',
      'Anggota',
      'Institusi',
      'Status Kehadiran',
      'Waktu Scan (WIB)',
      'Tanggal Scan',
    ];
    const rows = filteredTeams.map((t) => {
      const present = isTeamPresent(t);
      const members = [t.member_1, t.member_2].filter(Boolean).join(', ');
      return [
        t.team_code,
        t.team_name,
        catMap.get(t.category_id)?.name || t.category_id,
        t.leader_name,
        members,
        t.institution,
        present ? 'SUDAH HADIR' : 'BELUM HADIR',
        present && t.checked_in_at ? `${formatWibTime(t.checked_in_at)} WIB` : '-',
        present && t.checked_in_at ? formatWibDate(t.checked_in_at) : '-',
      ];
    });
    downloadCsv('Rekap_Kehadiran_BRC2026.csv', headers, rows);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-neutral-900">
            Verifikasi Kehadiran &amp; QR Venue
          </h1>
          <p className="mt-0.5 text-xs text-neutral-500">
            Kelola QR Code resmi meja registrasi, pantau status check-in peserta secara real-time,
            dan lakukan check-in manual jika diperlukan.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
              realtimeConnected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-neutral-200 bg-neutral-100 text-neutral-600'
            }`}
          >
            <span className="relative flex h-2 w-2">
              {realtimeConnected && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  realtimeConnected ? 'bg-emerald-500' : 'bg-neutral-400'
                }`}
              />
            </span>
            {realtimeConnected ? 'Live Realtime' : 'Menyambungkan...'}
          </span>

          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={syncingList}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingList ? 'animate-spin' : ''}`} />
            Sinkronkan
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
            Total Tim
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-neutral-900 tabular-nums">
            {teams.length}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-700">
            Sudah Hadir
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-800 tabular-nums">
            {presentCount}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
            Belum Hadir
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-neutral-700 tabular-nums">
            {absentCount}
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
            Progres Hadir
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#0B1F33] tabular-nums">
            {pct}%
          </p>
        </div>
      </div>

      {/* Venue QR Code & Secret Token Management */}
      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1F33] text-white">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                QR Code Kehadiran Venue (Resmi Panitia)
              </h2>
              <p className="text-xs text-neutral-500">
                Token rahasia disimpan terkunci di server. Ganti token kapan saja jika bocor.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadToken()}
              disabled={tokenLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${tokenLoading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
            <button
              type="button"
              onClick={openRotate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#14304d]"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {tokenInfo ? 'Rotasi / Ganti Token' : 'Buat Token QR Baru'}
            </button>
          </div>
        </div>

        {tokenError && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{tokenError}</span>
          </div>
        )}

        {tokenLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-neutral-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Memuat token QR venue...
          </div>
        ) : tokenInfo?.token ? (
          <div className="mt-5 flex flex-col gap-6 md:flex-row md:items-center">
            {/* QR Image */}
            <div className="flex flex-col items-center rounded-xl border border-neutral-200 bg-neutral-50 p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code Kehadiran Venue BRC 2026"
                  className="h-44 w-44 rounded-lg border border-neutral-200 bg-white p-1.5"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center rounded-lg border border-dashed border-neutral-300 text-xs text-neutral-400">
                  Menyiapkan QR...
                </div>
              )}
              <p className="mt-2 font-mono text-[11px] font-semibold text-[#0B1F33]">
                {tokenInfo.label}
              </p>
            </div>

            {/* Token Details & Actions */}
            <div className="flex-1 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
                  <p className="text-[11px] text-neutral-500">Kode Input Manual (Cadangan)</p>
                  <p className="mt-0.5 font-mono text-base font-bold tracking-wider text-[#0B1F33]">
                    {tokenInfo.token}
                  </p>
                </div>
                <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
                  <p className="text-[11px] text-neutral-500">Isi Payload QR Resmi</p>
                  <p className="mt-0.5 truncate font-mono text-xs font-medium text-neutral-700">
                    {buildVenueQrPayload(tokenInfo.token)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setKioskOpen(true)}
                  disabled={!qrDataUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Tampilkan Layar Penuh (Mode Gate)
                </button>
                <button
                  type="button"
                  onClick={downloadQrPng}
                  disabled={!qrDataUrl}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 transition hover:bg-neutral-50 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh QR (PNG)
                </button>
                <button
                  type="button"
                  onClick={copyToken}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-800 transition hover:bg-neutral-50"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin Kode Manual
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : tokenInfo ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-emerald-900">
                  Token Venue Aktif (Tersimpan Aman dalam Format Hash SHA-256)
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-800">
                  Lokasi: <b>{tokenInfo.label}</b>. Plaintext token tidak disimpan di database publik
                  agar peserta tidak bisa mengintip dari browser. Masukkan kode token yang sedang
                  berlaku untuk menampilkan QR di perangkat ini, atau klik <b>Rotasi / Ganti Token</b>{' '}
                  untuk membuat QR baru.
                </p>
              </div>
            </div>
            <form onSubmit={handleUnlockQr} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={unlockInput}
                onChange={(e) => {
                  setUnlockInput(e.target.value.toUpperCase());
                  setUnlockError('');
                }}
                placeholder="Masukkan kode token aktif untuk tampilkan QR di perangkat ini"
                className="flex-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono text-xs uppercase focus:border-[#0B1F33] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!unlockInput.trim()}
                className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Tampilkan QR
              </button>
            </form>
            {unlockError && <p className="text-xs font-medium text-red-700">{unlockError}</p>}
          </div>
        ) : null}

        {showRotateForm && (
          <form
            onSubmit={handleRotateSubmit}
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-amber-900">
                Ganti Token QR Venue Aktif
              </p>
              <button
                type="button"
                onClick={() => setShowRotateForm(false)}
                className="text-neutral-500 hover:text-neutral-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-amber-800">
              Token lama akan langsung dinonaktifkan setelah token baru disimpan. Peserta yang
              sudah hadir tetap tercatat hadir.
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-medium text-neutral-700">
                  Label Gate / Lokasi
                </label>
                <input
                  type="text"
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs focus:border-[#0B1F33] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-700">
                  Token Baru (min. 6 karakter)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="text"
                    value={draftToken}
                    onChange={(e) => setDraftToken(e.target.value.toUpperCase())}
                    className="flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 font-mono text-xs uppercase focus:border-[#0B1F33] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDraftToken(generateVenueToken())}
                    title="Generate token acak"
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 text-neutral-700 hover:bg-neutral-50"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRotateForm(false)}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={rotating || draftToken.trim().length < 6}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#14304d] disabled:opacity-50"
              >
                {rotating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan &amp; Aktifkan Token
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Category Registration Schedule Window Management */}
      <section className="rounded-xl border border-neutral-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-neutral-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1F33]/10 text-[#0B1F33]">
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                Jadwal Rentang Jam Scan per Kategori (WIB)
              </h2>
              <p className="text-xs text-neutral-500">
                Peserta hanya bisa scan QR saat berada di rentang jam kategori masing-masing.
                Perubahan langsung aktif real-time di HP peserta.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingSchedule}
              onClick={() => void handleToggleGlobalSchedule()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                scheduleDraft.enforce_schedule
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {scheduleDraft.enforce_schedule ? (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Kunci Jadwal: AKTIF
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  Kunci Jadwal: BEBAS (Mode Tes)
                </>
              )}
            </button>

            <button
              type="button"
              disabled={savingSchedule}
              onClick={() => void handleSaveSchedule()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#14304d] disabled:opacity-50"
            >
              {savingSchedule ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Simpan Jadwal
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
              <tr>
                <th className="px-3 py-2 font-medium">Kategori</th>
                <th className="px-3 py-2 font-medium">Tanggal</th>
                <th className="px-3 py-2 font-medium">Mulai (WIB)</th>
                <th className="px-3 py-2 font-medium">Selesai (WIB)</th>
                <th className="px-3 py-2 font-medium">Lokasi</th>
                <th className="px-3 py-2 font-medium">Status Saat Ini</th>
                <th className="px-3 py-2 text-center font-medium">Kunci</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {categories.map((cat) => {
                const slot = scheduleDraft.categories[cat.id] || {
                  date: '2026-12-14',
                  start: '07:30',
                  end: '09:00',
                  location: 'Atrium 1',
                  enabled: true,
                };
                const status = evaluateCheckInWindow(cat.id, scheduleDraft);
                const hasWaves = Boolean(slot.waves?.length);
                return (
                  <tr key={cat.id} className="hover:bg-neutral-50/60">
                    <td className="px-3 py-2 align-top font-medium text-neutral-900">
                      <span className="whitespace-nowrap">{cat.name}</span>
                      {hasWaves && (
                        <details className="mt-1 font-normal">
                          <summary className="cursor-pointer text-[11px] text-neutral-500 hover:text-[#0B1F33]">
                            {slot.waves!.length} gelombang
                          </summary>
                          <ul className="mt-1 space-y-0.5 text-[11px] text-neutral-600">
                            {slot.waves!.map((w) => (
                              <li key={w.label + w.start} className="whitespace-nowrap">
                                <span className="font-mono text-neutral-900">
                                  {w.start}–{w.end}
                                </span>{' '}
                                {w.label} · {w.team_ids.length} tim
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="date"
                        value={slot.date}
                        onChange={(e) => updateSlot(cat.id, { date: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs focus:border-[#0B1F33] focus:outline-none"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="time"
                        value={slot.start}
                        disabled={hasWaves}
                        title={hasWaves ? 'Jam diatur per gelombang (lihat daftar gelombang)' : undefined}
                        onChange={(e) => updateSlot(cat.id, { start: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs focus:border-[#0B1F33] focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-500"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="time"
                        value={slot.end}
                        disabled={hasWaves}
                        title={hasWaves ? 'Jam diatur per gelombang (lihat daftar gelombang)' : undefined}
                        onChange={(e) => updateSlot(cat.id, { end: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2 py-1 font-mono text-xs focus:border-[#0B1F33] focus:outline-none disabled:bg-neutral-100 disabled:text-neutral-500"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={slot.location}
                        onChange={(e) => updateSlot(cat.id, { location: e.target.value })}
                        className="w-28 rounded border border-neutral-300 bg-white px-2 py-1 text-xs focus:border-[#0B1F33] focus:outline-none"
                      />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {status.allowed ? (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          {status.status === 'open' ? 'Terbuka Sekarang' : 'Bebas Jam'}
                        </span>
                      ) : status.status === 'before' ? (
                        <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                          Belum Dibuka
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700">
                          Sudah Ditutup
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) => updateSlot(cat.id, { enabled: e.target.checked })}
                        aria-label={`Aktifkan jadwal ${cat.name}`}
                        className="h-4 w-4 rounded border-neutral-300 accent-[#0B1F33]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Attendance Table */}
      <section className="rounded-xl border border-neutral-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-neutral-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 focus:border-[#0B1F33] focus:outline-none"
            >
              <option value="all">Semua Kategori ({teams.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-xs">
              {(
                [
                  ['all', 'Semua'],
                  ['present', `Hadir (${presentCount})`],
                  ['absent', `Belum (${absentCount})`],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    statusFilter === val
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-60">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode / tim / ketua..."
                className="w-full rounded-lg border border-neutral-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={exportAttendanceCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wider text-neutral-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Kode Tim</th>
                <th className="px-4 py-2.5 font-medium">Tim &amp; Institusi</th>
                <th className="px-4 py-2.5 font-medium">Kategori</th>
                <th className="px-4 py-2.5 font-medium">Ketua Tim</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Waktu Scan</th>
                <th className="px-4 py-2.5 text-right font-medium">Aksi Panitia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredTeams.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-neutral-400">
                    Tidak ada tim yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredTeams.map((t) => {
                  const present = isTeamPresent(t);
                  const busy = busyTeamId === t.id;
                  return (
                    <tr key={t.id} className="hover:bg-neutral-50/70">
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-[#0B1F33]">
                        {t.team_code}
                      </td>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-neutral-900">{t.team_name}</p>
                        {t.institution && (
                          <p className="text-[11px] text-neutral-500">{t.institution}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-neutral-600">
                        {catMap.get(t.category_id)?.short_name || t.category_id}
                      </td>
                      <td className="px-4 py-2.5 text-neutral-700">{t.leader_name || '-'}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        {present ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Sudah Hadir
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-500">
                            Belum Hadir
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-neutral-600 tabular-nums">
                        {present && t.checked_in_at ? (
                          <div>
                            <p className="font-semibold text-neutral-800">
                              {formatWibTime(t.checked_in_at)} WIB
                            </p>
                            <p className="text-[10px] text-neutral-400">
                              {formatWibDate(t.checked_in_at)}
                            </p>
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        {present ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleTeam(t, false)}
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-600 transition hover:bg-neutral-100 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Reset
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleTeam(t, true)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <UserCheck className="h-3 w-3" />
                            )}
                            Check-In Manual
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fullscreen Kiosk QR Modal for Venue Gate Display */}
      {kioskOpen && tokenInfo && qrDataUrl && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B1F33] p-6 text-white">
          <button
            type="button"
            onClick={() => setKioskOpen(false)}
            className="absolute right-5 top-5 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
            Tutup Layar Penuh
          </button>

          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-11 w-11 rounded-lg border border-white/20 bg-white object-cover"
            />
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#F39200]">
                BINUS Robotics Cup 2026
              </p>
              <h2 className="text-xl font-bold tracking-tight">Scan Kehadiran Peserta</h2>
            </div>
          </div>

          <div className="mt-6 rounded-2xl bg-white p-6 text-center text-neutral-900 shadow-2xl">
            <img
              src={qrDataUrl}
              alt="QR Kehadiran Venue BRC 2026"
              className="mx-auto h-72 w-72 sm:h-80 sm:w-80"
            />
            <p className="mt-3 text-xs font-semibold text-neutral-600">{tokenInfo.label}</p>
            <p className="mt-1 font-mono text-sm font-bold tracking-widest text-[#0B1F33]">
              {tokenInfo.token}
            </p>
          </div>

          <p className="mt-5 max-w-md text-center text-xs text-slate-300">
            Login ke Portal Peserta BRC 2026, pindai QR Code di atas, lalu tunjukkan layar{' '}
            <b>SUDAH HADIR / VERIFIED</b> kepada panitia di meja registrasi.
          </p>
        </div>
      )}
    </div>
  );
};
