// =========================
// TEBAKAN KOLOM IMPORT PERSIAPAN (cermin dari backend/services/goal/goal_agenda_words.py)
// Urutan penting: pola yang lebih spesifik dulu.
// =========================
const aRULES = [
  ['ignore', /^(no\.?|nomor|#)$|^h[-+ ]|hari ke acara|^(bulan|fase|bulan \/ fase|bulan\/fase)$|^diundur$/],
  ['done', /(tanggal|tgl)\s*selesai|selesai\s*(tanggal|tgl|pada)|done date|completed/],
  ['start', /(tanggal|tgl)\s*mulai|^mulai|start/],
  ['pic', /\bpic\b|penanggung|\boleh\b|\bsiapa\b|\bwho\b|\bowner\b/],
  ['status', /status|selesai|sudah|done/],
  ['item', /item|pos|anggaran/],
  ['note', /catatan|keterangan|note|ket\.?$/],
  ['target', /target|tanggal|tgl|deadline|due|jatuh tempo|date/],
  ['title', /agenda|kegiatan|tugas|task|aktivitas|persiapan|judul|nama/],
]

export function guessAgendaField(sHeader) {
  const s = String(sHeader ?? '').toLowerCase().split(/\s+/).filter(Boolean).join(' ')
  if (!s) return ''
  for (const [sField, re] of aRULES) if (re.test(s)) return sField
  return ''
}

export const aAGENDA_FIELDS = ['title', 'target', 'start', 'pic', 'status', 'done', 'item', 'note', 'ignore']
export const aAGENDA_SINGLE = ['title', 'target', 'start', 'pic', 'status', 'done', 'item']
