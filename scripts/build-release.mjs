// Keep deployable files under immutable release paths, with source files for tests.
import {copyFileSync} from 'node:fs';
copyFileSync('dist/app.js','dist/app.v181.js');
copyFileSync('dist/culinary.css','dist/culinary.v181.css');
copyFileSync('dist/label-scanner.js','dist/label-scanner.v181.js');
