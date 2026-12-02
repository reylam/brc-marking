import json
import os
import re
import secrets
import sys
import urllib.request
import urllib.error
import openpyxl

SRC_TEAMS = r'C:\Users\rey\Downloads\Dashboard BRC Registration Form.xlsx'
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_JSON = os.path.join(BASE_DIR, 'scripts', 'seed_data.json')
CREDS_TXT = os.path.join(BASE_DIR, 'KREDENSIAL_RAHASIA.txt')

SUPABASE_URL = os.environ.get('SUPABASE_URL', 'https://kgkicilbdyqqrbizrrww.supabase.co')
SUPABASE_SECRET_KEY = os.environ.get('SUPABASE_SECRET_KEY', '')

# Unambiguous strong alphabet (no 0/O/1/l/I)
ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

def gen_password(prefix: str) -> str:
    p1 = ''.join(secrets.choice(ALPHABET) for _ in range(4))
    p2 = ''.join(secrets.choice(ALPHABET) for _ in range(4))
    p3 = ''.join(secrets.choice('!@#$%&*') for _ in range(1))
    return f'{prefix}-{p1}-{p2}{p3}'

CATEGORIES = [
    {
        'id': 'ci-sd',
        'excel_key': '5. Creative Robot (SD)',
        'name': 'Creative Robot (SD)',
        'short_name': 'CI-SD',
        'mode': 'online',
        'rubric_type': 'creative_robot',
        'finalist_quota': 15,
        'code_prefix': 'SD',
        'tech_reminder': 'Batasan SD: Arduino dasar atau kit robotik termodifikasi. Dilarang menggunakan IoT (WiFi/Cloud/Internet) dan dilarang kendali Bluetooth/remote saat demonstrasi.',
        'pic_name': 'Davin',
        'pic_phone': '+62 813-8962-9064',
        'sort_order': 1,
    },
    {
        'id': 'ci-smp',
        'excel_key': '6. Creative Robot (SMP)',
        'name': 'Creative Robot (SMP)',
        'short_name': 'CI-SMP',
        'mode': 'online',
        'rubric_type': 'creative_robot',
        'finalist_quota': 15,
        'code_prefix': 'SMP',
        'tech_reminder': 'Batasan SMP: Arduino/ESP32/ESP8266. IoT diperbolehkan hanya 1 arah (monitoring/notifikasi). Dilarang kendali jarak jauh (RF/IR/Bluetooth/Aplikasi). Robot wajib tetap berjalan normal jika koneksi terputus.',
        'pic_name': 'Arief',
        'pic_phone': '+62 812-1357-0129',
        'sort_order': 2,
    },
    {
        'id': 'ci-sma',
        'excel_key': '7. Creative Robot (SMA)',
        'name': 'Creative Robot (SMA)',
        'short_name': 'CI-SMA',
        'mode': 'online',
        'rubric_type': 'creative_robot',
        'finalist_quota': 15,
        'code_prefix': 'SMA',
        'tech_reminder': 'Batasan SMA: Arduino/ESP32/ESP8266. IoT 2 arah (monitoring dan kendali WiFi/internet) diperbolehkan. Tidak menggunakan remote RF/IR konvensional sebagai kendali utama. Penerapan AI dasar (TinyML/Fuzzy) mendapat nilai tambah.',
        'pic_name': 'Naufal',
        'pic_phone': '+62 813-8300-0179',
        'sort_order': 3,
    },
    {
        'id': 'aiot',
        'excel_key': '8. AIoT Innovation (Mahasiswa & Umum)',
        'name': 'AIoT Innovation (Mahasiswa & Umum)',
        'short_name': 'AIoT',
        'mode': 'online',
        'rubric_type': 'aiot',
        'finalist_quota': 15,
        'code_prefix': 'AIOT',
        'tech_reminder': 'Ketentuan AIoT: Wajib integrasi fungsional AI + IoT. Purwarupa fisik dan simulasi perangkat lunak diperlakukan setara. Full Proposal 15-20 halaman (Harvard Style). Bukti similarity/Turnitin >20% berakibat diskualifikasi.',
        'pic_name': 'Owen & Khalisa',
        'pic_phone': '+62 858-4967-2843 / +62 811-9124-004',
        'sort_order': 4,
    },
    {
        'id': 'sumo-500g',
        'excel_key': '1. Sumobot 500 gr (Umum)',
        'name': 'Sumobot 500 gr (Umum)',
        'short_name': 'Sumo 500g',
        'mode': 'arena',
        'rubric_type': 'sumo',
        'finalist_quota': 0,
        'code_prefix': 'S500',
        'tech_reminder': 'Inspeksi berat maksimal 500 gram dan dimensi standar arena sebelum pertandingan.',
        'pic_name': 'PIC Lomba',
        'pic_phone': '+62 812-1357-0129',
        'sort_order': 5,
    },
    {
        'id': 'sumo-3kg',
        'excel_key': '2. Sumobot 3 kg (Umum)',
        'name': 'Sumobot 3 kg (Umum)',
        'short_name': 'Sumo 3kg',
        'mode': 'arena',
        'rubric_type': 'sumo',
        'finalist_quota': 0,
        'code_prefix': 'S3KG',
        'tech_reminder': 'Inspeksi berat maksimal 3 kg dan dimensi standar arena sebelum pertandingan.',
        'pic_name': 'PIC Lomba',
        'pic_phone': '+62 812-1357-0129',
        'sort_order': 6,
    },
    {
        'id': 'soccer',
        'excel_key': '3. Soccer Bot (Umum)',
        'name': 'Soccer Bot (Umum)',
        'short_name': 'Soccer Bot',
        'mode': 'arena',
        'rubric_type': 'soccer',
        'finalist_quota': 0,
        'code_prefix': 'SOC',
        'tech_reminder': 'Pertandingan Soccer Bot luring di BINUS @Kemanggisan. Poin: Menang = 3, Seri = 1, Kalah = 0.',
        'pic_name': 'PIC Lomba',
        'pic_phone': '+62 812-1357-0129',
        'sort_order': 7,
    },
    {
        'id': 'line-follower',
        'excel_key': '4. Line Follower (Umum)',
        'name': 'Line Follower (Umum)',
        'short_name': 'Line Follower',
        'mode': 'arena',
        'rubric_type': 'line_follower',
        'finalist_quota': 0,
        'code_prefix': 'LF',
        'tech_reminder': 'Time Trial 2 Run. Waktu tercepat otomatis menjadi penentu peringkat.',
        'pic_name': 'PIC Lomba',
        'pic_phone': '+62 812-1357-0129',
        'sort_order': 8,
    },
]

# Strong random passwords generated per account + Binus / Binus Senior tags matching Artifact flow
PORTAL_ACCOUNTS = [
    {'id': 'acc-reynaldo', 'username': 'reynaldo', 'access_pin': gen_password('ADM'), 'full_name': 'Reynaldo', 'role': 'admin', 'affiliation': 'Panitia BRC 2026 (MIS BINUS)', 'phone': '0821-1449-9617', 'active': True},
    {'id': 'acc-hamra', 'username': 'hamra', 'access_pin': gen_password('ADM'), 'full_name': 'Hamra', 'role': 'admin', 'affiliation': 'Panitia BRC 2026 (MIS BINUS)', 'phone': '0851-5916-4493', 'active': True},
    {'id': 'acc-ibnu', 'username': 'ibnu', 'access_pin': gen_password('JRI'), 'full_name': 'Muhammad Ibnu Sina, S.T., M.Pd', 'role': 'judge', 'affiliation': 'TBOTICS', 'phone': '', 'active': True},
    {'id': 'acc-samson', 'username': 'samson', 'access_pin': gen_password('JRI'), 'full_name': 'Samson Nduru, S.Kom., M.Kom.', 'role': 'judge', 'affiliation': '★ Binus', 'phone': '', 'active': True},
    {'id': 'acc-hansel', 'username': 'hansel', 'access_pin': gen_password('JRI'), 'full_name': 'Hansel Mitchell Tumanggor', 'role': 'judge', 'affiliation': 'Dewan Juri Eksternal', 'phone': '', 'active': True},
    {'id': 'acc-septian', 'username': 'septian', 'access_pin': gen_password('JRI'), 'full_name': 'Septian Reza Saputra, S.Kom.', 'role': 'judge', 'affiliation': 'Dewan Juri Eksternal', 'phone': '', 'active': True},
    {'id': 'acc-marcel', 'username': 'marcel', 'access_pin': gen_password('JRI'), 'full_name': 'Marcel Saputra, S.T., MBA', 'role': 'judge', 'affiliation': '★★ Binus Senior', 'phone': '', 'active': True},
    {'id': 'acc-bakti', 'username': 'bakti', 'access_pin': gen_password('JRI'), 'full_name': 'Bakti Amirul Jabar, S.Si., M.Kom.', 'role': 'judge', 'affiliation': '★★ Binus Senior', 'phone': '', 'active': True},
    {'id': 'acc-rinda', 'username': 'rinda', 'access_pin': gen_password('JRI'), 'full_name': 'Dr. Rinda Hedwig, S.Kom., M.T.', 'role': 'judge', 'affiliation': '★★ Binus Senior', 'phone': '', 'active': True},
    {'id': 'acc-erna', 'username': 'erna', 'access_pin': gen_password('JRI'), 'full_name': 'Erna Fransisca Angela Sihotang, S.Stat., M.Kom.', 'role': 'judge', 'affiliation': '★ Binus', 'phone': '', 'active': True},
    {'id': 'acc-ilman', 'username': 'ilman', 'access_pin': gen_password('JRI'), 'full_name': 'Ilman Mursyidan, S.Pd., M.Kom.', 'role': 'judge', 'affiliation': 'Dewan Juri Eksternal', 'phone': '', 'active': True},
    {'id': 'acc-edo', 'username': 'edo', 'access_pin': gen_password('JRI'), 'full_name': 'Eduardus Michael Gunawan, B.E.', 'role': 'judge', 'affiliation': 'Dewan Juri Eksternal', 'phone': '', 'active': True},
    {'id': 'acc-dandy', 'username': 'dandy', 'access_pin': gen_password('ARN'), 'full_name': 'Dandy Arif', 'role': 'judge', 'affiliation': 'Dewan Juri Arena Sumobot', 'phone': '', 'active': True},
    {'id': 'acc-tbotics', 'username': 'tbotics', 'access_pin': gen_password('ARN'), 'full_name': 'TBOTICS', 'role': 'judge', 'affiliation': 'Dewan Juri Arena', 'phone': '', 'active': True},
]

JUDGES = [
    # CI-SD (3 judges in Grup SD)
    {'id': 'sd-ibnu', 'account_id': 'acc-ibnu', 'category_id': 'ci-sd', 'judge_code': 'Juri A', 'name': 'Muhammad Ibnu Sina, S.T., M.Pd', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'sd-samson', 'account_id': 'acc-samson', 'category_id': 'ci-sd', 'judge_code': 'Juri B', 'name': 'Samson Nduru, S.Kom., M.Kom. ★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 2},
    {'id': 'sd-hansel', 'account_id': 'acc-hansel', 'category_id': 'ci-sd', 'judge_code': 'Juri C', 'name': 'Hansel Mitchell Tumanggor', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 3},

    # CI-SMP (4 judges across SMP-1, SMP-2, SMP-3)
    {'id': 'smp-septian', 'account_id': 'acc-septian', 'category_id': 'ci-smp', 'judge_code': 'Juri A', 'name': 'Septian Reza Saputra, S.Kom.', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'smp-samson', 'account_id': 'acc-samson', 'category_id': 'ci-smp', 'judge_code': 'Juri B', 'name': 'Samson Nduru, S.Kom., M.Kom. ★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 2},
    {'id': 'smp-ibnu', 'account_id': 'acc-ibnu', 'category_id': 'ci-smp', 'judge_code': 'Juri C', 'name': 'Muhammad Ibnu Sina, S.T., M.Pd', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 3},
    {'id': 'smp-hansel', 'account_id': 'acc-hansel', 'category_id': 'ci-smp', 'judge_code': 'Juri D', 'name': 'Hansel Mitchell Tumanggor', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 4},

    # CI-SMA (6 judges across SMA-1, SMA-2, SMA-3, SMA-4)
    {'id': 'sma-marcel', 'account_id': 'acc-marcel', 'category_id': 'ci-sma', 'judge_code': 'Juri A', 'name': 'Marcel Saputra, S.T., MBA ★★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'sma-bakti', 'account_id': 'acc-bakti', 'category_id': 'ci-sma', 'judge_code': 'Juri B', 'name': 'Bakti Amirul Jabar, S.Si., M.Kom. ★★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 2},
    {'id': 'sma-rinda', 'account_id': 'acc-rinda', 'category_id': 'ci-sma', 'judge_code': 'Juri C', 'name': 'Dr. Rinda Hedwig, S.Kom., M.T. ★★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 3},
    {'id': 'sma-erna', 'account_id': 'acc-erna', 'category_id': 'ci-sma', 'judge_code': 'Juri D', 'name': 'Erna Fransisca Angela Sihotang, S.Stat., M.Kom. ★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 4},
    {'id': 'sma-ilman', 'account_id': 'acc-ilman', 'category_id': 'ci-sma', 'judge_code': 'Juri E', 'name': 'Ilman Mursyidan, S.Pd., M.Kom.', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 5},
    {'id': 'sma-edo', 'account_id': 'acc-edo', 'category_id': 'ci-sma', 'judge_code': 'Juri F', 'name': 'Eduardus Michael Gunawan, B.E.', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 6},

    # AIoT (4 judges across AIoT-1, AIoT-2)
    {'id': 'aiot-rinda', 'account_id': 'acc-rinda', 'category_id': 'aiot', 'judge_code': 'Juri A', 'name': 'Dr. Rinda Hedwig, S.Kom., M.T. ★★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'aiot-erna', 'account_id': 'acc-erna', 'category_id': 'aiot', 'judge_code': 'Juri B', 'name': 'Erna Fransisca Angela Sihotang, S.Stat., M.Kom. ★', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 2},
    {'id': 'aiot-ilman', 'account_id': 'acc-ilman', 'category_id': 'aiot', 'judge_code': 'Juri C', 'name': 'Ilman Mursyidan, S.Pd., M.Kom.', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 3},
    {'id': 'aiot-edo', 'account_id': 'acc-edo', 'category_id': 'aiot', 'judge_code': 'Juri D', 'name': 'Eduardus Michael Gunawan, B.E.', 'round': 'online', 'confirmation_status': 'Acc', 'sort_order': 4},

    # Final Offline (60%)
    {'id': 'final-sd-ibnu', 'account_id': 'acc-ibnu', 'category_id': 'ci-sd', 'judge_code': 'Juri A', 'name': 'Muhammad Ibnu Sina, S.T., M.Pd', 'round': 'final', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'final-sd-tbotics', 'account_id': 'acc-tbotics', 'category_id': 'ci-sd', 'judge_code': 'Juri B', 'name': 'TBOTICS', 'round': 'final', 'confirmation_status': 'Pending', 'sort_order': 2},
    {'id': 'final-smp-marcel', 'account_id': 'acc-marcel', 'category_id': 'ci-smp', 'judge_code': 'Juri A', 'name': 'Marcel Saputra, S.T., MBA ★★', 'round': 'final', 'confirmation_status': 'To be Confirmed', 'sort_order': 1},
    {'id': 'final-sma-rinda', 'account_id': 'acc-rinda', 'category_id': 'ci-sma', 'judge_code': 'Juri A', 'name': 'Dr. Rinda Hedwig, S.Kom., M.T. ★★', 'round': 'final', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'final-sma-marcel', 'account_id': 'acc-marcel', 'category_id': 'ci-sma', 'judge_code': 'Juri B', 'name': 'Marcel Saputra, S.T., MBA ★★', 'round': 'final', 'confirmation_status': 'To be Confirmed', 'sort_order': 2},
    {'id': 'final-sma-bakti', 'account_id': 'acc-bakti', 'category_id': 'ci-sma', 'judge_code': 'Juri C', 'name': 'Bakti Amirul Jabar, S.Si., M.Kom. ★★', 'round': 'final', 'confirmation_status': 'Acc', 'sort_order': 3},
    {'id': 'final-aiot-edo', 'account_id': 'acc-edo', 'category_id': 'aiot', 'judge_code': 'Juri A', 'name': 'Eduardus Michael Gunawan, B.E.', 'round': 'final', 'confirmation_status': 'To be Confirmed', 'sort_order': 1},
    {'id': 'final-aiot-ilman', 'account_id': 'acc-ilman', 'category_id': 'aiot', 'judge_code': 'Juri B', 'name': 'Ilman Mursyidan, S.Pd., M.Kom.', 'round': 'final', 'confirmation_status': 'Acc', 'sort_order': 2},
    {'id': 'final-aiot-erna', 'account_id': 'acc-erna', 'category_id': 'aiot', 'judge_code': 'Juri C', 'name': 'Erna Fransisca Angela Sihotang, S.Stat., M.Kom. ★', 'round': 'final', 'confirmation_status': 'Acc', 'sort_order': 3},
    {'id': 'final-aiot-marcel', 'account_id': 'acc-marcel', 'category_id': 'aiot', 'judge_code': 'Juri D (*opsional)', 'name': 'Marcel Saputra, S.T., MBA ★★', 'round': 'final', 'confirmation_status': 'To be Confirmed', 'sort_order': 4},

    # Arena Offline
    {'id': 'arena-sumo500-dandy', 'account_id': 'acc-dandy', 'category_id': 'sumo-500g', 'judge_code': 'Juri Utama', 'name': 'Dandy Arif', 'round': 'arena', 'confirmation_status': 'Confirmed', 'sort_order': 1},
    {'id': 'arena-sumo3k-dandy', 'account_id': 'acc-dandy', 'category_id': 'sumo-3kg', 'judge_code': 'Juri Utama', 'name': 'Dandy Arif', 'round': 'arena', 'confirmation_status': 'Confirmed', 'sort_order': 1},
    {'id': 'arena-soccer-tbotics', 'account_id': 'acc-tbotics', 'category_id': 'soccer', 'judge_code': 'Juri Utama', 'name': 'TBOTICS', 'round': 'arena', 'confirmation_status': 'Acc', 'sort_order': 1},
    {'id': 'arena-lf-tbotics', 'account_id': 'acc-tbotics', 'category_id': 'line-follower', 'judge_code': 'Juri Utama', 'name': 'TBOTICS', 'round': 'arena', 'confirmation_status': 'To be Confirmed', 'sort_order': 1},
]

# Exact Panel Group Names matching the Artifact flow!
GROUP_PANEL_PLAN = {
    'ci-sd': [
        ('Grup SD', 12, ['sd-ibnu', 'sd-samson', 'sd-hansel']),
    ],
    'ci-smp': [
        ('SMP-1', 13, ['smp-septian', 'smp-samson', 'smp-ibnu']),
        ('SMP-2', 12, ['smp-septian', 'smp-samson', 'smp-hansel']),
        ('SMP-3', 12, ['smp-septian', 'smp-ibnu', 'smp-hansel']),
    ],
    'ci-sma': [
        ('SMA-1', 13, ['sma-marcel', 'sma-bakti', 'sma-rinda']),
        ('SMA-2', 13, ['sma-marcel', 'sma-bakti', 'sma-erna']),
        ('SMA-3', 13, ['sma-marcel', 'sma-ilman', 'sma-edo']),
        ('SMA-4', 12, ['sma-bakti', 'sma-ilman', 'sma-edo']),
    ],
    'aiot': [
        ('AIoT-1', 14, ['aiot-rinda', 'aiot-erna', 'aiot-ilman']),
        ('AIoT-2', 13, ['aiot-rinda', 'aiot-erna', 'aiot-edo']),
    ],
}

PORTAL_SETTINGS = [
    {'key': 'results_published', 'value': 'false'},
    {'key': 'submission_open', 'value': 'false'},
]

def extract():
    wb = openpyxl.load_workbook(SRC_TEAMS, data_only=True)
    ws = wb['Rekap Peserta']
    key_to_cat = {c['excel_key']: c for c in CATEGORIES}
    counters = {c['id']: 0 for c in CATEGORIES}
    teams = []

    for label, offset in [('Reguler', 0), ('Partner', 14)]:
        for r in range(7, ws.max_row + 1):
            cat_raw = ws.cell(r, 3 + offset).value
            ver = str(ws.cell(r, 12 + offset).value or '').strip()
            if not cat_raw or ver.lower() != 'ya':
                continue
            cat_key = str(cat_raw).strip()
            if cat_key not in key_to_cat:
                continue
            cat = key_to_cat[cat_key]
            counters[cat['id']] += 1
            idx = counters[cat['id']]
            code = f"{cat['code_prefix']}-{idx:02d}"
            wa_raw = str(ws.cell(r, 7 + offset).value or '').strip()
            digits = re.sub(r'\D', '', wa_raw)
            last4 = digits[-4:] if len(digits) >= 4 else '2026'
            email = str(ws.cell(r, 8 + offset).value or '').strip().lower()
            ang1 = str(ws.cell(r, 9 + offset).value or '').strip()
            ang2 = str(ws.cell(r, 10 + offset).value or '').strip()
            teams.append({
                'id': code,
                'category_id': cat['id'],
                'team_code': code,
                'team_name': str(ws.cell(r, 4 + offset).value or '').strip(),
                'institution': str(ws.cell(r, 6 + offset).value or '').strip(),
                'leader_name': str(ws.cell(r, 5 + offset).value or '').strip(),
                'leader_email': email,
                'leader_phone_last4': last4,
                'member_1': '' if ang1 == '-' else ang1,
                'member_2': '' if ang2 == '-' else ang2,
                'registration_source': label,
                'group_name': '',
                'project_title': '',
                'subtheme': '',
                'doc_url': '',
                'video_url': '',
                'submitted_at': None,
                'final_offline_score': None,
                'committee_notes': '',
                'sort_order': idx,
            })

    team_allocations = []
    for cat_id, groups in GROUP_PANEL_PLAN.items():
        cat_teams = [t for t in teams if t['category_id'] == cat_id]
        cursor = 0
        for g_name, quota, panel_judge_ids in groups:
            slice_teams = cat_teams[cursor:cursor + quota]
            cursor += quota
            n = len(slice_teams)
            for i, tm in enumerate(slice_teams):
                tm['group_name'] = g_name
                day = 1 if i < (n + 2) // 3 else (2 if i < ((n + 2) // 3) + ((n + 1) // 3) else 3)
                for jid in panel_judge_ids:
                    team_allocations.append({
                        'team_id': tm['id'],
                        'judge_id': jid,
                        'category_id': cat_id,
                        'group_name': g_name,
                        'assigned_day': day,
                    })

    categories_clean = [{k: v for k, v in c.items() if k not in ('excel_key', 'code_prefix')} for c in CATEGORIES]
    payload = {
        'categories': categories_clean,
        'portal_accounts': PORTAL_ACCOUNTS,
        'judges': JUDGES,
        'teams': teams,
        'portal_settings': PORTAL_SETTINGS,
        'team_allocations': team_allocations,
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # Save local confidential credentials sheet for Admin (gitignored!)
    lines = [
        '========================================================================',
        'KREDENSIAL RAHASIA PORTAL PENJURIAN BRC 2026 (JANGAN PUBLIKASIKAN)',
        '========================================================================',
        '',
        '--- ADMIN / PANITIA ---',
    ]
    for acc in PORTAL_ACCOUNTS:
        if acc['role'] == 'admin':
            lines.append(f"{acc['full_name']} ({acc['phone']}) | username: {acc['username']} | password: {acc['access_pin']}")
    lines += ['', '--- DEWAN JURI ---']
    for acc in PORTAL_ACCOUNTS:
        if acc['role'] == 'judge':
            lines.append(f"{acc['full_name']} [{acc['affiliation']}] | username: {acc['username']} | password: {acc['access_pin']}")
    with open(CREDS_TXT, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines) + '\n')

    print(f"Extracted {len(categories_clean)} categories, {len(PORTAL_ACCOUNTS)} accounts, {len(JUDGES)} judges, {len(teams)} teams, {len(team_allocations)} allocations.")
    print(f"Saved confidential credentials -> {CREDS_TXT}")
    return payload

def api_delete(query):
    url = f"{SUPABASE_URL}/rest/v1/{query}"
    req = urllib.request.Request(
        url,
        method='DELETE',
        headers={
            'apikey': SUPABASE_SECRET_KEY,
            'Authorization': f'Bearer {SUPABASE_SECRET_KEY}',
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        print(f"  [DELETE {query}] -> HTTP {resp.status}")

def upsert_table(table, rows, conflict_col='id', chunk_size=100):
    url = f"{SUPABASE_URL}/rest/v1/{table}?on_conflict={conflict_col}"
    for i in range(0, len(rows), chunk_size):
        chunk = rows[i:i + chunk_size]
        body = json.dumps(chunk).encode('utf-8')
        req = urllib.request.Request(
            url,
            data=body,
            method='POST',
            headers={
                'apikey': SUPABASE_SECRET_KEY,
                'Authorization': f'Bearer {SUPABASE_SECRET_KEY}',
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates,return=minimal',
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                print(f"  [{table}] upserted {i+1}-{i+len(chunk)} -> HTTP {resp.status}")
        except urllib.error.HTTPError as e:
            err_body = e.read().decode('utf-8', errors='replace')
            raise RuntimeError(f"Failed upserting {table}: HTTP {e.code} - {err_body}")

def seed(payload):
    if not SUPABASE_SECRET_KEY:
        raise SystemExit('ERROR: Set SUPABASE_SECRET_KEY env var to seed.')
    print(f"Seeding live Supabase at {SUPABASE_URL} ...")
    upsert_table('categories', payload['categories'], 'id')
    upsert_table('portal_accounts', payload['portal_accounts'], 'id')
    api_delete('team_allocations?assigned_day=gt.0')
    upsert_table('judges', payload['judges'], 'id')
    upsert_table('teams', payload['teams'], 'id')
    upsert_table('portal_settings', payload['portal_settings'], 'key')
    upsert_table('team_allocations', payload['team_allocations'], 'team_id,judge_id')
    print("LIVE SUPABASE HARDENED SEED COMPLETE!")

if __name__ == '__main__':
    data = extract()
    if '--seed' in sys.argv:
        seed(data)
