/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Tests : jsdom pour localStorage (couche hors-ligne) ; pool "threads" car le
  // lancement de processus séparés échoue par manque de ressources sur cette machine
  // testTimeout relevé à 15 s : les tests d'interface simulent la frappe
  // caractère par caractère. Sur une machine chargée, 5 s (le défaut) suffisent
  // à faire échouer un test qui marche — un faux signal au pire moment.
  test: { environment: 'jsdom', pool: 'threads', setupFiles: ['./src/test-setup.js'], testTimeout: 15000 },

  /* MAPLIBRE NE DOIT PAS PASSER PAR LE PRÉ-ASSEMBLAGE DE VITE.
     Il décode les tuiles dans un ouvrier séparé (web worker), et le
     pré-assemblage réécrit les adresses de modules — l'ouvrier ne se
     retrouve plus. Symptôme à l'écran : « Worker failed to load », une
     carte blanche, les marqueurs posés dessus, et aucune autre erreur.
     On cherche longtemps du côté des tuiles alors que les tuiles
     arrivaient très bien. */
  optimizeDeps: { exclude: ['maplibre-gl'] },

  build: {
    rollupOptions: {
      output: {
        /* TOUT CE QUI SERT LA CARTE DANS UN SEUL MORCEAU NOMMÉ.
           Pas par goût du rangement : ce nom est ce qui permet, plus
           bas, de le TENIR HORS du précache hors-ligne. Sans nom
           stable, il faudrait deviner une empreinte qui change à
           chaque build. */
        manualChunks: (id) =>
          /node_modules[\\/](maplibre-gl|pmtiles|@protomaps)/.test(id) ? 'carte' : undefined,
      },
    },
  },
  plugins: [
    react(),
    /* MAPLIBRE LIVRE SON OUVRIER À PART, ET PERSONNE NE LE RECOPIAIT.
       28 décembre 2026.

       MapLibre 6 range son décodeur de tuiles dans
       `maplibre-gl-worker.mjs` (507 Ko, autonome) et va le chercher à
       côté de son propre morceau, dans /assets/. Rollup ne le voit
       pas : aucun import ne le nomme, l'adresse est construite à
       l'exécution. Le fichier n'arrivait donc jamais dans `dist`.

       Pire que le vide : le Worker Cloudflare sert la page d'accueil
       pour toute adresse inconnue. La requête recevait 200 + text/html,
       le navigateur tentait d'exécuter une page web comme un module, et
       rendait les armes sur « Worker failed to load ». La carte n'a
       jamais fonctionné en production — le 503 des tuiles, réparé la
       veille, masquait cette panne-là.

       `closeBundle` plutôt que `generateBundle` : on recopie APRÈS que
       le service worker a dressé sa liste de précache, pour que ces
       507 Ko n'entrent pas dans le téléchargement d'installation des
       21 commerçants. Même raison que le morceau `carte` lui-même. */
    {
      name: 'gollam-ouvrier-maplibre',
      apply: 'build',
      closeBundle() {
        // `process.cwd()` ferait dépendre le build du dossier d'où on le
        // lance ; et le linter ne déclare pas `process` pour ce fichier.
        // On part du fichier de configuration lui-même : toujours juste.
        const racine = path.dirname(fileURLToPath(import.meta.url));
        const src = path.join(racine, 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs');
        if (!fs.existsSync(src)) {
          this.warn("maplibre-gl-worker.mjs introuvable : la carte dira « Worker failed to load ».");
          return;
        }
        const dossier = path.join(racine, 'dist', 'assets');
        fs.mkdirSync(dossier, { recursive: true });
        fs.copyFileSync(src, path.join(dossier, 'maplibre-gl-worker.mjs'));
      },
    },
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
        // theme_color : la couleur de la barre systeme AU LANCEMENT, avant
        // que le code demarre. Elle valait #0C1016, un noir qui ne
        // correspondait ni au fond de l'app ni a son en-tete : on voyait
        // donc une bande sombre virer au vert une fois l'app chargee. On
        // annonce directement le vert de l'en-tete, qui est ce qui touche
        // cette zone. Voir COULEUR_BARRE_SYSTEME dans src/theme.js : les
        // deux doivent rester d'accord.
        theme_color: '#0B3A31',
        // background_color reste sombre : c'est le fond de l'ecran de
        // demarrage, et le logo de Gollam y est pose en version claire.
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
        /* LA CARTE RESTE HORS DU PRÉCACHE, ET C'EST IMPORTANT.
           Le précache est téléchargé par TOUT LE MONDE à
           l'installation de l'application. MapLibre pèse lourd et ne
           sert qu'à un seul écran, réservé à l'administrateur : le
           faire avaler aux 21 commerçants serait leur faire payer en
           données une carte qu'ils ne verront jamais.

           Elle se charge donc au moment où on l'ouvre — et comme elle
           a de toute façon besoin du réseau pour ses tuiles, la
           garder hors ligne n'aurait servi à rien. */
        // Le morceau `carte` (MapLibre + Protomaps, ~1,1 Mo) et SA FEUILLE
        // DE STYLE restent hors du téléchargement hors-ligne : l'écran qui
        // s'en sert est réservé à l'administrateur, et les 21 commerçants
        // n'ont pas à le télécharger à l'installation pour s'en servir à
        // la caisse.
        //
        // `carte-*.css` n'était PAS dans cette liste au premier essai :
        // Vite nomme la feuille d'après le morceau, pas d'après le paquet
        // d'origine. Vérifié dans `dist/sw.js` le 27 décembre 2026 —
        // 63 Ko passaient encore.
        globIgnores: ['**/carte-*.js', '**/carte-*.css',
                      '**/maplibre-gl-*.css', '**/CarteTuiles-*.js',
                      // L'ouvrier de MapLibre : 507 Ko qui ne servent qu'à
                      // l'écran de carte. Hors précache, comme le reste.
                      '**/maplibre-gl-worker*.mjs'],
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
