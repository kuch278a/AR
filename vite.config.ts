/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { lanSharePlugin } from './server/lanSharePlugin.ts';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    lanSharePlugin(),
    ...(mode === 'https' ? [basicSsl()] : []),
  ],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@huggingface/transformers'],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
}));
