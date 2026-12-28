// Kode status/jenis dari server (ACTIVE, CLOSED, PARTNER, ...) -> teks yang dimengerti pengguna, ikut bahasa
import { t } from '../i18n/index.js'

const vKEY = {
  ACTIVE: 'codeActive', OPEN: 'codeOpen', CURRENT: 'stCurrent', CLOSED: 'closed', DONE: 'done', CANCELLED: 'cancelled',
  PAUSED: 'codePaused', LOCKED: 'codeLocked', PAID: 'paidOff2', VOID: 'void2', ARCHIVED: 'archived',
  SELF: 'codeSelf', PARTNER: 'codePartner', SETTLE: 'splitBillPayback',
}

export function codeLabel(sCode) {
  const sKey = vKEY[sCode]
  return sKey ? t(sKey) : sCode
}
