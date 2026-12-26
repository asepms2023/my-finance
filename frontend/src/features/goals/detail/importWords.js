// =========================
// TEBAKAN KOLOM IMPORT (cermin dari backend/services/goal/goal_import_words.py)
// Nama kolom di file pengguna -> field myfinaa. Urutan penting: pola yang lebih spesifik dulu.
// =========================
const aRULES = [
  ['ignore', /^(no\.?|nomor|#|selisih.*|sisa.*|total harga.*|jumlah item|progres.*|status bayar|dibayar|sudah dibayar|realisasi.*total)$/],
  ['item', /sub.?item/],
  ['deal', /(harga.*(beli|aktual|deal|final)|aktual|realisasi|actual|deal price|harga deal)/],
  ['estimate', /(estimasi|estimate|perkiraan|rincian harga|harga (toko|online|marketplace)|harga satuan|^harga$)/],
  ['budget', /(anggaran|budget|rencana|plafon|alokasi)/],
  ['split', /(ditanggung|tanggungan|bagian|share|split|%)/],
  ['status', /(status|sudah dibeli|dibeli|done|selesai|lunas)/],
  ['link', /(link|url|tautan|marketplace|toko)/],
  ['note', /(catatan|keterangan|note|ket\.?|deskripsi|rincian paket)/],
  ['jenis', /^(jenis|tipe|type|kategori barang)$/],
  ['item', /(item|barang|nama barang|rincian|produk|detail)/],
  ['group', /(kelompok|grup|group|kategori|category)/],
  ['pos', /(^pos\b|pos pengeluaran|pos biaya|komponen|bagian acara)/],
]

export function guessField(sHeader) {
  const s = String(sHeader ?? '').toLowerCase().split(/\s+/).filter(Boolean).join(' ')
  if (!s) return ''
  for (const [sField, re] of aRULES) if (re.test(s)) return sField
  return ''
}

// field yang boleh dipilih, urutan tampil di dropdown
export const aFIELDS = ['pos', 'group', 'jenis', 'item', 'budget', 'estimate', 'deal', 'status', 'split', 'link', 'note', 'ignore']
// field yang hanya boleh dipakai satu kolom (link & catatan boleh beberapa)
export const aSINGLE = ['pos', 'group', 'jenis', 'item', 'budget', 'estimate', 'deal', 'status', 'split']
