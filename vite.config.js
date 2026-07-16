import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: process.env.PORT ? Number(process.env.PORT) : 5188 },
  build: { target: 'es2022' },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
});
