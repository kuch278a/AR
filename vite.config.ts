/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(async ({ mode }) => {
  const plugins: any[] = [react()];
  if (mode !== 'production') {
    try {
      const mod = await import(new URL('./src/vite/lanSharePlugin.ts', import.meta.url).href);
      plugins.push(mod.lanSharePlugin());
    } catch {
      // lanSharePlugin unavailable in this environment (production/test)
    }
  }
  if (mode === 'https') {
    plugins.push(basicSsl());
  }

  return {
    base: './',
    plugins,
    worker: {
      format: 'es' as const,
    },
    optimizeDeps: {
      exclude: ['@huggingface/transformers'],
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
    },
  };
});
