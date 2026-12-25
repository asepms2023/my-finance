import { lazy, t } from '../i18n/index.js'
// =========================
// EDISI TERPASANG (personal | couple | family)
// Diisi saat instalasi (VITE_EDITION). Setiap instalasi hanya mengenal edisinya sendiri:
// tidak ada teks yang menyebut edisi lain.
// =========================
const sRAW = (import.meta.env.VITE_EDITION || 'couple').toLowerCase()
export const sEDITION = ['personal', 'couple', 'family'].includes(sRAW) ? sRAW : 'couple'

// Tiga manfaat di halaman Login, sesuai edisi
const vPOINTS = lazy(() => ({
  personal: [
    ['target', t('knowWhatIsSafeToSpend')],
    ['card', t('installmentsAndBillsPaidOnTime')],
    ['wallet', t('yourAccountsGoalsAndBillsIn')],
  ],
  couple: [
    ['target', t('knowWhatIsSafeToSpend')],
    ['card', t('installmentsAndBillsPaidOnTime')],
    ['transfer', t('twoPeopleOnePictureOfYour')],
  ],
  family: [
    ['target', t('knowWhatIsSafeToSpend')],
    ['card', t('installmentsAndBillsPaidOnTime')],
    ['flag', t('parentsAndKidsEachWithTheir')],
  ],
}))
export const aLOGIN_POINTS = lazy(() => vPOINTS[sEDITION])
