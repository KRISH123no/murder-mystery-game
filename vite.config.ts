import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// The game never needs the network once it has loaded, so the built page tells
// the browser to refuse any request it makes: no fetch, no beacon, no form post.
// A future bug, or a compromised dependency, could not send anything anywhere.
// Only the build gets it; the dev server injects inline scripts this would block.
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "font-src 'self'; manifest-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'";

function lockNetwork(): Plugin {
  return {
    name: 'lock-network',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      ),
  };
}

// A relative base, so the same build works at a domain root and under
// /casefile/ on GitHub Pages without being told which one it is.
export default defineConfig({
  base: './',
  plugins: [react(), lockNetwork()],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
});
