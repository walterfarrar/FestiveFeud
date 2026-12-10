import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: {
    board: 'js/board.js',
    host: 'js/host.js',
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2020'],
  outdir: 'dist',
  minify: true,
  legalComments: 'none',
  sourcemap: false,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

console.log('Built dist/board.js and dist/host.js');
