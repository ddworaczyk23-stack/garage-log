import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import { SPLASH_BODY, SPLASH_HEAD } from './src/motion/scene'

// The build number (commits on main), set by deploy.yml. `npm run builds` looks one up.
const buildNumber = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.COAST_BUILD

// NOTE: `base` is relative so the built app works both at a domain root
// (custom domain) and under a GitHub Pages project subpath (e.g. /garage-log/)
// without any extra config. Hash-based routing keeps deep links working there too.
// `--mode capacitor` (npm run build:app) is the App Store / Play build: no
// service worker (the app bundle is already offline, and iOS WKWebView won't
// run one on the capacitor:// scheme), no Dexie Cloud and no calendar feed,
// even if .env.local sets them — the store build keeps all data on the phone.
export default defineConfig(({ mode }) => ({
  base: './',
  define: {
    __COAST_BUILD__: JSON.stringify(buildNumber || 'dev'),
    ...(mode === 'capacitor' && {
      'import.meta.env.VITE_DEXIE_CLOUD_URL': 'undefined',
      'import.meta.env.VITE_CALENDAR_FEED_URL': 'undefined',
      'import.meta.env.VITE_PUSH_URL': 'undefined',
      'import.meta.env.VITE_VAPID_PUBLIC_KEY': 'undefined',
    }),
  },
  // The phones Coast supports. Vite's own default moves to newer phones with each
  // big update, which would quietly drop older ones, so it is written out here.
  build: { target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'] },
  plugins: [
    preact(),
    {
      // The loading screen has to be in the page itself to show before any code.
      name: 'coast-splash',
      transformIndexHtml: (html) =>
        html.replace('<!--coast-splash-head-->', SPLASH_HEAD).replace('<!--coast-splash-body-->', SPLASH_BODY),
    },
    mode !== 'capacitor' && VitePWA({
      // Milestone 1: auto-update the shell in the background. A "tap to refresh"
      // prompt can replace this later if mid-session swaps become annoying.
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.ico', 'icons/favicon.svg'],
      manifest: {
        // Display identity is "Coast" (Stage 4 cutover); start_url/scope and the
        // repo/deploy path deliberately stay as-is — see design/COAST-PLAN.md.
        name: 'Coast',
        short_name: 'Coast',
        description: 'Plain answers about your cars: what needs attention, what can wait, and what it should cost.',
        theme_color: '#0f2a44',
        background_color: '#0f2a44',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Push + notification-tap handlers (public/push-sw.js) run inside the
        // generated service worker.
        importScripts: ['push-sw.js'],
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,mp3}'],
        // Only link previews in Messages and Mail use this; phones never need it.
        // The picture reader (screenReader.ts) is about 5 MB, so it waits until used.
        globIgnores: ['link-preview.png', '404.html', '**/tesseract-core-*.js', '**/worker.min-*.js'],
        // Only Coast's own address opens the app. A mistyped one goes to GitHub,
        // which answers with public/404.html.
        navigateFallbackAllowlist: [/^\/(garage-log\/)?(index\.html)?(\?|$)/],
        // Per-make model/trim files (scripts/build-vehicle-catalog.mjs): cached
        // on first use so a make's pickers work offline after that, refreshed
        // in the background on the next deploy's data.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/(tesseract-core-|worker\.min-|eng\.traineddata-)/,
            handler: 'CacheFirst',
            options: { cacheName: 'picture-reader', expiration: { maxEntries: 8 } },
          },
          {
            urlPattern: /\/catalog\/[^/]+\.json$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'vehicle-catalog', expiration: { maxEntries: 30 } },
          },
        ],
      },
      // Let the service worker run during `npm run dev` so offline/install
      // behaviour can be tested without a production build.
      devOptions: { enabled: true },
    }),
  ],
}))
