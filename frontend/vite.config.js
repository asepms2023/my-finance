// =========================
// KONFIGURASI VITE (FRONTEND myfinaa)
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
        name: 'myfinaa',
        short_name: 'myfinaa',
        description: 'Every Rupiah, In Sync.',
        theme_color: '#0f172a',
        background_color: '#f4f6f9',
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
    // uji sidik jari dari HP lewat tunnel HTTPS (cloudflared): izinkan alamat *.trycloudflare.com (hanya dev)
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
