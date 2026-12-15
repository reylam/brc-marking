import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  LogOut,
  Radio,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import { formatWibDate, formatWibTime } from '../lib/attendance';
import type { Category, Team } from '../types';

interface AttendancePassViewProps {
  team: Team;
  category: Category;
  onContinue: () => void;
  /** Hanya diberikan untuk tim uji TEST-01: batalkan verifikasi agar scan bisa diuji ulang. */
  onResetCheckIn?: () => Promise<void> | void;
  onLogout: () => void;
}

export const AttendancePassView: React.FC<AttendancePassViewProps> = ({
  team,
  category,
  onContinue,
  onResetCheckIn,
  onLogout,
}) => {
  const [resetting, setResetting] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const members = [team.member_1, team.member_2].filter((m) => m && m.trim().length > 0);
  const scanTime = formatWibTime(team.checked_in_at);
  const scanDate = formatWibDate(team.checked_in_at);
  const liveTime = formatWibTime(now);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-8 w-8 rounded-md border border-neutral-200 object-cover"
            />
            <div>
              <p className="text-sm font-semibold leading-tight text-neutral-900">
                Bukti Kehadiran / Check-In Pass
              </p>
              <p className="text-[11px] text-neutral-500">BINUS Robotics Cup 2026</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-6 sm:px-6 sm:py-8">
        <article className="overflow-hidden rounded-2xl border-2 border-emerald-500/40 bg-white shadow-sm">
          {/* Large Green Status Header */}
          <div className="bg-emerald-600 px-6 py-6 text-center text-white">
            <div className="mx-auto inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-50">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-200 opacity-80" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
              </span>
              Verifikasi Panitia Gate
            </div>

            <div className="mt-4 flex flex-col items-center justify-center gap-2">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/20 ring-4 ring-white/15">
                <ShieldCheck className="h-8 w-8 text-white" />
              </div>
              <h1 className="text-2xl font-bold tracking-wide sm:text-3xl">
                SUDAH HADIR / VERIFIED
              </h1>
              <p className="text-xs font-medium text-emerald-100">
                Peserta telah melakukan scan kehadiran resmi di lokasi lomba
              </p>
            </div>
          </div>

          {/* Live Anti-Screenshot Bar */}
          <div className="flex items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
              <Radio className="h-4 w-4 animate-pulse text-emerald-600" />
              <span>HALAMAN LIVE</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] font-medium text-emerald-700">Jam Live:</span>
              <span
                aria-live="off"
                className="font-mono text-base font-bold tracking-wider text-emerald-900 tabular-nums sm:text-lg"
              >
                {liveTime} WIB
              </span>
            </div>
          </div>

          {/* High-Contrast Participant Details */}
          <div className="space-y-5 p-6">
            {/* ID Peserta & Kategori */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3.5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                  ID Peserta / Kode Tim
                </p>
                <p className="mt-0.5 font-mono text-3xl font-bold tracking-wider text-[#0B1F33]">
                  {team.team_code}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                  Kategori Lomba
                </p>
                <span className="mt-1 inline-block rounded-lg bg-[#0B1F33] px-3 py-1 text-xs font-semibold text-white">
                  {category.name}
                </span>
              </div>
            </div>

            {/* Nama Tim & Nama Lengkap Peserta */}
            <div className="space-y-3 border-b border-neutral-100 pb-5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  Nama Tim
                </p>
                <p className="mt-0.5 text-2xl font-bold tracking-tight text-neutral-900">
                  {team.team_name}
                </p>
                {team.institution && (
                  <p className="mt-0.5 text-sm font-medium text-neutral-600">{team.institution}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5">
                  <p className="text-[11px] text-neutral-400">Nama Lengkap Ketua / Peserta</p>
                  <p className="mt-0.5 text-sm font-semibold text-neutral-900">
                    {team.leader_name || '-'}
                  </p>
                </div>
                <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5">
                  <p className="flex items-center gap-1 text-[11px] text-neutral-400">
                    <Users className="h-3 w-3" />
                    Anggota Tim
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-neutral-800">
                    {members.length > 0 ? members.join(', ') : '-'}
                  </p>
                </div>
              </div>
            </div>

            {/* Waktu & Tanggal Scan */}
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <CalendarClock className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  Waktu &amp; Tanggal Scan Kehadiran
                </p>
                <p className="mt-0.5 font-mono text-xl font-bold text-emerald-950 tabular-nums">
                  {scanTime} WIB
                </p>
                <p className="text-xs font-medium text-emerald-800">{scanDate}</p>
              </div>
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            </div>

            {/* Continue CTA */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onContinue}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1F33] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#14304d]"
              >
                <span>Lanjut ke Dashboard Portal Peserta</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              {onResetCheckIn && (
                <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50 p-3">
                  <p className="mb-2 text-[11px] font-medium text-amber-800">
                    Mode uji (TEST-01): batalkan verifikasi untuk menguji scan QR venue yang baru.
                  </p>
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={async () => {
                      setResetting(true);
                      try {
                        await onResetCheckIn();
                      } finally {
                        setResetting(false);
                      }
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-500 bg-white px-4 py-2.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {resetting ? 'Membatalkan...' : 'Batalkan Verifikasi (Unverify)'}
                  </button>
                </div>
              )}
              <p className="text-center text-[11px] text-neutral-500">
                Tunjukkan layar ini kepada panitia di meja registrasi / gate. Anda dapat membuka
                kembali tiket ini kapan saja dari Dashboard.
              </p>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
};
