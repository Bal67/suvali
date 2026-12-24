// Keep deployable files under immutable release paths, with source files for tests.
import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';
copyFileSync('dist/app.js','dist/app.v181.js');
copyFileSync('dist/culinary.css','dist/culinary.v181.css');
copyFileSync('dist/label-scanner.js','dist/label-scanner.v181.js');
const versioned=['engine','ingredient-register','dining','nova-evidence','table-mode','app'];
for(const name of versioned){
 let source=readFileSync('dist/'+name+'.js','utf8');
 for(const dep of versioned){
  source=source.replaceAll('./'+dep+'.js?v=179','./'+dep+'.v182.js').replaceAll('./'+dep+'.js','./'+dep+'.v182.js');
 }
 writeFileSync('dist/'+name+'.v182.js',source);
}
