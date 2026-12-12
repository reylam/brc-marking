import { describe, expect, it } from 'vitest';
import {
  buildVenueQrPayload,
  DEFAULT_CHECKIN_SCHEDULES,
  evaluateCheckInWindow,
  extractAttendanceFromNotes,
  formatCountdownDuration,
  formatWibDate,
  formatWibTime,
  generateTokenSalt,
  generateVenueToken,
  hashVenueToken,
  isTeamPresent,
  mapCameraError,
  normalizeCheckInSchedules,
  parseVenueQrPayload,
} from './attendance';

describe('attendance helpers', () => {
  it('detects team presence from is_present or checked_in_at', () => {
    expect(isTeamPresent({ is_present: false, checked_in_at: null })).toBe(false);
    expect(isTeamPresent({ is_present: true, checked_in_at: null })).toBe(true);
    expect(isTeamPresent({ is_present: false, checked_in_at: '2026-12-14T01:15:42Z' })).toBe(true);
    expect(isTeamPresent({ is_present: true, checked_in_at: '2026-12-14T01:15:42Z' })).toBe(true);
  });

  it('extracts token from structured BRC2026 venue QR payload', () => {
    expect(parseVenueQrPayload('BRC2026:VENUE:brc26-kmg-8f4q-9x2m')).toEqual({
      ok: true,
      token: 'BRC26-KMG-8F4Q-9X2M',
    });
  });

  it('extracts token from URL query parameter and plain manual input', () => {
    expect(parseVenueQrPayload('https://brc.binus.ac.id/checkin?token=BRC26-GATE-01')).toEqual({
      ok: true,
      token: 'BRC26-GATE-01',
    });
    expect(parseVenueQrPayload('  brc26-kmg-8f4q-9x2m  ')).toEqual({
      ok: true,
      token: 'BRC26-KMG-8F4Q-9X2M',
    });
  });

  it('rejects empty, wrong-event, random URL, and malformed codes', () => {
    expect(parseVenueQrPayload('   ').ok).toBe(false);
    const wrongEvent = parseVenueQrPayload('OTHER2025:VENUE:SECRET123');
    expect(wrongEvent.ok).toBe(false);
    if (!wrongEvent.ok) expect(wrongEvent.error).toContain('salah event');

    const randomUrl = parseVenueQrPayload('https://example.com/menu');
    expect(randomUrl.ok).toBe(false);

    expect(parseVenueQrPayload('123').ok).toBe(false);
    expect(parseVenueQrPayload('BAD TOKEN WITH SPACES').ok).toBe(false);
  });

  it('formats WIB time strictly as HH:mm:ss and date in Indonesian', () => {
    const iso = '2026-12-14T01:05:09.000Z'; // 08:05:09 WIB
    expect(formatWibTime(iso)).toBe('08:05:09');
    expect(formatWibDate(iso)).toContain('2026');
    expect(formatWibTime(null)).toBe('--:--:--');
  });

  it('maps camera permission, missing hardware, and insecure context errors clearly', () => {
    expect(mapCameraError(new Error('NotAllowedError: denied'), true)).toContain('Izin kamera ditolak');
    expect(mapCameraError(new Error('NotFoundError'), true)).toContain('tidak ditemukan');
    expect(mapCameraError(new Error('any'), false)).toContain('HTTPS');
  });

  it('generates strong venue tokens that round-trip through buildVenueQrPayload and parseVenueQrPayload', () => {
    const token = generateVenueToken();
    expect(token).toMatch(/^BRC26-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const payload = buildVenueQrPayload(token);
    expect(payload).toBe(`BRC2026:VENUE:${token}`);
    expect(parseVenueQrPayload(payload)).toEqual({ ok: true, token });
  });

  it('hashes venue tokens deterministically with salt (case-insensitive) and extracts notes attendance', async () => {
    const salt = generateTokenSalt();
    expect(salt).toHaveLength(24);
    const h1 = await hashVenueToken('brc26-abcd-1234', salt);
    const h2 = await hashVenueToken('  BRC26-ABCD-1234 ', salt);
    const hOther = await hashVenueToken('BRC26-XXXX-9999', salt);
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(hOther);

    expect(
      extractAttendanceFromNotes(
        JSON.stringify({ status_karya: 'Sudah', is_present: true, checked_in_at: '2026-12-14T01:00:00Z' })
      )
    ).toEqual({ is_present: true, checked_in_at: '2026-12-14T01:00:00Z' });
    expect(extractAttendanceFromNotes('{"status_karya":"Sudah"}')).toEqual({
      is_present: false,
      checked_in_at: null,
    });
  });

  it('enforces per-category WIB check-in window (before, inside, after, and override)', () => {
    const cfg = DEFAULT_CHECKIN_SCHEDULES;
    // Sumo 500g: 2026-12-14 07:30-09:00 WIB
    const before = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T07:29:59+07:00'));
    expect(before.allowed).toBe(false);
    if (!before.allowed) expect(before.status).toBe('before');

    const atStart = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T07:30:00+07:00'));
    expect(atStart.allowed).toBe(true);
    expect(atStart.status).toBe('open');

    const atEnd = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T09:00:00+07:00'));
    expect(atEnd.allowed).toBe(true);

    const after = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T09:00:01+07:00'));
    expect(after.allowed).toBe(false);
    if (!after.allowed) expect(after.status).toBe('after');

    // Different category on a different day (Soccer: 16 Dec) is still blocked on 14 Dec 08:00 WIB
    const wrongDay = evaluateCheckInWindow('soccer', cfg, Date.parse('2026-12-14T08:00:00+07:00'));
    expect(wrongDay.allowed).toBe(false);

    // Global override unlocks scan immediately
    const unrestricted = evaluateCheckInWindow(
      'sumo-500g',
      { ...cfg, enforce_schedule: false },
      Date.parse('2026-12-12T20:00:00+07:00')
    );
    expect(unrestricted.allowed).toBe(true);
    expect(unrestricted.status).toBe('unrestricted');

    // Countdown formatting & schedule JSON normalization
    expect(formatCountdownDuration(90061000)).toBe('1 hari 01:01:01');
    expect(formatCountdownDuration(3665000)).toBe('01:01:05');
    const normalized = normalizeCheckInSchedules(JSON.stringify({ enforce_schedule: false }));
    expect(normalized.enforce_schedule).toBe(false);
    expect(normalized.categories['ci-sd'].date).toBe('2026-12-14');
  });
});
