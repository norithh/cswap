import * as esbuild from 'esbuild';
import fs from 'node:fs';

const watch = process.argv.includes('--watch');
const prod = process.argv.includes('--prod');
fs.rmSync('dist', { recursive: true, force: true });
fs.cpSync('public', 'dist', { recursive: true });
const mf = JSON.parse(fs.readFileSync('dist/manifest.json', 'utf8'));
if (!prod) mf.version = `${mf.version}.${Math.floor(Date.now() / 6e4) % 65535}`;
fs.writeFileSync('dist/manifest.json', JSON.stringify(mf, null, 2));

const common = { bundle: true, target: 'chrome120', logLevel: 'info', minify: prod };
const builds = [
  { ...common, entryPoints: { background: 'src/background/index.ts' }, format: 'esm', outdir: 'dist' },
  { ...common, entryPoints: { popup: 'src/popup/main.ts' }, format: 'iife', outdir: 'dist' },
  { ...common, entryPoints: { content: 'src/content/main.ts' }, format: 'iife', outdir: 'dist' },
];
for (const b of builds) {
  if (watch) await (await esbuild.context(b)).watch();
  else await esbuild.build(b);
}
