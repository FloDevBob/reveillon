# Le grand jeu du réveillon — site invités

Copie du site de [La Bobine](https://github.com/FloDevBob/labobine) en « mode jeu », avec sa propre base Supabase :
les invités choisissent leur équipe, envoient photos, mots, stickers de Noël
et réponses aux énigmes ; l'appli Mac du jeu les reçoit et les imprime sur le ruban.

- `web/` : site (Vite + TypeScript), déployé sur GitHub Pages par `.github/workflows/site.yml`
  (variables de dépôt `SUPABASE_URL` et `SUPABASE_ANON_KEY`, clé publique).
- `supabase/` : migrations (celles de La Bobine, plus `20261219000000_jeu.sql`, `20261220000000_equipes.sql` et `20261220120000_photos_equipes.sql`).

Aucune donnée de la soirée (prénoms, photos) n'est dans ce dépôt : tout vient de la base.
