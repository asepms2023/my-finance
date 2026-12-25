// =========================
// LABEL STUDIO DI KAKI MENU
// VITE_SERVICE=managed (dirawat AntiasTech Studio) | powered (dikelola sendiri oleh pemilik)
// =========================
export const sSTUDIO = 'AntiasTech Studio'
export const sSERVICE_LABEL = `${import.meta.env.VITE_SERVICE === 'powered' ? 'Powered by' : 'Managed by'} ${sSTUDIO}`
