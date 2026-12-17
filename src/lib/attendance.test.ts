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
import { DEFAULT_CHECKIN_WAVES } from './checkinWaves';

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
    // Sumo 500g, tim Gelombang 1: 2026-12-14 08:00-10:16 WIB
    const w1 = DEFAULT_CHECKIN_WAVES['sumo-500g'][0].team_ids[0];
    const before = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T07:59:59+07:00'), w1);
    expect(before.allowed).toBe(false);
    if (!before.allowed) expect(before.status).toBe('before');

    const atStart = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T08:00:00+07:00'), w1);
    expect(atStart.allowed).toBe(true);
    expect(atStart.status).toBe('open');

    const atEnd = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T10:16:00+07:00'), w1);
    expect(atEnd.allowed).toBe(true);

    const after = evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T10:16:01+07:00'), w1);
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

  it('applies per-wave check-in windows from the Bracket Data sheets', () => {
    const cfg = DEFAULT_CHECKIN_SCHEDULES;
    const at = (c: string, hm: string, day: string, team?: string) =>
      evaluateCheckInWindow(c, cfg, Date.parse(`2026-12-${day}T${hm}:00+07:00`), team);
    const wave1 = DEFAULT_CHECKIN_WAVES['sumo-500g'][0];
    const wave2 = DEFAULT_CHECKIN_WAVES['sumo-500g'][1];
    expect(wave2.start).toBe('11:00');

    // Tim gelombang 2 (Sumo 500gr, 14 Des): 11:00-11:40, bukan 08:00-10:16 milik gelombang 1
    const w2team = wave2.team_ids[0];
    expect(at('sumo-500g', '10:59', '14', w2team).allowed).toBe(false);
    expect(at('sumo-500g', '11:00', '14', w2team).allowed).toBe(true);
    expect(at('sumo-500g', '11:40', '14', w2team).allowed).toBe(true);
    const late = at('sumo-500g', '11:41', '14', w2team);
    expect(late.allowed).toBe(false);
    if (!late.allowed) {
      expect(late.status).toBe('after');
      expect(late.message).toContain(wave2.label);
    }

    // Tim gelombang 1 sudah tutup pada 11:00, padahal tim gelombang 2 baru boleh masuk
    expect(at('sumo-500g', '11:00', '14', wave1.team_ids[0]).allowed).toBe(false);

    // Tim tak terpetakan memakai rentang keseluruhan kategori (awal gelombang 1 s.d. akhir gelombang terakhir)
    expect(at('sumo-500g', '14:28', '14', 'TIM-BARU').allowed).toBe(true);
    expect(at('sumo-500g', '14:29', '14', 'TIM-BARU').allowed).toBe(false);
    expect(at('sumo-500g', '08:00', '14').allowed).toBe(true);

    // Sumo 3kg: gelombang 1 terbagi dua jendela berbeda (Grup A-B 07:00, Grup C 08:20)
    const [s3a, s3c] = DEFAULT_CHECKIN_WAVES['sumo-3kg'];
    expect(s3a.start).toBe('07:00');
    expect(s3c.start).toBe('08:20');
    expect(at('sumo-3kg', '07:30', '15', s3a.team_ids[0]).allowed).toBe(true);
    expect(at('sumo-3kg', '07:30', '15', s3c.team_ids[0]).allowed).toBe(false);

    // Line Follower memakai "Blok"; setiap tim hanya ada di satu gelombang
    expect(DEFAULT_CHECKIN_WAVES['line-follower'].map((w) => w.label)).toEqual(['Blok 1', 'Blok 2', 'Blok 3', 'Blok 4']);
    for (const [cat, waves] of Object.entries(DEFAULT_CHECKIN_WAVES)) {
      const ids = waves.flatMap((w) => w.team_ids);
      expect(new Set(ids).size, cat).toBe(ids.length);
      for (const w of waves) expect(w.start < w.end, `${cat} ${w.label}`).toBe(true);
    }

    // Sakelar global & kunci kategori tetap mengalahkan gelombang
    expect(
      evaluateCheckInWindow('sumo-500g', { ...cfg, enforce_schedule: false }, Date.parse('2026-12-01T00:00:00+07:00'), w2team).allowed
    ).toBe(true);
  });

  it('lets the TEST-01 test team scan at any time, other teams stay restricted', () => {
    const cfg = DEFAULT_CHECKIN_SCHEDULES;
    const off = Date.parse('2026-12-01T03:00:00+07:00'); // jauh sebelum jadwal
    const test = evaluateCheckInWindow('sumo-500g', cfg, off, 'TEST-01');
    expect(test.allowed).toBe(true);
    expect(test.status).toBe('unrestricted');
    expect(evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-20T03:00:00+07:00'), 'TEST-01').allowed).toBe(true);
    expect(evaluateCheckInWindow('sumo-500g', cfg, off, DEFAULT_CHECKIN_WAVES['sumo-500g'][0].team_ids[0]).allowed).toBe(false);
  });

  it('opens Line Follower all day on 17 Dec 2026 only', () => {
    const cfg = DEFAULT_CHECKIN_SCHEDULES;
    const team = DEFAULT_CHECKIN_WAVES['line-follower'][0].team_ids[0];
    const at = (iso: string, cat = 'line-follower', id = team) =>
      evaluateCheckInWindow(cat, cfg, Date.parse(iso), id).allowed;
    expect(at('2026-12-17T00:00:00+07:00')).toBe(true);
    expect(at('2026-12-17T13:02:00+07:00')).toBe(true);
    expect(at('2026-12-17T23:59:59+07:00')).toBe(true);
    // sebelum dan sesudah hari itu kembali mengikuti jadwal
    expect(at('2026-12-16T23:59:59+07:00')).toBe(false);
    expect(at('2026-12-18T00:00:00+07:00')).toBe(false);
    // kategori lain tidak ikut terbuka
    expect(at('2026-12-17T13:02:00+07:00', 'soccer', DEFAULT_CHECKIN_WAVES.soccer[0].team_ids[0])).toBe(false);
  });

  it('keeps waves for schedules saved before waves existed, but respects admin date/lock edits', () => {
    // Bentuk lama yang tersimpan di database (tanpa "waves", jam masih satu jendela)
    const stored = JSON.stringify({
      enforce_schedule: true,
      categories: {
        'sumo-500g': { date: '2026-12-14', start: '08:00', end: '10:16', location: 'Atrium 2', enabled: true },
        soccer: { date: '2026-12-16', start: '07:00', end: '09:00', location: 'Atrium 1', enabled: false },
      },
    });
    const cfg = normalizeCheckInSchedules(stored);
    expect(cfg.categories['sumo-500g'].waves).toHaveLength(7);
    expect(cfg.categories['sumo-500g'].location).toBe('Atrium 2');
    expect(cfg.categories['sumo-500g'].end).toBe('14:28'); // rentang cadangan ikut gelombang, bukan 10:16
    expect(cfg.categories.soccer.enabled).toBe(false);

    const w2 = DEFAULT_CHECKIN_WAVES['sumo-500g'][1].team_ids[0];
    expect(evaluateCheckInWindow('sumo-500g', cfg, Date.parse('2026-12-14T11:10:00+07:00'), w2).allowed).toBe(true);
    expect(evaluateCheckInWindow('soccer', cfg, Date.parse('2026-12-01T00:00:00+07:00'), 'x').allowed).toBe(true);

    // Jadwal yang sudah disimpan dengan gelombang (hasil edit panitia) dipakai apa adanya
    const edited = normalizeCheckInSchedules(
      JSON.stringify({
        categories: {
          'sumo-500g': {
            date: '2026-12-14', start: '09:00', end: '09:30', location: 'Atrium 1', enabled: true,
            waves: [{ label: 'Khusus', start: '09:00', end: '09:30', team_ids: ['A'] }],
          },
          'line-follower': { date: '2026-12-17', start: '07:00', end: '08:50', location: 'Atrium 1', enabled: true, waves: [] },
        },
      })
    );
    expect(edited.categories['sumo-500g'].waves).toEqual([{ label: 'Khusus', start: '09:00', end: '09:30', team_ids: ['A'] }]);
    expect(edited.categories['line-follower'].waves).toBeUndefined();
  });
});
