import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/Xmas/',
  plugins: [react(), {
    name: 'xmas-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const assets = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
        ...Object.keys(bundle).filter(file => file.startsWith('assets/')).map(file => './' + file)];
      const hash = createHash('sha256');
      const worker = readFileSync('scripts/sw.js', 'utf8');
      hash.update(worker);
      for (const [file, output] of Object.entries(bundle)) hash.update(file).update(output.type === 'chunk' ? output.code : output.source);
      for (const file of assets.slice(2, 6)) hash.update(readFileSync('public/' + file));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker.replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 16))).replace("'__ASSETS__'", JSON.stringify(assets)) });
    },
  }],
});
