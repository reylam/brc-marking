import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { AdminPortal } from './components/AdminPortal';
import { AttendancePassView } from './components/AttendancePassView';
import { AttendanceScanView } from './components/AttendanceScanView';
import { JudgePortal } from './components/JudgePortal';
import { LoginView } from './components/LoginView';
import { ParticipantPortal } from './components/ParticipantPortal';
import { PublicDirectoryView } from './components/PublicDirectoryView';
import { PublicLeaderboardView } from './components/PublicLeaderboardView';
import { isTeamPresent, isTestTeam } from './lib/attendance';
import {
  fetchAllTeamsAttendance,
  fetchCheckInSchedules,
  fetchTeamAttendance,
  loadPortalData,
  reassignTeamGroup,
  saveArenaResult,
  resetTestTeamCheckIn,
  saveCheckInSchedules,
  saveOnlineScore,
  savePortalSetting,
  saveTeamUpdate,
  setAdminTeamAttendance,
  subscribeAttendanceRealtime,
  verifyTeamCheckIn,
  writeAuditLog,
  type PortalData,
} from './lib/supabase';
import type { ArenaResult, AuthSession, CheckInScheduleConfig, OnlineScore } from './types';

const SESSION_KEY = 'brc2026_auth_session';

export default function App() {
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      return null;
    }
  });
  const [publicPage, setPublicPage] = useState<'login' | 'leaderboard' | 'directory'>(() =>
    window.location.hash === '#leaderboard'
      ? 'leaderboard'
      : window.location.hash === '#peserta'
      ? 'directory'
      : 'login'
  );
  const [participantView, setParticipantView] = useState<'pass' | 'dashboard'>('pass');
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#leaderboard') {
        setPublicPage('leaderboard');
      } else if (window.location.hash === '#peserta') {
        setPublicPage('directory');
      } else if (window.location.hash === '#login' || window.location.hash === '') {
        setPublicPage('login');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openLeaderboard = () => {
    setPublicPage('leaderboard');
    window.location.hash = '#leaderboard';
  };

  const openDirectory = () => {
    setPublicPage('directory');
    window.location.hash = '#peserta';
  };

  const openLogin = () => {
    setPublicPage('login');
    if (window.location.hash === '#leaderboard' || window.location.hash === '#peserta') {
      window.location.hash = '';
    }
  };

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3000);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const loaded = await loadPortalData();
      setData(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data dari Supabase');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const syncAllAttendance = useCallback(async () => {
    const rows = await fetchAllTeamsAttendance();
    if (rows.length === 0) return;
    const map = new Map(rows.map((r) => [r.team_id, r]));
    setData((prev) =>
      prev
        ? {
            ...prev,
            teams: prev.teams.map((t) => {
              const u = map.get(t.id);
              if (!u) return t;
              if (t.is_present === u.is_present && t.checked_in_at === u.checked_in_at) return t;
              return { ...t, is_present: u.is_present, checked_in_at: u.checked_in_at };
            }),
          }
        : prev
    );
  }, []);

  useEffect(() => {
    if (!session || (session.role !== 'admin' && session.role !== 'participant')) {
      setRealtimeConnected(false);
      return;
    }

    const unsubscribe = subscribeAttendanceRealtime(
      (ev) => {
        setData((prev) => {
          if (!prev) return prev;
          let changed = false;
          const nextTeams = prev.teams.map((t) => {
            if (t.id !== ev.team_id) return t;
            if (t.is_present === ev.is_present && t.checked_in_at === ev.checked_in_at) return t;
            changed = true;
            return { ...t, is_present: ev.is_present, checked_in_at: ev.checked_in_at };
          });
          return changed ? { ...prev, teams: nextTeams } : prev;
        });

        if (session.role === 'participant' && session.teamId === ev.team_id) {
          setParticipantView('pass');
          notify(
            'ok',
            ev.is_present
              ? 'Kehadiran tim Anda telah dikonfirmasi secara real-time.'
              : 'Status kehadiran tim Anda direset oleh panitia.'
          );
        } else if (session.role === 'admin' && ev.is_present) {
          notify('ok', `Check-in baru diterima: tim ${ev.team_id}`);
        }
      },
      (connected) => setRealtimeConnected(connected),
      (nextSchedule) => {
        setData((prev) =>
          prev
            ? { ...prev, settings: { ...prev.settings, checkin_schedules: nextSchedule } }
            : prev
        );
      }
    );

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void fetchCheckInSchedules().then((freshSched) => {
        setData((prev) =>
          prev
            ? { ...prev, settings: { ...prev.settings, checkin_schedules: freshSched } }
            : prev
        );
      });
      if (session.role === 'admin') {
        void syncAllAttendance();
      } else if (session.role === 'participant') {
        void fetchTeamAttendance(session.teamId).then((fresh) => {
          if (!fresh) return;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  teams: prev.teams.map((t) =>
                    t.id === session.teamId
                      ? { ...t, is_present: fresh.is_present, checked_in_at: fresh.checked_in_at }
                      : t
                  ),
                }
              : prev
          );
        });
      }
    };

    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribe();
    };
  }, [session, notify, syncAllAttendance]);

  const handleLogin = (next: AuthSession) => {
    setSession(next);
    if (next.role === 'participant') {
      setParticipantView('pass');
      void fetchTeamAttendance(next.teamId).then((fresh) => {
        if (!fresh) return;
        setData((prev) =>
          prev
            ? {
                ...prev,
                teams: prev.teams.map((t) =>
                  t.id === next.teamId
                    ? { ...t, is_present: fresh.is_present, checked_in_at: fresh.checked_in_at }
                    : t
                ),
              }
            : prev
        );
      });
    }
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setSession(null);
    setParticipantView('pass');
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const handleParticipantCheckIn = async (teamId: string, categoryId: string, token: string) => {
    const result = await verifyTeamCheckIn(teamId, token, categoryId);
    setData((prev) =>
      prev
        ? {
            ...prev,
            teams: prev.teams.map((t) =>
              t.id === teamId
                ? { ...t, is_present: result.is_present, checked_in_at: result.checked_in_at }
                : t
            ),
          }
        : prev
    );
    setParticipantView('pass');
    notify(
      'ok',
      result.already_checked_in
        ? 'Kehadiran tim Anda sudah tercatat sebelumnya.'
        : 'Kehadiran berhasil diverifikasi. Tunjukkan Check-In Pass ke panitia.'
    );
  };

  const handleTestResetCheckIn = async (teamId: string) => {
    try {
      const updated = await resetTestTeamCheckIn(teamId);
      setData((prev) =>
        prev
          ? {
              ...prev,
              teams: prev.teams.map((t) =>
                t.id === teamId ? { ...t, is_present: updated.is_present, checked_in_at: updated.checked_in_at } : t
              ),
            }
          : prev
      );
      notify('ok', 'Verifikasi dibatalkan. Silakan scan QR venue lagi untuk menguji.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal membatalkan verifikasi kehadiran.');
    }
  };

  const handleAdminSetAttendance = async (teamId: string, isPresent: boolean) => {
    if (session?.role !== 'admin') return;
    try {
      const updated = await setAdminTeamAttendance(
        session.account.username,
        session.account.access_pin,
        teamId,
        isPresent,
        session.account.full_name
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              teams: prev.teams.map((t) =>
                t.id === teamId
                  ? { ...t, is_present: updated.is_present, checked_in_at: updated.checked_in_at }
                  : t
              ),
            }
          : prev
      );
      notify(
        'ok',
        isPresent
          ? `Tim ${teamId} berhasil ditandai hadir (manual)`
          : `Status kehadiran tim ${teamId} direset`
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal memperbarui status kehadiran');
      throw err;
    }
  };

  const handleSaveCheckInSchedules = async (next: CheckInScheduleConfig) => {
    try {
      const saved = await saveCheckInSchedules(next);
      setData((prev) =>
        prev ? { ...prev, settings: { ...prev.settings, checkin_schedules: saved } } : prev
      );
      void logAudit(
        'UBAH_JADWAL_CHECKIN',
        'setting',
        'checkin_schedules',
        `Kunci jadwal: ${saved.enforce_schedule ? 'AKTIF' : 'BEBAS'}`
      );
      notify(
        'ok',
        saved.enforce_schedule
          ? 'Jadwal rentang jam scan per kategori tersimpan & aktif.'
          : 'Pembatasan jam scan dinonaktifkan (mode bebas / testing).'
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal menyimpan jadwal check-in');
      throw err;
    }
  };

  const logAudit = useCallback(
    async (action: string, entity: string, entityId: string, details: string) => {
      const actor =
        session?.role === 'admin' || session?.role === 'judge'
          ? { name: session.account.full_name, role: session.role }
          : { name: 'Sistem', role: 'system' };
      const saved = await writeAuditLog({
        actor_name: actor.name,
        actor_role: actor.role,
        action,
        entity,
        entity_id: entityId,
        details,
      });
      if (saved) {
        setData((prev) => (prev ? { ...prev, auditLogs: [saved, ...prev.auditLogs].slice(0, 200) } : prev));
      }
    },
    [session]
  );

  const handleSaveOnlineScore = async (score: OnlineScore, silent = false) => {
    if (data?.settings.round_locked) {
      notify('err', 'Babak penyisihan sudah dikunci panitia. Nilai tidak dapat diubah.');
      throw new Error('Babak terkunci');
    }
    const prevScore = data?.onlineScores.find(
      (s) => s.team_id === score.team_id && s.judge_id === score.judge_id
    );
    try {
      const saved = await saveOnlineScore(score);
      setData((prev) => {
        if (!prev) return prev;
        const idx = prev.onlineScores.findIndex(
          (s) => s.team_id === saved.team_id && s.judge_id === saved.judge_id
        );
        const next = [...prev.onlineScores];
        if (idx >= 0) next[idx] = saved;
        else next.push(saved);
        return { ...prev, onlineScores: next };
      });
      if (saved.status === 'submitted') {
        const judge = data?.judges.find((j) => j.id === score.judge_id);
        const wasSubmitted = (prevScore?.status || (prevScore ? 'submitted' : '')) === 'submitted';
        const changed =
          !wasSubmitted ||
          Number(prevScore?.total_score) !== Number(saved.total_score) ||
          prevScore?.compliance_status !== saved.compliance_status ||
          prevScore?.feedback !== saved.feedback;
        if (changed) {
          void logAudit(
            wasSubmitted ? 'EDIT_NILAI' : 'SUBMIT_NILAI',
            'team',
            score.team_id,
            `${judge?.name || score.judge_id}: total ${Number(saved.total_score).toFixed(2)}` +
              (wasSubmitted ? ` (sebelumnya ${Number(prevScore?.total_score).toFixed(2)})` : '') +
              ` · ${saved.compliance_status}`
          );
        }
      }
      if (!silent) {
        notify(
          'ok',
          saved.status === 'submitted'
            ? `Nilai tim ${score.team_id} terkirim (${Number(saved.total_score).toFixed(2)})`
            : `Draft nilai tim ${score.team_id} tersimpan`
        );
      }
    } catch (err) {
      if (!silent) notify('err', err instanceof Error ? err.message : 'Gagal menyimpan nilai');
      throw err;
    }
  };

  const handleSetDisqualification = async (teamId: string, isDisq: boolean, reason: string) => {
    try {
      const updated = await saveTeamUpdate(teamId, {
        is_disqualified: isDisq,
        disqualified_reason: isDisq ? reason : '',
      });
      setData((prev) =>
        prev ? { ...prev, teams: prev.teams.map((t) => (t.id === teamId ? updated : t)) } : prev
      );
      void logAudit(
        isDisq ? 'DISKUALIFIKASI' : 'BATAL_DISKUALIFIKASI',
        'team',
        teamId,
        isDisq ? `Alasan: ${reason}` : 'Status diskualifikasi dibatalkan'
      );
      notify('ok', isDisq ? `Tim ${teamId} didiskualifikasi` : `Diskualifikasi tim ${teamId} dibatalkan`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal mengubah status diskualifikasi');
      throw err;
    }
  };

  const handleSaveLinks = async (
    teamId: string,
    docUrl: string,
    videoUrl: string,
    supportingDocUrl = ''
  ) => {
    try {
      const updated = await saveTeamUpdate(teamId, {
        doc_url: docUrl,
        video_url: videoUrl,
        supporting_doc_url: supportingDocUrl,
        submitted_at: docUrl || videoUrl ? new Date().toISOString() : null,
      });
      setData((prev) =>
        prev ? { ...prev, teams: prev.teams.map((t) => (t.id === teamId ? updated : t)) } : prev
      );
      notify('ok', `Berkas tim ${teamId} diperbarui`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal menyimpan berkas');
      throw err;
    }
  };

  const handleSaveFinalScore = async (teamId: string, finalScore: number | null) => {
    try {
      const updated = await saveTeamUpdate(teamId, { final_offline_score: finalScore });
      setData((prev) =>
        prev ? { ...prev, teams: prev.teams.map((t) => (t.id === teamId ? updated : t)) } : prev
      );
      void logAudit(
        'INPUT_NILAI_FINAL',
        'team',
        teamId,
        finalScore === null ? 'Nilai final dihapus' : `Nilai final offline ${finalScore}`
      );
      notify('ok', `Nilai Final tim ${teamId} tersimpan`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal menyimpan nilai final');
    }
  };

  const handleSaveArena = async (result: ArenaResult) => {
    try {
      const saved = await saveArenaResult(result);
      setData((prev) => {
        if (!prev) return prev;
        const idx = prev.arenaResults.findIndex((r) => r.team_id === saved.team_id);
        const next = [...prev.arenaResults];
        if (idx >= 0) next[idx] = saved;
        else next.push(saved);
        return { ...prev, arenaResults: next };
      });
      notify('ok', `Data arena tim ${result.team_id} tersimpan`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal menyimpan data arena');
      throw err;
    }
  };

  const handleToggleSetting = async (
    key: 'results_published' | 'submission_open' | 'round_locked',
    nextVal: boolean
  ) => {
    try {
      await savePortalSetting(key, nextVal ? 'true' : 'false');
      setData((prev) =>
        prev ? { ...prev, settings: { ...prev.settings, [key]: nextVal } } : prev
      );
      const labels: Record<typeof key, [string, string, string]> = {
        results_published: [
          nextVal ? 'PUBLIKASI_HASIL' : 'SEMBUNYIKAN_HASIL',
          'Pengumuman hasil finalis kini terbuka untuk peserta',
          'Pengumuman hasil disembunyikan dari peserta',
        ],
        submission_open: [
          nextVal ? 'BUKA_SUBMISI' : 'TUTUP_SUBMISI',
          'Submisi karya peserta dibuka',
          'Submisi karya peserta dikunci',
        ],
        round_locked: [
          nextVal ? 'KUNCI_BABAK' : 'BUKA_KUNCI_BABAK',
          'Babak penyisihan dikunci. Peringkat kini resmi.',
          'Kunci babak penyisihan dibuka. Juri dapat mengedit nilai.',
        ],
      };
      const [action, onText, offText] = labels[key];
      void logAudit(action, 'setting', key, `${key} = ${nextVal}`);
      notify('ok', nextVal ? onText : offText);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal mengubah pengaturan');
    }
  };

  const handleSetScoreMethod = async (method: 'raw' | 'zscore') => {
    try {
      await savePortalSetting('score_method', method);
      setData((prev) =>
        prev ? { ...prev, settings: { ...prev.settings, score_method: method } } : prev
      );
      void logAudit(
        'UBAH_METODE_NILAI',
        'setting',
        'score_method',
        `score_method = ${method} (${method === 'zscore' ? 'Normalisasi Z-Score per juri' : 'Rata-rata nilai mentah'})`
      );
      notify(
        'ok',
        method === 'zscore'
          ? 'Metode resmi: Normalisasi Z-Score. Peringkat di semua halaman diperbarui.'
          : 'Metode resmi: Rata-rata nilai mentah. Peringkat di semua halaman diperbarui.'
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal mengubah metode penilaian');
    }
  };

  const handleReassignGroup = async (
    teamId: string,
    categoryId: string,
    groupName: string,
    panelJudgeIds: string[],
    assignedDay: number
  ) => {
    try {
      const savedRows = await reassignTeamGroup(
        teamId,
        categoryId,
        groupName,
        panelJudgeIds,
        assignedDay
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              teams: prev.teams.map((t) =>
                t.id === teamId ? { ...t, group_name: groupName } : t
              ),
              allocations: [
                ...prev.allocations.filter((a) => a.team_id !== teamId),
                ...savedRows,
              ],
            }
          : prev
      );
      notify('ok', `Tim ${teamId} dipindahkan ke ${groupName} (Hari ${assignedDay})`);
      void logAudit('UBAH_GRUP', 'team', teamId, `Pindah ke ${groupName}, Hari ${assignedDay}`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Gagal mengubah grup alokasi');
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA]">
        <div className="flex items-center gap-2.5 text-sm font-medium text-neutral-500">
          <RefreshCw className="h-4 w-4 animate-spin text-[#0B1F33]" />
          Menghubungkan ke Supabase...
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAFA] p-6">
        <div className="max-w-md rounded-xl border border-neutral-200 bg-white p-6 text-center">
          <p className="text-sm font-semibold text-neutral-900">Koneksi Database Bermasalah</p>
          <p className="mt-2 text-xs text-neutral-500">{error}</p>
          <button
            onClick={fetchData}
            className="mt-4 rounded-lg bg-[#0B1F33] px-4 py-2 text-xs font-medium text-white hover:bg-[#14304d]"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  let view: React.ReactNode =
    publicPage === 'directory' ? (
      <PublicDirectoryView onGoLogin={openLogin} />
    ) : publicPage === 'leaderboard' ? (
      <PublicLeaderboardView
        categories={data.categories}
        judges={data.judges}
        teams={data.teams}
        onlineScores={data.onlineScores}
        allocations={data.allocations}
        settings={data.settings}
        onGoLogin={openLogin}
      />
    ) : (
      <LoginView
        accounts={data.accounts}
        teams={data.teams}
        resultsPublished={data.settings.results_published}
        onLogin={handleLogin}
        onOpenLeaderboard={openLeaderboard}
        onOpenDirectory={openDirectory}
      />
    );

  if (session?.role === 'admin' && publicPage === 'login') {
    view = (
      <AdminPortal
        account={session.account}
        categories={data.categories}
        accounts={data.accounts}
        judges={data.judges}
        teams={data.teams}
        onlineScores={data.onlineScores}
        arenaResults={data.arenaResults}
        allocations={data.allocations}
        settings={data.settings}
        auditLogs={data.auditLogs}
        onSetDisqualification={handleSetDisqualification}
        onSaveFinalScore={handleSaveFinalScore}
        onSaveLinks={handleSaveLinks}
        onSaveArena={handleSaveArena}
        onReassignGroup={handleReassignGroup}
        onToggleSetting={handleToggleSetting}
        onSetScoreMethod={handleSetScoreMethod}
        onSetTeamAttendance={handleAdminSetAttendance}
        onSaveCheckInSchedules={handleSaveCheckInSchedules}
        onRefreshAttendance={syncAllAttendance}
        realtimeConnected={realtimeConnected}
        onLogout={handleLogout}
      />
    );
  } else if (session?.role === 'judge' && publicPage === 'login') {
    view = (
      <JudgePortal
        account={session.account}
        categories={data.categories}
        judges={data.judges}
        teams={data.teams}
        onlineScores={data.onlineScores}
        arenaResults={data.arenaResults}
        allocations={data.allocations}
        settings={data.settings}
        onSaveOnlineScore={handleSaveOnlineScore}
        onSaveArena={handleSaveArena}
        onLogout={handleLogout}
      />
    );
  } else if (session?.role === 'participant') {
    const team = data.teams.find((t) => t.id === session.teamId);
    const cat = team ? data.categories.find((c) => c.id === team.category_id) : undefined;
    if (team && cat) {
      if (publicPage === 'login' && !isTeamPresent(team)) {
        // Hard gate: peserta wajib scan barcode venue sebelum mengakses halaman portal lain
        view = (
          <AttendanceScanView
            team={team}
            category={cat}
            scheduleConfig={data.settings.checkin_schedules}
            onVerifyCheckIn={(token) => handleParticipantCheckIn(team.id, cat.id, token)}
            onLogout={handleLogout}
          />
        );
      } else if (publicPage === 'login') {
        view =
          participantView === 'pass' ? (
            <AttendancePassView
              team={team}
              category={cat}
              onContinue={() => setParticipantView('dashboard')}
              onResetCheckIn={isTestTeam(team) ? () => handleTestResetCheckIn(team.id) : undefined}
              onLogout={handleLogout}
            />
          ) : (
            <ParticipantPortal
              team={team}
              category={cat}
              allCategoryTeams={data.teams.filter((t) => t.category_id === cat.id)}
              allCategoryScores={data.onlineScores.filter((s) => s.category_id === cat.id)}
              allCategoryAllocations={data.allocations.filter((a) => a.category_id === cat.id)}
              arenaResult={data.arenaResults.find((r) => r.team_id === team.id)}
              settings={data.settings}
              onShowPass={() => setParticipantView('pass')}
              onLogout={handleLogout}
            />
          );
      }
    }
  }

  return (
    <>
      {view}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-medium text-white shadow-lg ${
              toast.type === 'ok' ? 'bg-[#0B1F33]' : 'bg-red-800'
            }`}
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <XCircle className="h-4 w-4 text-red-300" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </>
  );
}
