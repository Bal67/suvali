// Keep deployable files under immutable release paths, with source files for tests.
import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';
copyFileSync('dist/culinary.css','dist/culinary.v188.css');
const versioned=['engine','ingredient-register','dining','nova-evidence','table-mode','packaged-assessment','product-lookup','history-actions','label-scanner','cloud-store','product-memory','app'];
for(const name of versioned){
 let source=readFileSync('dist/'+name+'.js','utf8');
 for(const dep of versioned){
  source=source.replaceAll('./'+dep+'.js?v=179','./'+dep+'.v188.js').replaceAll('./'+dep+'.js','./'+dep+'.v188.js');
 }
 writeFileSync('dist/'+name+'.v188.js',source);
}
