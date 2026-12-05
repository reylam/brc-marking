-- Add 4 new online judges (Update 3 Des 2026: J11 Judge 11, J12 Mohammad Faisal, J13 Gabriel Asael, J14 Imam Pamuji)
-- Update 5 Des 2026: seluruh alokasi Samson (SD-G1 & SMP-G1) dialihkan ke Judge 11 (J11) -> tambah sd-ahmad
-- Update 5 Des 2026 (v2): Samson juga menggantikan Marcel di SMA-G1C, SMA-G4C, SMA-G4D (diinput lewat akun J11) -> tambah sma-ahmad
-- Update 5 Des 2026 (v3): seluruh alokasi Rinda di AIoT (AIOT-G1 & AIOT-G2) dialihkan ke Imam Pamuji -> tambah aiot-imam
-- Run in Supabase SQL Editor, then run: python scripts/sync_from_sheet.py

INSERT INTO public.portal_accounts (id, username, access_pin, full_name, role, affiliation, active, phone)
VALUES
  ('acc-ahmad',   'ahmad',   'JRI-7kPm-4vRx!', 'Judge 11',                                       'judge', '★ Binus',              true, ''),
  ('acc-faisal',  'faisal',  'JRI-9nQt-6wBz@', 'Mohammad Faisal Riftiarrasyid, S.Kom., M.Kom.',  'judge', '★ Binus',              true, ''),
  ('acc-gabriel', 'gabriel', 'JRI-3mCy-8hKd#', 'Gabriel Asael Tarigan, S.Kom., M.Kom.',          'judge', 'Dewan Juri Eksternal', true, ''),
  ('acc-imam',    'imam',    'JRI-5pLk-2vTn$', 'Imam Pamuji, S.T.',                              'judge', 'Dewan Juri Eksternal', true, '')
ON CONFLICT (id) DO UPDATE SET
  username    = EXCLUDED.username,
  full_name   = EXCLUDED.full_name,
  affiliation = EXCLUDED.affiliation,
  active      = EXCLUDED.active;

INSERT INTO public.judges (id, account_id, category_id, judge_code, name, round, confirmation_status, sort_order)
VALUES
  ('sd-ahmad',    'acc-ahmad',   'ci-sd',  'Juri D', 'Judge 11',                                      'online', 'Acc', 4),
  ('smp-ahmad',   'acc-ahmad',   'ci-smp', 'Juri E', 'Judge 11',                                      'online', 'Acc', 5),
  ('sma-ahmad',   'acc-ahmad',   'ci-sma', 'Juri J', 'Judge 11',                                      'online', 'Acc', 10),
  ('sma-faisal',  'acc-faisal',  'ci-sma', 'Juri G', 'Mohammad Faisal Riftiarrasyid, S.Kom., M.Kom.', 'online', 'Acc', 7),
  ('sma-gabriel', 'acc-gabriel', 'ci-sma', 'Juri H', 'Gabriel Asael Tarigan, S.Kom., M.Kom.',         'online', 'Acc', 8),
  ('sma-imam',    'acc-imam',    'ci-sma', 'Juri I', 'Imam Pamuji, S.T.',                             'online', 'Acc', 9),
  ('aiot-imam',   'acc-imam',    'aiot',   'Juri E', 'Imam Pamuji, S.T.',                             'online', 'Acc', 5)
ON CONFLICT (id) DO UPDATE SET
  account_id          = EXCLUDED.account_id,
  category_id         = EXCLUDED.category_id,
  judge_code          = EXCLUDED.judge_code,
  name                = EXCLUDED.name,
  confirmation_status = EXCLUDED.confirmation_status,
  sort_order          = EXCLUDED.sort_order;
