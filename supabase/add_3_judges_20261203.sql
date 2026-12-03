-- Add 3 new online judges (Update 3 Des 2026: J11 Ahmad Hamra, J12 Mohammad Faisal, J13 Gabriel Asael)
-- Run in Supabase SQL Editor, then run: python scripts/sync_from_sheet.py

INSERT INTO public.portal_accounts (id, username, access_pin, full_name, role, affiliation, active, phone)
VALUES
  ('acc-ahmad',   'ahmad',   'JRI-7kPm-4vRx!', 'Ahmad Hamra',                                    'judge', '★ Binus',              true, ''),
  ('acc-faisal',  'faisal',  'JRI-9nQt-6wBz@', 'Mohammad Faisal Riftiarrasyid, S.Kom., M.Kom.',  'judge', '★ Binus',              true, ''),
  ('acc-gabriel', 'gabriel', 'JRI-3mCy-8hKd#', 'Gabriel Asael Tarigan, S.Kom., M.Kom.',          'judge', 'Dewan Juri Eksternal', true, '')
ON CONFLICT (id) DO UPDATE SET
  username    = EXCLUDED.username,
  full_name   = EXCLUDED.full_name,
  affiliation = EXCLUDED.affiliation,
  active      = EXCLUDED.active;

INSERT INTO public.judges (id, account_id, category_id, judge_code, name, round, confirmation_status, sort_order)
VALUES
  ('smp-ahmad',   'acc-ahmad',   'ci-smp', 'Juri E', 'Ahmad Hamra',                                   'online', 'Acc', 5),
  ('sma-faisal',  'acc-faisal',  'ci-sma', 'Juri G', 'Mohammad Faisal Riftiarrasyid, S.Kom., M.Kom.', 'online', 'Acc', 7),
  ('sma-gabriel', 'acc-gabriel', 'ci-sma', 'Juri H', 'Gabriel Asael Tarigan, S.Kom., M.Kom.',         'online', 'Acc', 8)
ON CONFLICT (id) DO UPDATE SET
  account_id          = EXCLUDED.account_id,
  category_id         = EXCLUDED.category_id,
  judge_code          = EXCLUDED.judge_code,
  name                = EXCLUDED.name,
  confirmation_status = EXCLUDED.confirmation_status,
  sort_order          = EXCLUDED.sort_order;
