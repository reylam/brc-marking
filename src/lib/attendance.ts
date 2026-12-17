import type { CategoryCheckInSlot, CheckInScheduleConfig, CheckInWave, Team } from '../types';
import { DEFAULT_CHECKIN_WAVES } from './checkinWaves';

export const VENUE_QR_PREFIX = 'BRC2026:VENUE:';
const TOKEN_PATTERN = /^[A-Z0-9][A-Z0-9_-]{5,63}$/;
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Jadwal registrasi ulang resmi per kategori berdasarkan Jadwal .xlsx (Main Timeline & sheet kategori).
 * Panitia dapat menyesuaikan jam/tanggal atau menonaktifkan pembatasan di tab Kehadiran & QR.
 */
/** Rentang keseluruhan (awal paling pagi s.d. akhir paling malam) dari daftar gelombang. */
export function waveEnvelope(waves: CheckInWave[]): { start: string; end: string } | null {
  if (!waves.length) return null;
  return {
    start: waves.reduce((m, w) => (w.start < m ? w.start : m), waves[0].start),
    end: waves.reduce((m, w) => (w.end > m ? w.end : m), waves[0].end),
  };
}

function withWaves(catId: string, slot: CategoryCheckInSlot): CategoryCheckInSlot {
  const waves = DEFAULT_CHECKIN_WAVES[catId];
  const env = waves ? waveEnvelope(waves) : null;
  return waves && env ? { ...slot, ...env, waves } : slot;
}

export const DEFAULT_CHECKIN_SCHEDULES: CheckInScheduleConfig = {
  enforce_schedule: true,
  categories: {
    'sumo-500g': withWaves('sumo-500g', { date: '2026-12-14', start: '08:00', end: '10:16', location: 'Atrium 1', enabled: true }),
    'ci-sd': { date: '2026-12-14', start: '07:00', end: '09:30', location: 'Atrium 1', enabled: true },
    'sumo-3kg': withWaves('sumo-3kg', { date: '2026-12-15', start: '07:00', end: '09:00', location: 'Atrium 1', enabled: true }),
    'ci-smp': { date: '2026-12-15', start: '07:00', end: '09:30', location: 'Atrium 1', enabled: true },
    soccer: withWaves('soccer', { date: '2026-12-16', start: '07:00', end: '09:00', location: 'Atrium 1', enabled: true }),
    'ci-sma': { date: '2026-12-16', start: '07:00', end: '09:30', location: 'Atrium 1', enabled: true },
    'line-follower': withWaves('line-follower', { date: '2026-12-17', start: '07:00', end: '08:50', location: 'Atrium 1', enabled: true }),
    aiot: { date: '2026-12-17', start: '07:00', end: '09:30', location: 'Atrium 1', enabled: true },
  },
};

export function normalizeCheckInSchedules(raw?: string | null): CheckInScheduleConfig {
  const base: CheckInScheduleConfig = {
    enforce_schedule: DEFAULT_CHECKIN_SCHEDULES.enforce_schedule,
    categories: { ...DEFAULT_CHECKIN_SCHEDULES.categories },
  };
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<CheckInScheduleConfig>;
    const mergedCats: Record<string, CategoryCheckInSlot> = { ...base.categories };
    if (parsed.categories && typeof parsed.categories === 'object') {
      for (const [catId, slot] of Object.entries(parsed.categories)) {
        if (slot && typeof slot.date === 'string' && typeof slot.start === 'string' && typeof slot.end === 'string') {
          const merged: CategoryCheckInSlot = {
            date: slot.date,
            start: slot.start,
            end: slot.end,
            location: typeof slot.location === 'string' ? slot.location : 'Atrium 1',
            enabled: slot.enabled !== false,
          };
          if ('waves' in slot) {
            // Jadwal yang sudah memuat gelombang (disimpan panitia): pakai apa adanya.
            const waves = sanitizeWaves(slot.waves);
            if (waves.length) merged.waves = waves;
          } else if (DEFAULT_CHECKIN_WAVES[catId]) {
            // Jadwal lama tanpa gelombang: warisi gelombang resmi dari Bracket Data; tanggal/lokasi/kunci tetap milik panitia.
            const waves = DEFAULT_CHECKIN_WAVES[catId];
            Object.assign(merged, waveEnvelope(waves), { waves });
          }
          mergedCats[catId] = merged;
        }
      }
    }
    return {
      enforce_schedule: parsed.enforce_schedule !== false,
      categories: mergedCats,
    };
  } catch {
    return base;
  }
}

function sanitizeWaves(raw: unknown): CheckInWave[] {
  if (!Array.isArray(raw)) return [];
  const timeOk = (v: unknown): v is string => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
  return raw
    .filter((w): w is CheckInWave => !!w && timeOk(w.start) && timeOk(w.end) && Array.isArray(w.team_ids))
    .map((w) => ({
      label: typeof w.label === 'string' && w.label.trim() ? w.label : 'Gelombang',
      start: w.start,
      end: w.end,
      team_ids: w.team_ids.filter((id): id is string => typeof id === 'string'),
    }));
}

export type CheckInWindowStatus =
  | {
      allowed: true;
      status: 'open' | 'unrestricted';
      slot: CategoryCheckInSlot | null;
      closesAtMs: number | null;
      waveLabel: string | null;
    }
  | {
      allowed: false;
      status: 'before' | 'after';
      slot: CategoryCheckInSlot;
      opensAtMs: number;
      closesAtMs: number;
      message: string;
      waveLabel: string | null;
    };

export function formatSlotDateId(dateYmd: string): string {
  const ms = Date.parse(`${dateYmd}T00:00:00+07:00`);
  if (Number.isNaN(ms)) return dateYmd;
  return formatWibDate(new Date(ms));
}

export function formatCountdownDuration(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${days} hari ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

/**
 * Pengecualian sehari: kategori yang boleh check-in sepanjang hari (WIB) pada tanggal tertentu,
 * mengabaikan jam gelombang. Berakhir sendiri begitu tanggalnya lewat.
 */
const OPEN_ALL_DAY: Record<string, string[]> = {
  'line-follower': ['2026-12-17'],
};

function wibDateYmd(ms: number): string {
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
}

export function evaluateCheckInWindow(
  categoryId: string,
  config: CheckInScheduleConfig | undefined,
  nowMs = Date.now(),
  teamId?: string
): CheckInWindowStatus {
  const cfg = config || DEFAULT_CHECKIN_SCHEDULES;
  const baseSlot = cfg.categories[categoryId] || null;
  // Tim uji TEST-01 boleh scan kapan saja (untuk menguji registrasi ulang setiap QR venue diganti).
  if (teamId === TEST_TEAM_CODE) {
    return { allowed: true, status: 'unrestricted', slot: baseSlot, closesAtMs: null, waveLabel: null };
  }
  if (!cfg.enforce_schedule || !baseSlot || !baseSlot.enabled) {
    return { allowed: true, status: 'unrestricted', slot: baseSlot, closesAtMs: null, waveLabel: null };
  }

  const today = wibDateYmd(nowMs);
  if (OPEN_ALL_DAY[categoryId]?.includes(today)) {
    return {
      allowed: true,
      status: 'open',
      slot: { ...baseSlot, date: today, start: '00:00', end: '23:59' },
      closesAtMs: Date.parse(`${today}T23:59:59+07:00`),
      waveLabel: null,
    };
  }

  // Tim yang tercantum di sebuah gelombang memakai jam gelombangnya; selain itu rentang kategori.
  const wave = teamId ? baseSlot.waves?.find((w) => w.team_ids.includes(teamId)) : undefined;
  const slot: CategoryCheckInSlot = wave ? { ...baseSlot, start: wave.start, end: wave.end } : baseSlot;
  const waveLabel = wave ? wave.label : null;

  const opensAtMs = Date.parse(`${slot.date}T${slot.start}:00+07:00`);
  const closesAtMs = Date.parse(`${slot.date}T${slot.end}:00+07:00`);
  if (Number.isNaN(opensAtMs) || Number.isNaN(closesAtMs) || closesAtMs <= opensAtMs) {
    return { allowed: true, status: 'unrestricted', slot, closesAtMs: null, waveLabel };
  }

  const dateLabel = formatSlotDateId(slot.date);
  if (nowMs < opensAtMs) {
    return {
      allowed: false,
      status: 'before',
      slot,
      opensAtMs,
      closesAtMs,
      message: `Registrasi ulang ${waveLabel ? `untuk ${waveLabel}` : 'kategori ini'} belum dibuka. Scan hanya dapat dilakukan pada ${dateLabel} pukul ${slot.start}–${slot.end} WIB.`,
      waveLabel,
    };
  }
  if (nowMs > closesAtMs) {
    return {
      allowed: false,
      status: 'after',
      slot,
      opensAtMs,
      closesAtMs,
      message: `Waktu registrasi ulang ${waveLabel ? waveLabel : 'kategori ini'} (${dateLabel}, ${slot.start}–${slot.end} WIB) telah berakhir. Silakan hubungi panitia di meja registrasi untuk bantuan check-in manual.`,
      waveLabel,
    };
  }
  return { allowed: true, status: 'open', slot, closesAtMs, waveLabel };
}

export function buildVenueQrPayload(token: string): string {
  return `${VENUE_QR_PREFIX}${token.trim().toUpperCase()}`;
}

export function generateVenueToken(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]);
  return `BRC26-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export function generateTokenSalt(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashVenueToken(token: string, salt: string): Promise<string> {
  const input = `${salt}:${token.trim().toUpperCase()}`;
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function extractAttendanceFromNotes(notes?: string | null): {
  is_present: boolean;
  checked_in_at: string | null;
} {
  if (!notes) return { is_present: false, checked_in_at: null };
  try {
    const parsed = JSON.parse(notes) as { is_present?: unknown; checked_in_at?: unknown };
    const checkedAt =
      typeof parsed?.checked_in_at === 'string' && parsed.checked_in_at.trim()
        ? parsed.checked_in_at
        : null;
    return {
      is_present: Boolean(parsed?.is_present || checkedAt),
      checked_in_at: checkedAt,
    };
  } catch {
    return { is_present: false, checked_in_at: null };
  }
}

export type ParsedQrResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

/** Tim uji internal panitia: satu-satunya tim yang boleh membatalkan verifikasi kehadirannya sendiri. */
export const TEST_TEAM_CODE = 'TEST-01';

export function isTestTeam(team: Pick<Team, 'team_code'>): boolean {
  return team.team_code === TEST_TEAM_CODE;
}

export function isTeamPresent(team: Pick<Team, 'is_present' | 'checked_in_at'>): boolean {
  return Boolean(team.is_present || team.checked_in_at);
}

/**
 * Validasi & ekstraksi token rahasia dari hasil scan QR/Barcode atau input manual.
 * Mendukung format:
 * - Payload terstruktur: BRC2026:VENUE:<TOKEN>
 * - URL venue: https://.../?token=<TOKEN> atau ?code=<TOKEN>
 * - Kode manual / barcode 1D: <TOKEN>
 */
export function parseVenueQrPayload(raw: string): ParsedQrResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Kode verifikasi kehadiran tidak boleh kosong.' };
  }

  let candidate = trimmed;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get('token') || url.searchParams.get('code');
      if (!fromQuery) {
        return {
          ok: false,
          error: 'QR Code ini bukan QR kehadiran resmi BINUS Robotics Cup 2026.',
        };
      }
      candidate = fromQuery.trim();
    } catch {
      return {
        ok: false,
        error: 'Format tautan pada QR Code tidak valid.',
      };
    }
  } else if (trimmed.includes(':')) {
    const match = trimmed.match(/^BRC2026:VENUE:(.+)$/i);
    if (!match) {
      return {
        ok: false,
        error:
          'QR Code salah event. Pastikan Anda memindai QR resmi BINUS Robotics Cup 2026 di meja registrasi.',
      };
    }
    candidate = match[1].trim();
  }

  const normalized = candidate.toUpperCase();
  if (!TOKEN_PATTERN.test(normalized)) {
    return {
      ok: false,
      error:
        'Format kode tidak valid. Pindai ulang QR venue atau masukkan kode manual dari panitia.',
    };
  }

  return { ok: true, token: normalized };
}

export function formatWibTime(dateOrIso: Date | string | null | undefined): string {
  if (!dateOrIso) return '--:--:--';
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatWibDate(dateOrIso: Date | string | null | undefined): string {
  if (!dateOrIso) return '-';
  const d = typeof dateOrIso === 'string' ? new Date(dateOrIso) : dateOrIso;
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function mapCameraError(err: unknown, isSecureContext = true): string {
  if (!isSecureContext) {
    return 'Akses kamera memerlukan koneksi HTTPS yang aman. Gunakan input kode manual di bawah untuk melanjutkan.';
  }
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err || '');
  if (/NotAllowedError|PermissionDeniedError|permission/i.test(msg)) {
    return 'Izin kamera ditolak. Aktifkan izin kamera pada browser Anda lalu tekan "Muat Ulang Kamera", atau gunakan input kode manual di bawah.';
  }
  if (/NotFoundError|DevicesNotFoundError|no camera|requested device not found/i.test(msg)) {
    return 'Kamera tidak ditemukan pada perangkat ini. Silakan gunakan input kode manual dari panitia.';
  }
  if (/NotReadableError|TrackStartError|could not start video/i.test(msg)) {
    return 'Kamera sedang digunakan aplikasi lain. Tutup aplikasi kamera lain lalu coba lagi, atau gunakan input kode manual.';
  }
  return 'Gagal membuka kamera perangkat. Coba muat ulang kamera atau masukkan kode verifikasi manual di bawah.';
}
