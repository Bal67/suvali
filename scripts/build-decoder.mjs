import { build } from 'esbuild';
await build({entryPoints:['scripts/zxing-entry.js'],bundle:true,minify:true,format:'esm',platform:'browser',target:'es2020',outfile:'dist/vendor/zxing.mjs',legalComments:'linked'});
