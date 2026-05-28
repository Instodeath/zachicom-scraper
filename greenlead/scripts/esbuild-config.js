import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export function esbuildOptions({ minify = false } = {}) {
  return {
    entryPoints: { bundle: join(root, 'src', 'main.jsx') },
    bundle: true,
    outdir: join(root, 'public'),
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    jsx: 'automatic',
    jsxImportSource: 'react',
    loader: { '.jsx': 'jsx', '.css': 'css' },
    minify,
    sourcemap: !minify,
    define: {
      'process.env.NODE_ENV': JSON.stringify(minify ? 'production' : 'development'),
    },
    logLevel: 'info',
  };
}
