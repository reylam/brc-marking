import React, { useEffect, useState } from 'react';

// Jadwal pengumuman finalis (WIB = UTC+7)
export const ANNOUNCEMENT_AT = new Date('2026-12-05T21:00:00+07:00');
export const ANNOUNCEMENT_LABEL = 'Sabtu, 5 Desember 2026 · 21.00 WIB';

function parts(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  };
}

export const AnnouncementCountdown: React.FC = () => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const remaining = ANNOUNCEMENT_AT.getTime() - now;
  const p = parts(remaining);
  const units: [string, number][] = [
    ...(p.days > 0 ? ([['Hari', p.days]] as [string, number][]) : []),
    ['Jam', p.hours],
    ['Menit', p.minutes],
    ['Detik', p.seconds],
  ];

  return (
    <div className="rounded-2xl border border-neutral-200 bg-[#0B1F33] p-5 text-center text-white shadow-xs">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
        Pengumuman Finalis Babak Penyisihan
      </p>
      <p className="mt-0.5 text-xs text-white/70">{ANNOUNCEMENT_LABEL}</p>

      {remaining > 0 ? (
        <div className="mt-4 flex items-center justify-center gap-2 sm:gap-3">
          {units.map(([label, value], i) => (
            <React.Fragment key={label}>
              {i > 0 && <span className="pb-4 font-mono text-xl font-bold text-white/40">:</span>}
              <div className="min-w-[64px] rounded-xl bg-white/10 px-3 py-2">
                <p className="font-mono text-3xl font-extrabold tabular-nums sm:text-4xl">
                  {String(value).padStart(2, '0')}
                </p>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-white/60">
                  {label}
                </p>
              </div>
            </React.Fragment>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm font-semibold text-amber-300">
          Pengumuman akan segera ditampilkan. Silakan muat ulang halaman ini.
        </p>
      )}
    </div>
  );
};
