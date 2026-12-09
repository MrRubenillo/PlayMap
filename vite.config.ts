import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    emptyOutDir: true,
    cssCodeSplit: false,
    copyPublicDir: true,
    lib: {
      entry: 'src/app.ts',
      name: 'PlayMapQuizInjector',
      formats: ['iife'],
      fileName: () => 'app.js'
    }
  }
});
