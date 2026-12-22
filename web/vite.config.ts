import { defineConfig } from 'vite'

// Sur GitHub Pages, le site est servi sous /<dépôt>/ : la base vient de VITE_BASE (workflow), « / » en local.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  server: { port: 5173 },
  // Deux entrées : le jeu (à table) et la version famille (de loin), sous /famille/.
  build: { target: 'es2022', rollupOptions: { input: { jeu: 'index.html', famille: 'famille/index.html' } } },
})
