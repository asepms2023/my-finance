// =========================
// KONFIGURASI VITE (FRONTEND MY FINANCE)
// =========================
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),

    // =========================
    // PWA: bisa dipasang di Home Screen iPhone & Android
    // =========================
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'MY FINANCE',
        short_name: 'MY FINANCE',
        description: 'Couple & Personal Wealth Tracker',
        theme_color: '#1E3A5F',
        background_color: '#F1F5F9',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Data keuangan TIDAK di-cache: request /api selalu langsung ke server
        navigateFallbackDenylist: [/^\/api/],
        // Versi baru langsung aktif & cache versi lama dibersihkan (mencegah campuran file lama/baru)
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],

  // =========================
  // DEV SERVER: /api diteruskan ke backend lokal (uvicorn di port 8000)
  // =========================
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
