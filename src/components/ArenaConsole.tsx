import React, { useMemo, useState } from 'react';
import { Download, Save, Search } from 'lucide-react';
import { downloadCsv } from '../lib/rubrics';
import type { ArenaResult, Category, Judge, Team } from '../types';

interface ArenaConsoleProps {
  categories: Category[];
  judges: Judge[];
  teams: Team[];
  arenaResults: ArenaResult[];
  onSaveArena: (result: ArenaResult) => Promise<void>;
}

const emptyArena = (team: Team): ArenaResult => ({
  team_id: team.id,
  category_id: team.category_id,
  inspection_status: 'Belum',
  pool_group: '',
  wins: 0,
  draws: 0,
  losses: 0,
  goals_for: 0,
  goals_against: 0,
  run1_checkpoint: '',
  run1_time: null,
  run2_checkpoint: '',
  run2_time: null,
  stage_status: 'Penyisihan',
  notes: '',
});

export const ArenaConsole: React.FC<ArenaConsoleProps> = ({
  categories,
  judges,
  teams,
  arenaResults,
  onSaveArena,
}) => {
  const [selectedCatId, setSelectedCatId] = useState(categories[0]?.id || '');
  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ArenaResult>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const activeCat = categories.find((c) => c.id === selectedCatId) || categories[0];
  const catJudge = judges.find((j) => j.category_id === activeCat?.id && j.round === 'arena');

  const resMap = useMemo(() => {
    const m = new Map<string, ArenaResult>();
    for (const r of arenaResults) m.set(r.team_id, r);
    return m;
  }, [arenaResults]);

  const catTeams = useMemo(
    () => teams.filter((t) => t.category_id === activeCat?.id),
    [teams, activeCat]
  );

  const getRow = (t: Team) => drafts[t.id] || resMap.get(t.id) || emptyArena(t);

  const patchRow = (t: Team, patch: Partial<ArenaResult>) => {
    setDrafts((prev) => ({
      ...prev,
      [t.id]: { ...getRow(t), ...patch },
    }));
  };

  const handleSave = async (t: Team) => {
    setSavingId(t.id);
    try {
      await onSaveArena(getRow(t));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[t.id];
        return next;
      });
    } finally {
      setSavingId(null);
    }
  };

  const lfRanks = useMemo(() => {
    const map = new Map<string, { best: number; rank: number }>();
    if (activeCat?.rubric_type !== 'line_follower') return map;
    const entries: { id: string; best: number }[] = [];
    for (const t of catTeams) {
      const r = getRow(t);
      const valid = [r.run1_time, r.run2_time].filter((v): v is number => v !== null && v > 0);
      if (valid.length > 0) entries.push({ id: t.id, best: Math.min(...valid) });
    }
    entries.sort((a, b) => a.best - b.best);
    entries.forEach((e, idx) => map.set(e.id, { best: e.best, rank: idx + 1 }));
    return map;
  }, [activeCat, catTeams, drafts, resMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catTeams;
    return catTeams.filter(
      (t) =>
        t.team_code.toLowerCase().includes(q) ||
        t.team_name.toLowerCase().includes(q) ||
        t.institution.toLowerCase().includes(q)
    );
  }, [catTeams, search]);

  if (!activeCat) return null;

  const isSumo = activeCat.rubric_type === 'sumo';
  const isSoccer = activeCat.rubric_type === 'soccer';
  const isLF = activeCat.rubric_type === 'line_follower';

  const exportArenaCsv = () => {
    const headers = isLF
      ? ['Kode', 'Tim', 'Instansi', 'Inspeksi', 'Run1 CP', 'Run1 (s)', 'Run2 CP', 'Run2 (s)', 'Terbaik (s)', 'Rank', 'Tahap', 'Catatan']
      : isSoccer
      ? ['Kode', 'Tim', 'Instansi', 'Inspeksi', 'Pool', 'M', 'S', 'K', 'G+', 'G-', 'Poin', 'Tahap', 'Catatan']
      : ['Kode', 'Tim', 'Instansi', 'Inspeksi', 'Pool', 'M', 'K', 'Poin', 'Tahap', 'Catatan'];

    const rows = catTeams.map((t) => {
      const r = getRow(t);
      if (isLF) {
        const info = lfRanks.get(t.id);
        return [t.team_code, t.team_name, t.institution, r.inspection_status, r.run1_checkpoint, r.run1_time ?? '', r.run2_checkpoint, r.run2_time ?? '', info?.best ?? '', info?.rank ?? '', r.stage_status, r.notes];
      }
      if (isSoccer) {
        return [t.team_code, t.team_name, t.institution, r.inspection_status, r.pool_group, r.wins, r.draws, r.losses, r.goals_for, r.goals_against, r.wins * 3 + r.draws, r.stage_status, r.notes];
      }
      return [t.team_code, t.team_name, t.institution, r.inspection_status, r.pool_group, r.wins, r.losses, r.wins * 3, r.stage_status, r.notes];
    });
    downloadCsv(`Arena_${activeCat.short_name}_BRC2026.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCatId(cat.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                cat.id === activeCat.id
                  ? 'bg-[#0B1F33] text-white'
                  : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
              }`}
            >
              {cat.short_name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-neutral-500">
          <span>
            Juri: <b className="text-neutral-800">{catJudge?.name || '-'}</b>
          </span>
          <button
            onClick={exportArenaCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-neutral-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode atau nama tim..."
              className="w-full rounded-md border border-neutral-200 bg-neutral-50 py-1.5 pl-8 pr-3 text-xs focus:border-[#0B1F33] focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs text-neutral-500">{activeCat.tech_reminder}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                <th className="px-3 py-2.5">Kode</th>
                <th className="px-3 py-2.5">Tim &amp; Instansi</th>
                <th className="px-2 py-2.5 text-center">Inspeksi</th>
                {!isLF && <th className="px-2 py-2.5 text-center">Pool</th>}
                {isSumo && (
                  <>
                    <th className="px-2 py-2.5 text-center">M</th>
                    <th className="px-2 py-2.5 text-center">K</th>
                    <th className="px-2 py-2.5 text-center">Poin</th>
                  </>
                )}
                {isSoccer && (
                  <>
                    <th className="px-1.5 py-2.5 text-center">M</th>
                    <th className="px-1.5 py-2.5 text-center">S</th>
                    <th className="px-1.5 py-2.5 text-center">K</th>
                    <th className="px-1.5 py-2.5 text-center">G+</th>
                    <th className="px-1.5 py-2.5 text-center">G-</th>
                    <th className="px-2 py-2.5 text-center">Poin</th>
                  </>
                )}
                {isLF && (
                  <>
                    <th className="px-2 py-2.5 text-center">Run 1 CP</th>
                    <th className="px-2 py-2.5 text-center">Run 1 (s)</th>
                    <th className="px-2 py-2.5 text-center">Run 2 CP</th>
                    <th className="px-2 py-2.5 text-center">Run 2 (s)</th>
                    <th className="px-2 py-2.5 text-center">Terbaik</th>
                    <th className="px-2 py-2.5 text-center">Rank</th>
                  </>
                )}
                <th className="px-2 py-2.5 text-center">Tahap</th>
                <th className="px-2 py-2.5">Catatan</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filtered.map((team) => {
                const r = getRow(team);
                const dirty = Boolean(drafts[team.id]);
                const lf = lfRanks.get(team.id);
                return (
                  <tr key={team.id} className={dirty ? 'bg-amber-50/40' : 'hover:bg-neutral-50/70'}>
                    <td className="px-3 py-2.5 font-mono font-semibold text-neutral-800">
                      {team.team_code}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-neutral-900">{team.team_name}</div>
                      <div className="text-[11px] text-neutral-500">{team.institution}</div>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <select
                        value={r.inspection_status}
                        onChange={(e) => patchRow(team, { inspection_status: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="Belum">Belum</option>
                        <option value="Lolos">Lolos</option>
                        <option value="Perlu Revisi">Revisi</option>
                        <option value="Diskualifikasi">Diskualifikasi</option>
                      </select>
                    </td>
                    {!isLF && (
                      <td className="px-2 py-2.5 text-center">
                        <input
                          type="text"
                          value={r.pool_group}
                          onChange={(e) => patchRow(team, { pool_group: e.target.value })}
                          placeholder="-"
                          className="w-11 rounded border border-neutral-300 px-1.5 py-1 text-center font-mono text-xs"
                        />
                      </td>
                    )}
                    {isSumo && (
                      <>
                        <td className="px-2 py-2.5 text-center">
                          <input
                            type="number"
                            min={0}
                            value={r.wins}
                            onChange={(e) => patchRow(team, { wins: Number(e.target.value) || 0 })}
                            className="w-12 rounded border border-neutral-300 px-1.5 py-1 text-center font-mono text-xs"
                          />
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          <input
                            type="number"
                            min={0}
                            value={r.losses}
                            onChange={(e) => patchRow(team, { losses: Number(e.target.value) || 0 })}
                            className="w-12 rounded border border-neutral-300 px-1.5 py-1 text-center font-mono text-xs"
                          />
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono font-semibold text-neutral-900">
                          {r.wins * 3}
                        </td>
                      </>
                    )}
                    {isSoccer && (
                      <>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" min={0} value={r.wins} onChange={(e) => patchRow(team, { wins: Number(e.target.value) || 0 })} className="w-11 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" min={0} value={r.draws} onChange={(e) => patchRow(team, { draws: Number(e.target.value) || 0 })} className="w-11 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" min={0} value={r.losses} onChange={(e) => patchRow(team, { losses: Number(e.target.value) || 0 })} className="w-11 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" min={0} value={r.goals_for} onChange={(e) => patchRow(team, { goals_for: Number(e.target.value) || 0 })} className="w-11 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" min={0} value={r.goals_against} onChange={(e) => patchRow(team, { goals_against: Number(e.target.value) || 0 })} className="w-11 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono font-semibold text-neutral-900">
                          {r.wins * 3 + r.draws}
                        </td>
                      </>
                    )}
                    {isLF && (
                      <>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="text" value={r.run1_checkpoint} onChange={(e) => patchRow(team, { run1_checkpoint: e.target.value })} placeholder="-" className="w-14 rounded border border-neutral-300 px-1 py-1 text-center text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" step={0.01} value={r.run1_time ?? ''} onChange={(e) => patchRow(team, { run1_time: e.target.value === '' ? null : Number(e.target.value) })} placeholder="0.00" className="w-16 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="text" value={r.run2_checkpoint} onChange={(e) => patchRow(team, { run2_checkpoint: e.target.value })} placeholder="-" className="w-14 rounded border border-neutral-300 px-1 py-1 text-center text-xs" />
                        </td>
                        <td className="px-1.5 py-2.5 text-center">
                          <input type="number" step={0.01} value={r.run2_time ?? ''} onChange={(e) => patchRow(team, { run2_time: e.target.value === '' ? null : Number(e.target.value) })} placeholder="0.00" className="w-16 rounded border border-neutral-300 px-1 py-1 text-center font-mono text-xs" />
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono font-semibold text-neutral-900">
                          {lf ? `${lf.best.toFixed(2)}s` : '-'}
                        </td>
                        <td className="px-2 py-2.5 text-center font-mono font-semibold text-neutral-700">
                          {lf ? `#${lf.rank}` : '-'}
                        </td>
                      </>
                    )}
                    <td className="px-2 py-2.5 text-center">
                      <select
                        value={r.stage_status}
                        onChange={(e) => patchRow(team, { stage_status: e.target.value })}
                        className="rounded border border-neutral-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="Penyisihan">Penyisihan</option>
                        <option value="16 Besar">16 Besar</option>
                        <option value="8 Besar">8 Besar</option>
                        <option value="Semifinal">Semifinal</option>
                        <option value="Final">Final</option>
                        <option value="Juara 1">Juara 1</option>
                        <option value="Juara 2">Juara 2</option>
                        <option value="Juara 3">Juara 3</option>
                        <option value="Gugur">Gugur</option>
                      </select>
                    </td>
                    <td className="px-2 py-2.5">
                      <input
                        type="text"
                        value={r.notes}
                        onChange={(e) => patchRow(team, { notes: e.target.value })}
                        placeholder="Catatan..."
                        className="w-28 rounded border border-neutral-200 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        disabled={!dirty || savingId === team.id}
                        onClick={() => handleSave(team)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                          dirty
                            ? 'bg-[#0B1F33] text-white hover:bg-[#14304d]'
                            : 'bg-neutral-100 text-neutral-400'
                        }`}
                      >
                        <Save className="h-3 w-3" />
                        {savingId === team.id ? '...' : 'Simpan'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
