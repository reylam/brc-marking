import React, { useState } from 'react';
import { ArrowRight, ClipboardList, Lock, ShieldCheck, Trophy, User, Users } from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import type { AuthSession, PortalAccount, Team } from '../types';

interface LoginViewProps {
  accounts: PortalAccount[];
  teams: Team[];
  resultsPublished: boolean;
  onLogin: (session: AuthSession) => void;
  onOpenLeaderboard: () => void;
  onOpenDirectory: () => void;
}

type LoginTab = 'participant' | 'judge' | 'admin';

export const LoginView: React.FC<LoginViewProps> = ({
  accounts,
  teams,
  resultsPublished,
  onLogin,
  onOpenLeaderboard,
  onOpenDirectory,
}) => {
  const [tab, setTab] = useState<LoginTab>('participant');
  const [identifier, setIdentifier] = useState('');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');

  const switchTab = (next: LoginTab) => {
    setTab(next);
    setIdentifier('');
    setSecret('');
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const idClean = identifier.trim();
    const secClean = secret.trim();

    if (!idClean || !secClean) {
      setError('Mohon lengkapi kedua kolom sebelum masuk.');
      return;
    }

    if (tab === 'participant') {
      const codeUpper = idClean.toUpperCase();
      const team = teams.find(
        (t) =>
          t.team_code.toUpperCase() === codeUpper ||
          t.team_name.toLowerCase() === idClean.toLowerCase()
      );
      if (!team) {
        setError('Kode Tim tidak ditemukan. Periksa kembali format seperti SD-01, SMA-01, atau AIOT-01.');
        return;
      }
      const matchEmail = team.leader_email && secClean.toLowerCase() === team.leader_email.toLowerCase();
      const matchWa = team.leader_phone_last4 && secClean === team.leader_phone_last4;
      if (!matchEmail && !matchWa) {
        setError('Email Ketua atau 4 digit terakhir nomor WA Ketua tidak cocok.');
        return;
      }
      onLogin({ role: 'participant', teamId: team.id });
      return;
    }

    // Strict case-sensitive password check for Admin & Judge accounts
    const expectedRole = tab === 'admin' ? 'admin' : 'judge';
    const account = accounts.find(
      (a) =>
        a.active &&
        a.role === expectedRole &&
        a.username.toLowerCase() === idClean.toLowerCase() &&
        a.access_pin === secClean
    );
    if (!account) {
      setError(
        tab === 'admin'
          ? 'Username atau password Panitia tidak valid (perhatikan huruf besar/kecil).'
          : 'Username atau password Dewan Juri tidak valid (perhatikan huruf besar/kecil).'
      );
      return;
    }

    onLogin({ role: expectedRole, account });
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left Institutional Panel */}
      <aside className="relative hidden lg:flex lg:col-span-5 flex-col justify-between bg-[#0B1F33] text-white p-12 overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-10 w-10 rounded-md object-cover border border-white/20 bg-white"
            />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-300">
                Maker Innovation Space
              </p>
              <p className="text-xs text-slate-400">BINUS University @Kemanggisan</p>
            </div>
          </div>

          <div className="mt-16 max-w-md">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#F39200]">
              Portal Resmi 2026
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight leading-snug text-white">
              BINUS Robotics Cup 2026
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              Sistem terpadu untuk evaluasi Dewan Juri secara daring, rekapitulasi panitia,
              serta pengumuman hasil babak penyisihan menuju final.
            </p>
          </div>
        </div>

        <div className="relative z-10 border-t border-white/15 pt-8">
          <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
            Linimasa Pelaksanaan
          </p>
          <div className="mt-4 space-y-3 text-xs">
            <div className="flex items-baseline justify-between border-b border-white/10 pb-2">
              <span className="text-slate-300">Batas Akhir Penjurian Daring</span>
              <span className="font-mono text-white">5 Des 2026 · 15.00 WIB</span>
            </div>
            <div className="flex items-baseline justify-between border-b border-white/10 pb-2">
              <span className="text-slate-300">Pengumuman 15 Tim Finalis</span>
              <span className="font-mono text-white">5 Des 2026 · 21.00 WIB</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-slate-300">Babak Final &amp; Awarding (Luring)</span>
              <span className="font-mono text-white">14 - 18 Des 2026</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form */}
      <main className="lg:col-span-7 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-20 bg-[#FAFAFA]">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-9 w-9 rounded-md object-cover border border-neutral-200"
            />
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0B1F33]">
                BINUS Robotics Cup 2026
              </p>
              <p className="text-xs text-neutral-500">Maker Innovation Space, BINUS University</p>
            </div>
          </div>

          <div className="mb-6">
            <h2 className="text-2xl font-semibold tracking-tight text-neutral-900">
              Masuk ke Portal
            </h2>
            <p className="mt-1.5 text-sm text-neutral-500">
              Pilih peran Anda untuk mengakses ruang kerja yang sesuai.
            </p>
          </div>

          {/* Role Switcher */}
          <div className="grid grid-cols-3 rounded-lg border border-neutral-200 bg-neutral-100 p-1">
            {(
              [
                ['participant', 'Peserta', Users],
                ['judge', 'Dewan Juri', User],
                ['admin', 'Panitia', ShieldCheck],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchTab(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-white text-neutral-900 shadow-xs'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* Form Card */}
          <form
            onSubmit={handleSubmit}
            className="mt-5 rounded-xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-neutral-700">
                {tab === 'participant'
                  ? 'Kode Tim'
                  : tab === 'judge'
                  ? 'Username Dewan Juri'
                  : 'Username Panitia'}
              </label>
              <input
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  tab === 'participant'
                    ? 'Contoh: SD-01, SMA-01, atau AIOT-01'
                    : tab === 'judge'
                    ? 'Masukkan username juri'
                    : 'Masukkan username admin'
                }
                className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-[#0B1F33] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700">
                {tab === 'participant'
                  ? 'Email Ketua atau 4 Digit Terakhir WA Ketua'
                  : 'Password / Kode Akses'}
              </label>
              <div className="relative mt-1.5">
                <input
                  type={tab === 'participant' ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={
                    tab === 'participant'
                      ? 'Email terdaftar atau 4 angka terakhir WA'
                      : 'Masukkan password rahasia'
                  }
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 pr-9 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-[#0B1F33] focus:outline-none"
                />
                <Lock className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-neutral-400" />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1F33] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#14304d]"
            >
              <span>
                Masuk sebagai{' '}
                {tab === 'participant' ? 'Peserta' : tab === 'judge' ? 'Dewan Juri' : 'Panitia'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Direct Public Leaderboard Access Button (Only shown when results are published) */}
          {resultsPublished && (
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="mt-4 flex w-full items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 text-left transition hover:border-[#0B1F33]/40 hover:bg-neutral-50"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1F33]/10 text-[#0B1F33]">
                  <Trophy className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-neutral-900">
                    Lihat Leaderboard &amp; Skor Finalis (Tanpa Login)
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    Peringkat seluruh tim &amp; rincian nilai babak penyisihan
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-neutral-400" />
            </button>
          )}

          {/* Direktori peserta publik (selalu tampil, tanpa login) */}
          <button
            type="button"
            onClick={onOpenDirectory}
            className={`${
              resultsPublished ? 'mt-2.5' : 'mt-4'
            } flex w-full items-center justify-between rounded-xl border border-neutral-300 bg-transparent px-4 py-2.5 text-left transition hover:border-[#0B1F33]/40 hover:bg-white`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white text-[#0B1F33]">
                <ClipboardList className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-neutral-900">Daftar Peserta</p>
                <p className="text-[11px] text-neutral-500">Direktori tim peserta BRC 2026 (tanpa login)</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-neutral-400" />
          </button>

          <p className="mt-6 text-center text-[11px] text-neutral-400">
            Admin Portal: Reynaldo (0821-1449-9617) &middot; Hamra (0851-5916-4493)
          </p>
        </div>
      </main>
    </div>
  );
};
