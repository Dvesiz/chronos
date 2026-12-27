import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function renameSiteHtmlPlugin(): Plugin {
  return {
    name: 'rename-site-html',
    closeBundle() {
      const outDir = path.resolve(__dirname, '../site');
      const srcHtml = path.join(outDir, 'site.html');
      const dstHtml = path.join(outDir, 'index.html');
      if (fs.existsSync(srcHtml)) {
        fs.renameSync(srcHtml, dstHtml);
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), renameSiteHtmlPlugin()],
  base: './',
  publicDir: 'public-site',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: '../site',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'site.html'),
    },
  },
});
