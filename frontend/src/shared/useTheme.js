// Tema aktif (light / dark); komponen ikut menggambar ulang saat tema berganti (mis. grafik)
import { useEffect, useState } from 'react'
import { currentTheme } from './theme.js'

export default function useTheme() {
  const [sTheme, setTheme] = useState(currentTheme)
  useEffect(() => {
    const fn = (e) => setTheme(e.detail)
    window.addEventListener('myf:theme', fn)
    return () => window.removeEventListener('myf:theme', fn)
  }, [])
  return sTheme
}
