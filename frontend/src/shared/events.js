// Event antar halaman: data berubah dari luar halaman (mis. tombol ⊕) -> halaman yang terbuka memuat ulang
export const sDATA_CHANGED = 'myf:data-changed'
export const notifyDataChanged = () => window.dispatchEvent(new Event(sDATA_CHANGED))
