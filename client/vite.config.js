import { defineConfig } from 'vite';

// The client imports game rules from ../shared, so Vite must be allowed to read it.
export default defineConfig({
  base: './', // relative asset paths, so the build works from any folder or host
  server: { fs: { allow: ['..'] }, port: 5173 },
  // Two pages: the game, and the side-scroller prototype (side.html).
  build: { outDir: 'dist', target: 'es2022', rollupOptions: { input: { main: 'index.html', side: 'side.html' } } },
});
