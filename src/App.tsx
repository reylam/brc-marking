import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { AdminPortal } from './components/AdminPortal';
import { JudgePortal } from './components/JudgePortal';
import { LoginView } from './components/LoginView';
import { ParticipantPortal } from './components/ParticipantPortal';
import { PublicLeaderboardView } from './components/PublicLeaderboardView';
import {
  loadPortalData,
  reassignTeamGroup,
  saveArenaResult,
  saveOnlineScore,
  savePortalSetting,
  saveTeamUpdate,
  writeAuditLog,
  type PortalData,
} from './lib/supabase';
import type { ArenaResult, AuthSession, OnlineScore } from './types';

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
  const [publicPage, setPublicPage] = useState<'login' | 'leaderboard'>(() =>
    window.location.hash === '#leaderboard' ? 'leaderboard' : 'login'
  );
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#leaderboard') {
        setPublicPage('leaderboard');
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

  const openLogin = () => {
    setPublicPage('login');
    if (window.location.hash === '#leaderboard') {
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

  const handleLogin = (next: AuthSession) => {
    setSession(next);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setSession(null);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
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
    publicPage === 'leaderboard' ? (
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
      />
    );

  if (session?.role === 'admin' && publicPage !== 'leaderboard') {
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
        onLogout={handleLogout}
      />
    );
  } else if (session?.role === 'judge' && publicPage !== 'leaderboard') {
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
  } else if (session?.role === 'participant' && publicPage !== 'leaderboard') {
    const team = data.teams.find((t) => t.id === session.teamId);
    const cat = team ? data.categories.find((c) => c.id === team.category_id) : undefined;
    if (team && cat) {
      view = (
        <ParticipantPortal
          team={team}
          category={cat}
          allCategoryTeams={data.teams.filter((t) => t.category_id === cat.id)}
          allCategoryScores={data.onlineScores.filter((s) => s.category_id === cat.id)}
          allCategoryAllocations={data.allocations.filter((a) => a.category_id === cat.id)}
          arenaResult={data.arenaResults.find((r) => r.team_id === team.id)}
          settings={data.settings}
          onLogout={handleLogout}
        />
      );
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
