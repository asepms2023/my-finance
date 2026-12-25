// =========================
// EDISI TERPASANG (personal | couple | family)
// Diisi saat instalasi (VITE_EDITION). Setiap instalasi hanya mengenal edisinya sendiri:
// tidak ada teks yang menyebut edisi lain.
// =========================
const sRAW = (import.meta.env.VITE_EDITION || 'couple').toLowerCase()
export const sEDITION = ['personal', 'couple', 'family'].includes(sRAW) ? sRAW : 'couple'

// Tiga manfaat di halaman Login, sesuai edisi
const vPOINTS = {
  personal: [
    ['target', 'Know what is safe to spend today'],
    ['card', 'Installments and bills, paid on time'],
    ['wallet', 'Your accounts, goals and bills in one place'],
  ],
  couple: [
    ['target', 'Know what is safe to spend today'],
    ['card', 'Installments and bills, paid on time'],
    ['transfer', 'Two people, one picture of your money'],
  ],
  family: [
    ['target', 'Know what is safe to spend today'],
    ['card', 'Installments and bills, paid on time'],
    ['flag', 'Parents and kids, each with their own space'],
  ],
}
export const aLOGIN_POINTS = vPOINTS[sEDITION]
