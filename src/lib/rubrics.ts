import type { RubricCriterion, RubricType } from '../types';

export const CREATIVE_ROBOT_SUBTHEMES = [
  '1. Lingkungan & Aksi Iklim (SDG 6, 13, 14, 15)',
  '2. Pangan, Kesehatan & Kesejahteraan (SDG 2, 3)',
  '3. Pendidikan & Inklusi Sosial (SDG 1, 4, 5, 10)',
  '4. Energi Bersih & Kota Cerdas (SDG 7, 9, 11)',
  '5. Komunitas & Ekonomi Berkelanjutan (SDG 8, 12, 16, 17)',
];

export const AIOT_SUBTHEMES = [
  '1. AIoT untuk Ketahanan Lingkungan & Mitigasi Iklim (SDG 6, 13, 14, 15)',
  '2. AIoT untuk Precision Agriculture & Kesehatan Presisi (SDG 2, 3)',
  '3. AIoT untuk Aksesibilitas & Pemberdayaan Sosial Inklusif (SDG 1, 4, 5, 10)',
  '4. AIoT untuk Smart Grid & Infrastruktur Kota Cerdas (SDG 7, 9, 11)',
  '5. AIoT untuk Ekonomi Sirkular & Ketahanan Komunitas (SDG 8, 12, 16, 17)',
];

export const CREATIVE_ROBOT_RUBRIC: RubricCriterion[] = [
  {
    key: 'tema',
    code: '01',
    label: 'Kesesuaian Tema & Subtema',
    weight: 0.15,
    weightLabel: '15%',
    section: 'Makalah',
    description: 'Keterkaitan permasalahan dan solusi robot terhadap tema BRC 2026 serta subtema SDGs.',
  },
  {
    key: 'orisinalitas',
    code: '02',
    label: 'Orisinalitas & Kreativitas Ide',
    weight: 0.25,
    weightLabel: '25%',
    section: 'Makalah',
    description: 'Keaslian gagasan, nilai pembeda, kreativitas sesuai jenjang (nilai tambah AI dasar SMA).',
  },
  {
    key: 'teknis',
    code: '03',
    label: 'Kelayakan Teknis & Batasan Jenjang',
    weight: 0.20,
    weightLabel: '20%',
    section: 'Makalah & Video',
    description: 'Kejelasan rangkaian/cara kerja serta kepatuhan ketat terhadap batasan teknologi jenjang.',
  },
  {
    key: 'dampak',
    code: '04',
    label: 'Dampak & Manfaat SDGs',
    weight: 0.15,
    weightLabel: '15%',
    section: 'Makalah',
    description: 'Relevansi dampak sosial/lingkungan terhadap target SDGs serta potensi implementasi nyata.',
  },
  {
    key: 'makalah',
    code: '05',
    label: 'Kualitas Penulisan Makalah',
    weight: 0.10,
    weightLabel: '10%',
    section: 'Makalah',
    description: 'Kelengkapan sistematika 9 bagian, format A4/TNR 12/spasi 1,5 (maks. 20 hlm), tata bahasa & referensi.',
  },
  {
    key: 'video',
    code: '06',
    label: 'Kualitas Video Demonstrasi',
    weight: 0.15,
    weightLabel: '15%',
    section: 'Video',
    description: 'Kejelasan demonstrasi fungsi nyata, alur (ide, proses, demo), kreativitas, >=720p, maks. 7 menit.',
  },
];

export const AIOT_RUBRIC: RubricCriterion[] = [
  {
    key: 'format',
    code: '01',
    label: 'Format & Bahasa (Harvard Style)',
    weight: 0.05,
    weightLabel: '5%',
    section: 'Proposal (70%)',
    description: 'Format A4, TNR 12, spasi 1,15, 15-20 hlm, bahasa ilmiah, dan konsistensi sitasi Harvard Style.',
  },
  {
    key: 'bab1',
    code: '02',
    label: 'BAB I: Pendahuluan',
    weight: 0.15,
    weightLabel: '15%',
    section: 'Proposal (70%)',
    description: 'Kejelasan latar belakang berbasis data, ketajaman rumusan masalah, relevansi tujuan & manfaat.',
  },
  {
    key: 'bab2',
    code: '03',
    label: 'BAB II: Tinjauan Pustaka',
    weight: 0.15,
    weightLabel: '15%',
    section: 'Proposal (70%)',
    description: 'Kedalaman kajian penelitian terdahulu (state of the art AIoT) dan ketepatan landasan teori AI-IoT.',
  },
  {
    key: 'bab3',
    code: '04',
    label: 'BAB III: Metodologi & Rancangan AI-IoT',
    weight: 0.25,
    weightLabel: '25%',
    section: 'Proposal (70%)',
    description: 'Ketepatan metode penelitian, arsitektur integrasi fungsional AI-IoT, transparansi data, kelayakan teknis.',
  },
  {
    key: 'bab4',
    code: '05',
    label: 'BAB IV: Rencana Anggaran & Jadwal',
    weight: 0.05,
    weightLabel: '5%',
    section: 'Proposal (70%)',
    description: 'Kewajaran estimasi biaya komponen/pengujian serta realistis jadwal pelaksanaan penelitian.',
  },
  {
    key: 'bab5',
    code: '06',
    label: 'BAB V: Penutup',
    weight: 0.05,
    weightLabel: '5%',
    section: 'Proposal (70%)',
    description: 'Kesesuaian kesimpulan sementara dan target luaran dengan tujuan penelitian.',
  },
  {
    key: 'vid_inovasi',
    code: '7A',
    label: 'Video: Cara Kerja & Inovasi Purwarupa/Simulasi',
    weight: 0.15,
    weightLabel: '15%',
    section: 'Video (50% x 30%)',
    description: 'Demonstrasi nyata purwarupa fisik/simulasi (setara), bukti integrasi AI-IoT, dan fitur inovatif.',
  },
  {
    key: 'vid_efisiensi',
    code: '7B',
    label: 'Video: Efisiensi Solusi & Kejelasan Konten',
    weight: 0.09,
    weightLabel: '9%',
    section: 'Video (30% x 30%)',
    description: 'Efisiensi solusi yang ditawarkan serta kejelasan penyampaian alur kerja sistem.',
  },
  {
    key: 'vid_kreativitas',
    code: '7C',
    label: 'Video: Kreativitas & Kesesuaian Format',
    weight: 0.06,
    weightLabel: '6%',
    section: 'Video (20% x 30%)',
    description: 'Kreativitas penyajian visual/audio, identitas tim, >=720p (16:9), durasi 3-7 menit.',
  },
];

export function getRubric(rubricType: RubricType): RubricCriterion[] {
  return rubricType === 'aiot' ? AIOT_RUBRIC : CREATIVE_ROBOT_RUBRIC;
}

export function getSubthemes(rubricType: RubricType): string[] {
  return rubricType === 'aiot' ? AIOT_SUBTHEMES : CREATIVE_ROBOT_SUBTHEMES;
}

export function calculateWeightedTotal(
  rubricType: RubricType,
  criteriaScores: Record<string, number | null | undefined>
): number {
  const rubric = getRubric(rubricType);
  let total = 0;
  for (const item of rubric) {
    const raw = criteriaScores[item.key];
    if (raw === null || raw === undefined) continue;
    const val = Number(raw);
    const clamped = Number.isFinite(val) ? Math.max(0, Math.min(100, val)) : 0;
    total += clamped * item.weight;
  }
  return Math.round(total * 100) / 100;
}

export function calculateAiotSubtotals(criteriaScores: Record<string, number | null | undefined>): {
  proposal: number;
  video: number;
  total: number;
} {
  let proposal = 0;
  let video = 0;
  for (const item of AIOT_RUBRIC) {
    const raw = criteriaScores[item.key];
    if (raw === null || raw === undefined) continue;
    const val = Math.max(0, Math.min(100, Number(raw) || 0));
    if (item.section.startsWith('Proposal')) proposal += val * item.weight;
    else video += val * item.weight;
  }
  const p = Math.round(proposal * 100) / 100;
  const v = Math.round(video * 100) / 100;
  return { proposal: p, video: v, total: Math.round((p + v) * 100) / 100 };
}

export const COMPLIANCE_OPTIONS = {
  creative_robot: ['Sesuai batasan', 'Ada pelanggaran batasan'],
  aiot: ['Sesuai ketentuan', 'Integrasi AI-IoT tidak terpenuhi', 'Similarity > 20%'],
} as const;

export function isComplianceFlagged(status: string | null | undefined): boolean {
  if (!status) return false;
  const s = status.trim().toLowerCase();
  return !s.startsWith('sesuai');
}

export function isLateSubmission(committeeNotes: string | null | undefined): boolean {
  if (!committeeNotes) return false;
  try {
    return Boolean(JSON.parse(committeeNotes)?.late_submission);
  } catch {
    return false;
  }
}

export const JUDGE_UNIVERSAL_CODES: Record<string, string> = {
  'acc-ibnu': 'J01',
  'acc-samson': 'J02',
  'acc-septian': 'J03',
  'acc-hansel': 'J04',
  'acc-marcel': 'J05',
  'acc-bakti': 'J06',
  'acc-rinda': 'J07',
  'acc-erna': 'J08',
  'acc-ilman': 'J09',
  'acc-edo': 'J10',
  'acc-ahmad': 'J11',
  'acc-faisal': 'J12',
  'acc-gabriel': 'J13',
  'acc-imam': 'J14',
};

export const CALIBRATION_SCALE = [
  { range: '85 - 100', label: 'Sangat Baik / Istimewa', desc: 'Melampaui standar kompetisi, inovasi tajam, teknis sangat solid & bukti meyakinkan.' },
  { range: '70 - 84', label: 'Baik', desc: 'Memenuhi seluruh kriteria dengan baik, terdapat sedikit ruang penyempurnaan.' },
  { range: '55 - 69', label: 'Cukup', desc: 'Memenuhi kriteria dasar, namun masih ada kelemahan jelas pada teknis atau dokumen.' },
  { range: '40 - 54', label: 'Kurang', desc: 'Banyak aspek belum terpenuhi atau ketidaksesuaian teknis/format signifikan.' },
  { range: '< 40', label: 'Sangat Kurang', desc: 'Tidak memenuhi syarat minimum substansi atau fungsionalitas.' },
];

export function getCalibrationLabel(score: number): string {
  if (score >= 85) return 'Sangat Baik';
  if (score >= 70) return 'Baik';
  if (score >= 55) return 'Cukup';
  if (score >= 40) return 'Kurang';
  return 'Sangat Kurang';
}

export interface PanelGroupDef {
  group_name: string;
  judge_ids: string[];
}

export const GROUP_PANEL_DEFINITIONS: Record<string, PanelGroupDef[]> = {
  'ci-sd': [
    { group_name: 'SD-G1', judge_ids: ['sd-ibnu', 'sd-ahmad', 'sd-hansel'] },
  ],
  'ci-smp': [
    { group_name: 'SMP-G1', judge_ids: ['smp-septian', 'smp-ahmad', 'smp-ibnu'] },
    { group_name: 'SMP-G1B', judge_ids: ['smp-septian', 'smp-ahmad', 'smp-ibnu'] },
    { group_name: 'SMP-G2', judge_ids: ['smp-septian', 'smp-ahmad', 'smp-hansel'] },
    { group_name: 'SMP-G3', judge_ids: ['smp-septian', 'smp-ibnu', 'smp-hansel'] },
  ],
  'ci-sma': [
    { group_name: 'SMA-G1A', judge_ids: ['sma-marcel', 'sma-imam', 'sma-faisal'] },
    { group_name: 'SMA-G1B', judge_ids: ['sma-marcel', 'sma-gabriel', 'sma-imam'] },
    { group_name: 'SMA-G1', judge_ids: ['sma-marcel', 'sma-gabriel', 'sma-faisal'] },
    { group_name: 'SMA-G1C', judge_ids: ['sma-ahmad', 'sma-gabriel', 'sma-faisal'] },
    { group_name: 'SMA-G2A', judge_ids: ['sma-marcel', 'sma-bakti', 'sma-imam'] },
    { group_name: 'SMA-G2', judge_ids: ['sma-marcel', 'sma-bakti', 'sma-faisal'] },
    { group_name: 'SMA-G3', judge_ids: ['sma-marcel', 'sma-ilman', 'sma-gabriel'] },
    { group_name: 'SMA-G3B', judge_ids: ['sma-marcel', 'sma-ilman', 'sma-imam'] },
    { group_name: 'SMA-G4B', judge_ids: ['sma-bakti', 'sma-marcel', 'sma-edo'] },
    { group_name: 'SMA-G4', judge_ids: ['sma-bakti', 'sma-ilman', 'sma-edo'] },
    { group_name: 'SMA-G4A', judge_ids: ['sma-bakti', 'sma-imam', 'sma-edo'] },
    { group_name: 'SMA-G4C', judge_ids: ['sma-ilman', 'sma-ahmad', 'sma-edo'] },
    { group_name: 'SMA-G4D', judge_ids: ['sma-bakti', 'sma-ahmad', 'sma-imam'] },
  ],
  aiot: [
    { group_name: 'AIOT-G1', judge_ids: ['aiot-rinda', 'aiot-erna', 'aiot-ilman'] },
    { group_name: 'AIOT-G1B', judge_ids: ['aiot-erna', 'aiot-ilman', 'aiot-edo'] },
    { group_name: 'AIOT-G2', judge_ids: ['aiot-rinda', 'aiot-erna', 'aiot-edo'] },
    { group_name: 'AIOT-G2B', judge_ids: ['aiot-erna', 'aiot-ilman', 'aiot-edo'] },
  ],
};

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
) {
  const escape = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
