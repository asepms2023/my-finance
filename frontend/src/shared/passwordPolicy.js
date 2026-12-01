// =========================
// PASSWORD POLICY (sama dengan backend core/security.py)
// =========================
const sBANNED = `%*/\\<>;'"`
const reALLOWED = /^[A-Za-z0-9@_\-!.$#&]+$/

export function passwordChecks(sPassword) {
  const bNoBanned = ![...sPassword].some((sChar) => sBANNED.includes(sChar))
  return [
    { sLabel: '8 to 64 characters', bOk: sPassword.length >= 8 && sPassword.length <= 64 },
    { sLabel: 'Contains letters and numbers', bOk: /[A-Za-z]/.test(sPassword) && /[0-9]/.test(sPassword) },
    { sLabel: `No % * / \\ < > ; ' "`, bOk: bNoBanned },
    {
      sLabel: 'Only letters, numbers and @ _ - ! . $ # &',
      bOk: sPassword.length === 0 || (bNoBanned && reALLOWED.test(sPassword)),
    },
  ]
}

export function isPasswordValid(sPassword) {
  return passwordChecks(sPassword).every((vCheck) => vCheck.bOk)
}
