import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Adds a Content-Security-Policy to the built page: only the scripts from this
 * build may run, and the page may only talk to the account server. If hostile
 * code ever got into a note or a sermon, the browser would refuse it.
 * Each inline script is allowed by its hash, so this must run last. (Protection
 * against framing cannot be set in a <meta>; index.html has a script for that.)
 */
function contentSecurityPolicy() {
  return {
    name: 'content-security-policy',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const account = readFileSync('src/lib/sync.js', 'utf8').match(/SUPABASE_URL = '(https:[^']+)'/)[1];
      const page = bundle['index.html'];
      // Browsers read line ends as \n before hashing.
      const html = String(page.source).replace(/\r\n?/g, '\n');
      const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
      if (!scripts.length || scripts.some(([, attributes]) => /\bsrc=/.test(attributes))) throw new Error('CSP: expected only inline scripts');
      const hashes = scripts.map(([, , code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`);
      const policy = [
        "default-src 'none'",
        `script-src ${hashes.join(' ')}`,
        `connect-src ${account}`,
        "img-src 'self' data: blob: https://*.googleusercontent.com", // the Google account picture
        "style-src 'unsafe-inline'",
        'font-src data:',
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ');
      const charset = '<meta charset="UTF-8" />';
      if (!html.includes(charset)) throw new Error('CSP: <meta charset> not found');
      page.source = html.replace(charset, () => `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
    },
  };
}

// base: './' => căi relative, ca să meargă deschis ca fișier local (file://).
// viteSingleFile => inline-uiește tot (JS + CSS + JSON) într-un singur index.html.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), viteSingleFile(), contentSecurityPolicy()],
  build: {
    // Inline TOATE asset-urile (inclusiv logo-ul) ca base64 => un singur fișier, offline.
    assetsInlineLimit: 100_000_000,
  },
});
