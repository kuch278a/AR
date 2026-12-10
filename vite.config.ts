/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(async ({ mode }) => {
  const plugins: any[] = [react()];
  if (mode !== 'production') {
    const pluginPath = './server/lanSharePlugin' + '';
    const { lanSharePlugin } = await import(pluginPath);
    plugins.push(lanSharePlugin());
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
