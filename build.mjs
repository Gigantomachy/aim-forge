// Bundles src/ into one self-contained HTML file: AimForge.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  target: ['chrome110', 'edge110', 'firefox115'],
  legalComments: 'eof',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
const html = readFileSync('src/index.html', 'utf8')
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js);
writeFileSync('AimForge.html', html);
console.log(`Built AimForge.html (${Math.round(html.length / 1024)} KB)`);
