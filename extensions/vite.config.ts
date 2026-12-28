import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import path from 'node:path';

const targetBrowser = process.env.BROWSER === 'firefox' ? 'firefox' : 'chrome';
const extRole = process.env.EXT_ROLE === 'newtab' ? 'newtab' : 'main';
const outDir = extRole === 'newtab' ? `dist/${targetBrowser}-newtab` : `dist/${targetBrowser}`;

const input: Record<string, string> =
  extRole === 'newtab'
    ? {
        newtab: path.resolve(__dirname, 'newtab.html'),
        'newtab-bg': path.resolve(__dirname, 'src/newtab/background.ts'),
      }
    : {
        popup: path.resolve(__dirname, 'popup.html'),
        background: path.resolve(__dirname, 'src/background/index.ts'),
      };

export default defineConfig({
  plugins: [vue()],
  base: './',
  define: {
    __GOGEMS_TARGET__: JSON.stringify(targetBrowser),
    __GOGEMS_ROLE__: JSON.stringify(extRole),
  },
  build: {
    outDir,
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input,
      output: {
        entryFileNames: (chunkInfo) =>
          chunkInfo.name === 'background' || chunkInfo.name === 'newtab-bg'
            ? `${chunkInfo.name}.js`
            : 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
});
