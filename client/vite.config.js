import { defineConfig } from 'vite';

// The client imports game rules from ../shared, so Vite must be allowed to read it.
export default defineConfig({
  server: { fs: { allow: ['..'] }, port: 5173 },
  build: { outDir: 'dist', target: 'es2022' },
});
