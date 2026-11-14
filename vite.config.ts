import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// A relative base, so the same build works at a domain root and under
// /casefile/ on GitHub Pages without being told which one it is.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
