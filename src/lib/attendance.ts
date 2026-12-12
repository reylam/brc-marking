import type { Team } from '../types';

export const VENUE_QR_PREFIX = 'BRC2026:VENUE:';
const TOKEN_PATTERN = /^[A-Z0-9][A-Z0-9_-]{5,63}$/;
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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
