// Keep deployable files under immutable release paths, with source files for tests.
import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';
copyFileSync('dist/culinary.css','dist/culinary.v190.css');
const versioned=['engine','ingredient-register','dining','nova-evidence','table-mode','packaged-assessment','product-lookup','history-actions','label-scanner','cloud-store','product-memory','saved-menus','account-ui','allergy-card','app'];
for(const name of versioned){
 let source=readFileSync('dist/'+name+'.js','utf8');
 for(const dep of versioned){
  source=source.replaceAll('./'+dep+'.js?v=179','./'+dep+'.v190.js').replaceAll('./'+dep+'.js','./'+dep+'.v190.js');
 }
 writeFileSync('dist/'+name+'.v190.js',source);
}
