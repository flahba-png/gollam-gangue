/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Tests : jsdom pour localStorage (couche hors-ligne) ; pool "threads" car le
  // lancement de processus séparés échoue par manque de ressources sur cette machine
  // testTimeout relevé à 15 s : les tests d'interface simulent la frappe
  // caractère par caractère. Sur une machine chargée, 5 s (le défaut) suffisent
  // à faire échouer un test qui marche — un faux signal au pire moment.
  test: { environment: 'jsdom', pool: 'threads', setupFiles: ['./src/test-setup.js'], testTimeout: 15000 },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      /* Pas d'includeAssets : ces cinq icônes vivent dans public/, donc
         elles sont déjà copiées dans dist/ et déjà ramassées par les
         globPatterns ci-dessous. Les redéclarer ici les faisait figurer
         DEUX FOIS dans le manifeste de précache.

         Ça ne coûtait rien en téléchargement — Workbox regroupe deux
         entrées de même adresse et même empreinte (PrecacheController :
         il ne lève une erreur que si les empreintes DIFFÈRENT). Mais
         c'est précisément là qu'était le risque : le jour où les deux
         sources auraient calculé une empreinte différente pour la même
         icône, le service worker aurait levé
         add-to-cache-list-conflicting-entries À L'INSTALLATION, et le
         mode hors-ligne serait mort d'un coup — chez tous les
         commerçants à la fois. Une seule source, plus de piège. */
      manifest: {
        name: 'Gollam Platform',
        short_name: 'Gollam',
        description: 'Gestion commerciale multi-boutiques',
        theme_color: '#0C1016',
        background_color: '#0C1016',
        display: 'standalone',
        // 'any' et non 'portrait' : un portrait verrouille empechait l'ecran
        // de tourner une fois l'app installee, donc le mode paysage ne
        // servait a rien. En paysage, le CSS elargit la mise en page.
        orientation: 'any',
        lang: 'fr',
        start_url: '/',
        categories: ['business', 'productivity', 'finance'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Met en cache la coquille de l'app pour un démarrage hors-ligne
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        // Mises à jour propres : la nouvelle version prend la main immédiatement
        // et l'ancien cache (fichiers obsolètes) est supprimé → plus d'écran noir.
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // Les appels Supabase : réseau d'abord, cache en secours
            urlPattern: ({ url }) => url.host.includes('supabase.co'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-cache',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
})
