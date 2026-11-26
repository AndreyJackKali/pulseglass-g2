import { defineConfig } from 'vite';

export default defineConfig({
  base: '/pulseglass-g2/',
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
