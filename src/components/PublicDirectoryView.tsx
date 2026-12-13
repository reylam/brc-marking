import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, Search, Users } from 'lucide-react';
import logoImg from '../assets/logo.jpg';
import { fetchPublicDirectory, type PublicDirectoryRow } from '../lib/supabase';

interface PublicDirectoryViewProps {
  onGoLogin: () => void;
}

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 350;

export const PublicDirectoryView: React.FC<PublicDirectoryViewProps> = ({ onGoLogin }) => {
  const [input, setInput] = useState('');
  const [req, setReq] = useState({ q: '', page: 1 });
  const [rows, setRows] = useState<PublicDirectoryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);

  // Debounce pencarian; kembali ke halaman 1 hanya saat kata kunci benar-benar berubah.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setReq((r) => (r.q === input.trim() ? r : { q: input.trim(), page: 1 }));
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [input]);

  useEffect(() => {
    const myId = ++requestId.current;
    setLoading(true);
    setError('');
    fetchPublicDirectory({ search: req.q, page: req.page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (myId !== requestId.current) return;
        if (res.rows.length === 0 && req.page > 1) {
          setReq((r) => ({ ...r, page: 1 }));
          return;
        }
        setRows(res.rows);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((err) => {
        if (myId !== requestId.current) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat daftar peserta');
        setLoading(false);
      });
  }, [req, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (req.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(total, req.page * PAGE_SIZE);
  const goPage = (page: number) => setReq((r) => ({ ...r, page }));

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-neutral-900">
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="BRC 2026"
              className="h-9 w-9 rounded-md border border-neutral-200 object-cover"
            />
            <div>
              <p className="text-sm font-semibold leading-tight text-neutral-900">Daftar Peserta BRC 2026</p>
              <p className="text-[11px] text-neutral-500">Maker Innovation Space, BINUS University</p>
            </div>
          </div>
          <button
            onClick={onGoLogin}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#14304d]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Kembali ke Halaman Login</span>
            <span className="sm:hidden">Login</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-neutral-900">Direktori Tim Peserta</h1>
          <p className="mt-0.5 text-xs text-neutral-500">
            Cari tim berdasarkan kode, nama tim, atau instansi. Email dan nomor WhatsApp ditampilkan dalam
            bentuk tersensor.
          </p>
        </div>

        <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-neutral-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="search"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Cari kode tim, nama tim, atau instansi..."
                aria-label="Cari peserta"
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-xs focus:border-[#0B1F33] focus:bg-white focus:outline-none"
              />
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-neutral-500">
              <Users className="h-3.5 w-3.5 text-neutral-400" />
              {loading && rows.length === 0 ? '...' : `${total} tim`}
            </span>
          </div>

          {error ? (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <p className="text-sm font-semibold text-neutral-900">Daftar peserta tidak dapat dimuat</p>
              <p className="max-w-md text-xs text-neutral-500">{error}</p>
              <button
                onClick={() => setReloadKey((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1F33] px-4 py-2 text-xs font-medium text-white hover:bg-[#14304d]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Lagi
              </button>
            </div>
          ) : (
            <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
              {/* Desktop: tabel */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                      <th className="px-4 py-3">Kode Tim</th>
                      <th className="px-3 py-3">Nama Tim</th>
                      <th className="px-3 py-3">Instansi</th>
                      <th className="px-3 py-3">No. WhatsApp</th>
                      <th className="px-4 py-3">Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {rows.map((r) => (
                      <tr key={r.team_code} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[#0B1F33]">{r.team_code}</td>
                        <td className="px-3 py-2.5 font-medium text-neutral-900">{r.team_name}</td>
                        <td className="px-3 py-2.5 text-neutral-600">{r.institution || '-'}</td>
                        <td className="px-3 py-2.5 font-mono text-neutral-500">{r.wa_masked || '-'}</td>
                        <td className="px-4 py-2.5 font-mono text-neutral-500">{r.email_masked || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: kartu */}
              <ul className="divide-y divide-neutral-100 md:hidden">
                {rows.map((r) => (
                  <li key={r.team_code} className="space-y-1.5 px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#0B1F33] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                        {r.team_code}
                      </span>
                      <span className="text-sm font-semibold text-neutral-900">{r.team_name}</span>
                    </div>
                    <p className="text-xs text-neutral-600">{r.institution || '-'}</p>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-[11px] text-neutral-500">
                      <dt className="text-neutral-400">WA</dt>
                      <dd>{r.wa_masked || '-'}</dd>
                      <dt className="text-neutral-400">Email</dt>
                      <dd className="break-all">{r.email_masked || '-'}</dd>
                    </dl>
                  </li>
                ))}
              </ul>

              {!loading && rows.length === 0 && (
                <p className="px-6 py-12 text-center text-xs text-neutral-400">
                  {req.q ? 'Tidak ada tim yang cocok dengan pencarian Anda.' : 'Belum ada data peserta.'}
                </p>
              )}
              {loading && rows.length === 0 && (
                <p className="px-6 py-12 text-center text-xs text-neutral-400">Memuat daftar peserta...</p>
              )}
            </div>
          )}

          {!error && total > 0 && (
            <div className="flex flex-col items-center justify-between gap-3 border-t border-neutral-100 px-4 py-3 text-xs text-neutral-500 sm:flex-row">
              <span className="font-mono">
                {from}-{to} dari {total}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => goPage(req.page - 1)}
                  disabled={req.page <= 1 || loading}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Sebelumnya
                </button>
                <span className="font-mono">
                  {req.page} / {totalPages}
                </span>
                <button
                  onClick={() => goPage(req.page + 1)}
                  disabled={req.page >= totalPages || loading}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-40"
                >
                  Berikutnya
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
