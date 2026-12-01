import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The source page is src/index.html. `npm run build` emits one standalone
// dist/index.html: every module, shader and style is inlined, so the file runs
// from disk with no network requests. The index.html at the repository root is a
// copy of that build, served as is by GitHub Pages.
export default defineConfig({
  root: 'src',
  base: './',
  plugins: [viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'esnext',
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 4000,
    modulePreload: { polyfill: false },
    cssCodeSplit: false,
  },
  server: { port: 5173, strictPort: true },
});
