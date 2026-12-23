import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
await build({entryPoints:['scripts/cloud-sdk-entry.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'dist/vendor/cloud-sdk.mjs',minify:true,legalComments:'linked'});
const url=process.env.AMPLIFY_BACKEND_URL||'', key=process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY||'';
const authOrigin=process.env.SUVALI_AUTH_ORIGIN||'', novaEndpoint=process.env.SUVALI_NOVA_ENDPOINT||'';
for(const [name,value] of Object.entries({authOrigin,novaEndpoint}))if(value){const parsed=new URL(value);if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw new Error(name+' must be a public HTTPS URL');}
if(Boolean(url)!==Boolean(key))throw new Error('Supply both Amplify backend URL and publishable key, or neither.');
if(url && !(url.startsWith('https://')||url.startsWith('http://localhost:')||url.startsWith('http://127.0.0.1:')))throw new Error('The backend URL must be HTTPS or loopback.');
await writeFile('dist/cloud-config.js','// Public deployment settings; NEVER include privileged AWS credentials.\nexport const cloudConfig = '+JSON.stringify({url,key,authOrigin})+';\n');

await writeFile('dist/nova-config.js','// Public API URL, no private credentials.\nexport const novaEndpoint = '+JSON.stringify(novaEndpoint)+';\n');
