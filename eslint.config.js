import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      /* ignoreRestSiblings EST UN GARDE-FOU, PAS UN CONFORT.

         Le code retire des champs d'un objet en les nommant devant un reste :
             const { id, _local, created_at, ...donnees } = item;
             await supabase.from(table).insert(donnees);
         Les trois noms de gauche n'existent QUE pour ne pas partir dans
         `donnees`. La règle les signalait comme « assignées mais jamais
         utilisées », ce qui est vrai à la lettre et faux sur le fond : les
         supprimer enverrait `_local` à Supabase, l'insertion échouerait, et
         LA FILE D'ATTENTE HORS-LIGNE NE SE VIDERAIT PLUS JAMAIS — sur des
         réseaux faibles, c'est-à-dire le cas normal ici.

         Le même motif protège l'import Excel (ImportStock) et
         l'enregistrement d'un produit sur une base pas encore migrée (Stock).
         Trois endroits, trois pannes silencieuses, pour un « ménage » qui
         avait l'air sans risque. L'option fait taire la règle là où elle se
         trompe, pour que personne — ni un outil, ni moi — ne soit tenté de
         les effacer un jour.

         caughtErrors: 'none' : un `catch (e)` dont on ignore l'erreur reste
         une écriture volontaire et lisible. */
      'no-unused-vars': ['error', {
        ignoreRestSiblings: true,
        caughtErrors: 'none',
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
      }],
    },
  },
  {
    // Les tests tournent sous Vitest, donc avec Node : `require` et `global`
    // y existent vraiment. Ils étaient signalés comme indéfinis simplement
    // parce que la config ne décrivait que le navigateur.
    files: ['src/__tests__/**/*.{js,jsx}'],
    languageOptions: { globals: { ...globals.node, ...globals.vitest } },
  },
])
