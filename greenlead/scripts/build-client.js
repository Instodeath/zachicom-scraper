import * as esbuild from 'esbuild';
import { esbuildOptions } from './esbuild-config.js';

await esbuild.build(esbuildOptions({ minify: true }));
console.log('Built public/bundle.js');
