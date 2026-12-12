import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Lock,
  LogOut,
  ShieldCheck,
  Video,
} from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import { computeCategoryRanking } from '../lib/scoring';
import type { ArenaResult, Category, OnlineScore, PortalSettings, Team, TeamAllocation } from '../types';

interface ParticipantPortalProps {
  team: Team;
  category: Category;
  allCategoryTeams: Team[];
  allCategoryScores: OnlineScore[];
  allCategoryAllocations: TeamAllocation[];
  arenaResult?: ArenaResult;
  settings: PortalSettings;
  onShowPass?: () => void;
  onLogout: () => void;
}

export const ParticipantPortal: React.FC<ParticipantPortalProps> = ({
  team,
  category,
  allCategoryTeams,
  allCategoryScores,
  allCategoryAllocations,
  arenaResult,
  settings,
  onShowPass,
  onLogout,
}) => {
  const isOnline = category.mode === 'online';

  const teamResultSummary = useMemo(() => {
    if (!isOnline) return null;
    const ranking = computeCategoryRanking(
      category,
      allCategoryTeams,
      allCategoryScores,
      allCategoryAllocations,
      settings.score_method
    );
    const mine = ranking.rows.find((r) => r.team.id === team.id);
    const feedbacks = (mine?.submitted || [])
      .map((s) => s.feedback)
      .filter((f) => f && f.trim().length > 0);
    return {
      myAvg: mine?.score ?? null,
      myRank: mine?.rank ?? null,
      isFinalist: Boolean(mine?.isFinalist),
      categoryComplete: ranking.isComplete,
      isDisq: Boolean(team.is_disqualified),
      feedbacks,
    };
  }, [
    isOnline,
    category,
    allCategoryTeams,
    allCategoryScores,
    allCategoryAllocations,
    settings.score_method,
    team.id,
    team.is_disqualified,
  ]);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-8 w-8 rounded-md object-cover border border-neutral-200"
            />
            <div>
              <p className="text-sm font-semibold leading-tight text-neutral-900">
                Pengumuman Peserta BRC 2026
              </p>
              <p className="text-[11px] text-neutral-500">{category.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {onShowPass && (
              <button
                type="button"
                onClick={onShowPass}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Bukti Kehadiran</span>
              </button>
            )}
            <span className="hidden rounded border border-neutral-200 bg-neutral-50 px-2.5 py-1 font-mono text-xs font-medium text-neutral-700 sm:inline-block">
              {team.team_code}
            </span>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {/* Team Identity Card */}
        <section className="rounded-xl border border-neutral-200 bg-white p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#0B1F33]">
                  {team.team_code}
                </span>
                <span className="text-neutral-300">/</span>
                <span className="text-xs font-medium text-neutral-600">{category.name}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Terverifikasi
                </span>
              </div>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900">
                {team.team_name}
              </h1>
              <p className="mt-0.5 text-sm text-neutral-600">{team.institution}</p>
            </div>

            <div className="text-left sm:text-right text-xs text-neutral-500">
              <p>Jalur Pendaftaran</p>
              <p className="mt-0.5 font-medium text-neutral-800">{team.registration_source}</p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-neutral-100 pt-4 text-xs sm:grid-cols-3">
            <div>
              <p className="text-neutral-400">Ketua Tim</p>
              <p className="mt-0.5 font-medium text-neutral-800">{team.leader_name}</p>
            </div>
            <div>
              <p className="text-neutral-400">Anggota Tim</p>
              <p className="mt-0.5 font-medium text-neutral-800">
                {[team.member_1, team.member_2].filter(Boolean).join(', ') || '-'}
              </p>
            </div>
            <div>
              <p className="text-neutral-400">Narahubung Teknis Kategori</p>
              <p className="mt-0.5 font-medium text-neutral-800">
                {category.pic_name} ({category.pic_phone})
              </p>
            </div>
          </div>
        </section>

        {isOnline ? (
          <>
            {/* Main Centerpiece: Official Preliminary Results Announcement */}
            <section className="rounded-xl border border-neutral-200 bg-white p-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-100 pb-4">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900">
                    Pengumuman Hasil Babak Penyisihan (Daring)
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Kuota kelolosan: {category.finalist_quota} tim terbaik menuju Babak Final Luring di BINUS @Kemanggisan
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 font-mono text-[11px] font-medium text-neutral-700">
                  <Clock className="h-3.5 w-3.5 text-[#0B1F33]" />
                  5 Des 2026 · 21.00 WIB
                </span>
              </div>

              {!settings.results_published ? (
                <div className="mt-5 flex items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50 p-5 text-xs text-neutral-600">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold text-neutral-900">
                      Penjurian Babak Penyisihan Sedang Berlangsung
                    </p>
                    <p className="leading-relaxed">
                      Pengumuman resmi diundur menjadi <b>Sabtu, 5 Desember 2026 pukul 21.00 WIB</b> agar
                      seluruh karya dinilai lengkap oleh Dewan Juri. Daftar{' '}
                      <b>{category.finalist_quota} tim finalis</b> beserta skor dan catatan umpan balik Dewan
                      Juri akan tampil di halaman ini setelah diumumkan.
                    </p>
                    <p className="leading-relaxed">
                      Sementara itu, status penilaian tim kamu (Sudah / Draf / Belum Dinilai) dapat dipantau
                      secara real-time di halaman{' '}
                      <a href="#leaderboard" className="font-medium text-[#0B1F33] underline">
                        Leaderboard
                      </a>
                      .
                    </p>
                  </div>
                </div>
              ) : teamResultSummary ? (
                <div className="mt-5 space-y-5">
                  <div
                    className={`rounded-xl border p-5 ${
                      teamResultSummary.isDisq
                        ? 'border-red-200 bg-red-50/70'
                        : teamResultSummary.isFinalist
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : 'border-neutral-200 bg-neutral-50'
                    }`}
                  >
                    <p className="font-mono text-[11px] uppercase tracking-wider text-neutral-500">
                      Keputusan Dewan Juri BRC 2026
                    </p>
                    <p
                      className={`mt-1.5 text-xl font-semibold ${
                        teamResultSummary.isDisq
                          ? 'text-red-800'
                          : teamResultSummary.isFinalist
                          ? 'text-emerald-800'
                          : 'text-neutral-800'
                      }`}
                    >
                      {teamResultSummary.isDisq
                        ? 'Diskualifikasi'
                        : teamResultSummary.isFinalist
                        ? 'SELAMAT! TIM ANDA LOLOS KE BABAK FINAL'
                        : teamResultSummary.myAvg !== null && !teamResultSummary.categoryComplete
                        ? 'Hasil Akhir Kategori Belum Ditetapkan'
                        : teamResultSummary.myAvg !== null
                        ? 'Terima Kasih Telah Berpartisipasi (Belum Lolos Final)'
                        : 'Nilai Belum Tersedia'}
                    </p>
                    {teamResultSummary.isDisq && team.disqualified_reason && (
                      <p className="mt-1.5 text-xs text-red-800/90">Alasan: {team.disqualified_reason}</p>
                    )}
                    {teamResultSummary.isFinalist && (
                      <p className="mt-1.5 text-xs text-emerald-800/90">
                        Silakan lakukan konfirmasi kehadiran Babak Final dan ikuti Technical Meeting Finalis
                        sesuai arahan panitia kategori ({category.pic_name}: {category.pic_phone}).
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 rounded-lg border border-neutral-200 bg-white p-4 sm:grid-cols-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-neutral-400">
                        {settings.score_method === 'zscore'
                          ? 'Nilai Penyisihan (Terstandar)'
                          : 'Rata-Rata Nilai Penyisihan'}
                      </p>
                      <p className="mt-1 font-mono text-xl font-semibold text-[#0B1F33]">
                        {teamResultSummary.myAvg !== null
                          ? `${teamResultSummary.myAvg.toFixed(2)}`
                          : '-'}
                        <span className="text-xs font-normal text-neutral-400"> / 100</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-neutral-400">
                        Peringkat Kategori
                      </p>
                      <p className="mt-1 font-mono text-xl font-semibold text-neutral-900">
                        {teamResultSummary.myRank ? `#${teamResultSummary.myRank}` : '-'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-neutral-400">
                        Kontribusi ke Skor Akhir
                      </p>
                      <p className="mt-1 font-mono text-xl font-semibold text-neutral-900">
                        {teamResultSummary.myAvg !== null
                          ? `${(teamResultSummary.myAvg * 0.4).toFixed(2)}`
                          : '-'}
                        <span className="text-xs font-normal text-neutral-400"> (40%)</span>
                      </p>
                    </div>
                  </div>

                  {teamResultSummary.feedbacks.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-neutral-800">
                        Catatan Umpan Balik Dewan Juri
                      </p>
                      <ul className="mt-2 space-y-2">
                        {teamResultSummary.feedbacks.map((fb, idx) => (
                          <li
                            key={idx}
                            className="rounded-lg border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs leading-relaxed text-neutral-700"
                          >
                            {fb}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : null}
            </section>

            {/* Read-Only Registered Files Status (Managed by Panitia) */}
            <section className="rounded-xl border border-neutral-200 bg-white p-6">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-neutral-900">
                    Status Berkas Karya Terdaftar
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Tautan berkas dikelola dan diverifikasi oleh Panitia BRC 2026.
                  </p>
                </div>
                {team.doc_url && team.video_url ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" />
                    Berkas Terdata
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600">
                    Menunggu Sinkronisasi Panitia
                  </span>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {team.doc_url ? (
                  <a
                    href={team.doc_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#0B1F33]" />
                      {category.rubric_type === 'aiot' ? 'Full Proposal (PDF)' : 'Makalah Karya (PDF)'}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-neutral-400" />
                  </a>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-dashed border-neutral-200 px-4 py-3 text-xs text-neutral-400">
                    <FileText className="h-4 w-4" />
                    Berkas dokumen sedang diproses panitia
                  </div>
                )}

                {team.video_url ? (
                  <a
                    href={team.video_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs font-medium text-neutral-800 transition hover:bg-neutral-100"
                  >
                    <span className="flex items-center gap-2">
                      <Video className="h-4 w-4 text-[#0B1F33]" />
                      Video Demonstrasi
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-neutral-400" />
                  </a>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-dashed border-neutral-200 px-4 py-3 text-xs text-neutral-400">
                    <Video className="h-4 w-4" />
                    Tautan video sedang diproses panitia
                  </div>
                )}
              </div>
            </section>
          </>
        ) : (
          /* Offline Arena Participant Status */
          <section className="rounded-xl border border-neutral-200 bg-white p-6">
            <h2 className="text-base font-semibold text-neutral-900">
              Status Pertandingan Arena Luring
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Kategori ini dilaksanakan secara luring di Kampus BINUS University @Kemanggisan, Jakarta.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-4 text-xs">
              <div>
                <p className="text-neutral-400">Status Inspeksi</p>
                <p className="mt-1 font-semibold text-neutral-900">
                  {arenaResult?.inspection_status || 'Belum Inspeksi'}
                </p>
              </div>
              <div>
                <p className="text-neutral-400">Tahap Saat Ini</p>
                <p className="mt-1 font-semibold text-neutral-900">
                  {arenaResult?.stage_status || 'Penyisihan'}
                </p>
              </div>
              {category.rubric_type === 'line_follower' ? (
                <>
                  <div>
                    <p className="text-neutral-400">Run 1 / Run 2</p>
                    <p className="mt-1 font-mono font-semibold text-neutral-900">
                      {arenaResult?.run1_time ? `${arenaResult.run1_time}s` : '-'} /{' '}
                      {arenaResult?.run2_time ? `${arenaResult.run2_time}s` : '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-neutral-400">Checkpoint</p>
                    <p className="mt-1 font-medium text-neutral-900">
                      {arenaResult?.run1_checkpoint || arenaResult?.run2_checkpoint || '-'}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <p className="text-neutral-400">Pool / Grup</p>
                    <p className="mt-1 font-mono font-semibold text-neutral-900">
                      {arenaResult?.pool_group || '-'}
                    </p>
                  </div>
                  <div>
                    <p className="text-neutral-400">Rekor (M-S-K)</p>
                    <p className="mt-1 font-mono font-semibold text-neutral-900">
                      {arenaResult ? `${arenaResult.wins}-${arenaResult.draws}-${arenaResult.losses}` : '0-0-0'}
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-xs text-neutral-600">
              {category.tech_reminder}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
