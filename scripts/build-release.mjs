// Keep deployable files under immutable release paths, with source files for tests.
import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';
copyFileSync('dist/culinary.css','dist/culinary.v230.css');
copyFileSync('dist/web05.css','dist/web05.v230.css');
const versioned=['card-languages','card-phrases','web05','about','engine','ingredient-register','dining','nova-ai','nova-evidence','table-mode','packaged-assessment','product-lookup','history-actions','label-scanner','cloud-store','product-memory','saved-menus','account-ui','allergy-card','app'];
for(const name of versioned){
 let source=readFileSync('dist/'+name+'.js','utf8');
 for(const dep of versioned){
  source=source.replaceAll('./'+dep+'.js?v=179','./'+dep+'.v230.js').replaceAll('./'+dep+'.js','./'+dep+'.v230.js');
 }
 writeFileSync('dist/'+name+'.v230.js',source);
}
