import type { CheckInWave } from '../types';

/**
 * Gelombang check-in per kategori, diambil dari sheet "Check-in Pitstop" pada
 * Bracket Data (Line Follower, Soccer Robot, Sumo 3kg, Sumo 500gr).
 * Tim dipetakan lewat id tim (cocok nama ke database). Tim yang tidak tercantum di sini
 * memakai rentang keseluruhan kategori (awal gelombang pertama s.d. akhir gelombang terakhir).
 */
export const DEFAULT_CHECKIN_WAVES: Record<string, CheckInWave[]> = {
  'sumo-500g': [
    {
      label: 'Gelombang 1 (Grup A, B, C, D)',
      start: '08:00',
      end: '10:16',
      team_ids: [
        'S500-03',
        'S500-07',
        'S500-09',
        'S500-11',
        'S500-17',
        'S500-20',
        'S500-24',
        'S500-27',
        'S500-35',
        'S500-37',
        'S500-41',
        'S500-43',
        'S500-44',
        'S500-52',
        'S500-53',
        'S500-54'
      ]
    },
    {
      label: 'Gelombang 2 (Grup E, F)',
      start: '11:00',
      end: '11:40',
      team_ids: [
        'S500-05',
        'S500-22',
        'S500-26',
        'S500-29',
        'S500-39',
        'S500-50',
        'S500-51',
        'S500-55'
      ]
    },
    {
      label: 'Gelombang 3 (Grup G, H)',
      start: '11:14',
      end: '11:54',
      team_ids: [
        'S500-10',
        'S500-12',
        'S500-18',
        'S500-21',
        'S500-33',
        'S500-36',
        'S500-38'
      ]
    },
    {
      label: 'Gelombang 4 (Grup I, J, K)',
      start: '12:24',
      end: '13:04',
      team_ids: [
        'S500-04',
        'S500-06',
        'S500-08',
        'S500-25',
        'S500-31',
        'S500-32',
        'S500-42',
        'S500-45',
        'S500-46'
      ]
    },
    {
      label: 'Gelombang 5 (Grup L, M, N)',
      start: '12:38',
      end: '13:18',
      team_ids: [
        'S500-01',
        'S500-02',
        'S500-15',
        'S500-19',
        'S500-23',
        'S500-28',
        'S500-40',
        'S500-47',
        'S500-49'
      ]
    },
    {
      label: 'Gelombang 6 (Grup O)',
      start: '13:34',
      end: '14:14',
      team_ids: [
        'S500-14',
        'S500-16',
        'S500-34'
      ]
    },
    {
      label: 'Gelombang 7 (Grup P)',
      start: '13:48',
      end: '14:28',
      team_ids: [
        'S500-13',
        'S500-30',
        'S500-48'
      ]
    }
  ],
  'sumo-3kg': [
    {
      label: 'Gelombang 1 (Grup A, B)',
      start: '07:00',
      end: '09:00',
      team_ids: [
        'S3KG-04',
        'S3KG-06',
        'S3KG-12',
        'S3KG-21',
        'S3KG-24',
        'S3KG-26',
        'S3KG-27',
        'S3KG-32',
        'S3KG-35'
      ]
    },
    {
      label: 'Gelombang 1 (Grup C)',
      start: '08:20',
      end: '09:00',
      team_ids: [
        'S3KG-02',
        'S3KG-03',
        'S3KG-10',
        'S3KG-17'
      ]
    },
    {
      label: 'Gelombang 2 (Grup D, E, F)',
      start: '10:26',
      end: '11:06',
      team_ids: [
        'S3KG-05',
        'S3KG-07',
        'S3KG-09',
        'S3KG-11',
        'S3KG-16',
        'S3KG-18',
        'S3KG-19',
        'S3KG-23',
        'S3KG-25',
        'S3KG-28',
        'S3KG-30',
        'S3KG-31',
        'S3KG-34',
        'S3KG-36'
      ]
    },
    {
      label: 'Gelombang 3 (Grup G, H)',
      start: '12:46',
      end: '13:26',
      team_ids: [
        'S3KG-01',
        'S3KG-08',
        'S3KG-14',
        'S3KG-15',
        'S3KG-20',
        'S3KG-22',
        'S3KG-29',
        'S3KG-33'
      ]
    }
  ],
  soccer: [
    {
      label: 'Gelombang 1 (Grup A)',
      start: '07:00',
      end: '09:00',
      team_ids: [
        'SOC-01',
        'SOC-21',
        'SOC-22',
        'SOC-39'
      ]
    },
    {
      label: 'Gelombang 2 (Grup B)',
      start: '07:00',
      end: '09:00',
      team_ids: [
        'SOC-03',
        'SOC-05',
        'SOC-17',
        'SOC-19'
      ]
    },
    {
      label: 'Gelombang 3 (Grup C)',
      start: '09:00',
      end: '09:40',
      team_ids: [
        'SOC-04',
        'SOC-16',
        'SOC-34',
        'SOC-38'
      ]
    },
    {
      label: 'Gelombang 4 (Grup D)',
      start: '09:08',
      end: '09:48',
      team_ids: [
        'SOC-20',
        'SOC-26',
        'SOC-31',
        'SOC-44'
      ]
    },
    {
      label: 'Gelombang 5 (Grup E)',
      start: '09:48',
      end: '10:28',
      team_ids: [
        'SOC-23',
        'SOC-28',
        'SOC-29',
        'SOC-33'
      ]
    },
    {
      label: 'Gelombang 6 (Grup F)',
      start: '09:56',
      end: '10:36',
      team_ids: [
        'SOC-14',
        'SOC-18',
        'SOC-35',
        'SOC-40'
      ]
    },
    {
      label: 'Gelombang 7 (Grup G)',
      start: '10:36',
      end: '11:16',
      team_ids: [
        'SOC-09',
        'SOC-12',
        'SOC-15',
        'SOC-24'
      ]
    },
    {
      label: 'Gelombang 8 (Grup H)',
      start: '10:44',
      end: '11:24',
      team_ids: [
        'SOC-06',
        'SOC-13',
        'SOC-32',
        'SOC-36'
      ]
    },
    {
      label: 'Gelombang 9 (Grup I)',
      start: '11:24',
      end: '12:04',
      team_ids: [
        'SOC-11',
        'SOC-25',
        'SOC-27',
        'SOC-43'
      ]
    },
    {
      label: 'Gelombang 10 (Grup J)',
      start: '11:32',
      end: '12:12',
      team_ids: [
        'SOC-07',
        'SOC-08',
        'SOC-30',
        'SOC-41'
      ]
    },
    {
      label: 'Gelombang 11 (Grup K)',
      start: '12:12',
      end: '12:52',
      team_ids: [
        'SOC-02',
        'SOC-10',
        'SOC-37',
        'SOC-42'
      ]
    }
  ],
  'line-follower': [
    {
      label: 'Blok 1',
      start: '07:00',
      end: '08:50',
      team_ids: [
        'LF-03',
        'LF-04',
        'LF-05',
        'LF-06',
        'LF-13',
        'LF-18',
        'LF-22',
        'LF-32',
        'LF-33',
        'LF-36',
        'LF-38',
        'LF-43',
        'LF-44',
        'LF-45',
        'LF-46'
      ]
    },
    {
      label: 'Blok 2',
      start: '09:00',
      end: '09:32',
      team_ids: [
        'LF-01',
        'LF-02',
        'LF-10',
        'LF-12',
        'LF-16',
        'LF-26',
        'LF-28',
        'LF-34',
        'LF-35',
        'LF-37',
        'LF-41',
        'LF-47',
        'LF-50',
        'LF-53'
      ]
    },
    {
      label: 'Blok 3',
      start: '09:42',
      end: '10:14',
      team_ids: [
        'LF-08',
        'LF-17',
        'LF-20',
        'LF-24',
        'LF-25',
        'LF-29',
        'LF-31',
        'LF-39',
        'LF-40',
        'LF-48',
        'LF-51'
      ]
    },
    {
      label: 'Blok 4',
      start: '10:24',
      end: '10:56',
      team_ids: [
        'LF-09',
        'LF-11',
        'LF-14',
        'LF-19',
        'LF-21',
        'LF-23',
        'LF-27',
        'LF-30',
        'LF-42',
        'LF-49',
        'LF-52'
      ]
    }
  ]
};
