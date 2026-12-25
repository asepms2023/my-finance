import { t } from '../i18n/index.js'
// =========================
// PASSWORD POLICY (sama dengan backend core/security.py)
// =========================
const sBANNED = `%*/\\<>;'"`
const reALLOWED = /^[A-Za-z0-9@_\-!.$#&]+$/

export function passwordChecks(sPassword) {
  const bNoBanned = ![...sPassword].some((sChar) => sBANNED.includes(sChar))
  return [
    { sLabel: t('n8To64Characters'), bOk: sPassword.length >= 8 && sPassword.length <= 64 },
    { sLabel: t('containsLettersAndNumbers'), bOk: /[A-Za-z]/.test(sPassword) && /[0-9]/.test(sPassword) },
    { sLabel: `No % * / \\ < > ; ' "`, bOk: bNoBanned },
    {
      sLabel: t('onlyLettersNumbersAnd'),
      bOk: sPassword.length === 0 || (bNoBanned && reALLOWED.test(sPassword)),
    },
  ]
}

export function isPasswordValid(sPassword) {
  return passwordChecks(sPassword).every((vCheck) => vCheck.bOk)
}
