// Browser-only access. The publishable key is not privileged; PostgreSQL RLS
// enforces ownership independently of the UI. Never store cloud health data in localStorage.
import {cloudConfig} from './cloud-config.js';
import {preferencesOf} from './profile-prefs.js';
import {normalizedGTIN,MEMORY_FIELDS,CATALOG_FIELDS,MEMORY_LIMIT,VERSION_LIMIT,sameObservation,COMMUNITY_LIMIT,COMMUNITY_FIELDS,communityEvidence} from './product-memory.v188.js';
export async function connectCloud(){
  if(!cloudConfig.url||!cloudConfig.key)return null;
  const {createClient}=await import('./vendor/cloud-sdk.mjs');
  return createClient(cloudConfig.url,cloudConfig.key,{auth:{sessionStore:'sessionStorage'}});
}
function checked(response){if(response.error){const error=new Error(response.error.message||'Cloud service unavailable');error.code=response.error.code;error.status=response.error.status;throw error}return response.data}
export const unwrap=checked;
export function profileOf(row){return {selected:Array.isArray(row.selected)?row.selected.filter(x=>typeof x==='string'):[],custom:Array.isArray(row.custom)?row.custom.filter(x=>typeof x==='string'):[],rememberHistory:row.remember_history!==false}}
const cleanName=n=>String(n||'').trim().slice(0,60);
export function cloudStore(client){
  const profiles=()=>client.from('allerlens_profiles'), scans=()=>client.from('allerlens_scans');
  return {
    async profiles(){return checked(await profiles().select('*').order('is_self',{ascending:false}).order('created_at',{ascending:true}))||[]},
    async create(name,self=false,prefs=null){return checked(await profiles().insert({name:cleanName(name),is_self:self,remember_history:false,...(prefs?preferencesOf(prefs):{})}).select().single())},
    async save(id,profile){return checked(await profiles().update({selected:profile.selected,custom:profile.custom,remember_history:profile.rememberHistory!==false}).eq('id',id).select().single())},
    async personalize(id,name,prefs){return checked(await profiles().update({name:cleanName(name),...preferencesOf(prefs)}).eq('id',id).select().single())},
    async rename(id,name){return checked(await profiles().update({name:cleanName(name)}).eq('id',id).select().single())},
    async history(id){
      const rows=checked(await scans().select('id,result,created_at').eq('profile_id',id).order('created_at',{ascending:false}).limit(40))||[];
      return rows.map(row=>({...row.result,id:row.id,timestamp:row.created_at})).filter(r=>Array.isArray(r.matches)&&Array.isArray(r.profile)&&Array.isArray(r.dishes)&&Array.isArray(r.questions)&&typeof r.title==='string'&&typeof r.kind==='string')
    },
    async addScan(profileId,r){
      // Store only structured findings, not source images, camera frames or model input.
      const result={...r};delete result.id;delete result.timestamp;delete result.demo;
      if(new TextEncoder().encode(JSON.stringify(result)).length>60000)throw new Error('This result is too large for cloud history. It remains visible but was not saved.');
      return checked(await scans().insert({profile_id:profileId,result}).select('id,created_at').single())
    },
    async productLabels(code=null){
      let q=client.from('suvali_product_labels').select(MEMORY_FIELDS).order('captured_at',{ascending:false});
      if(code!==null){const gtin=normalizedGTIN(code);if(!gtin)return [];q=q.eq('gtin',gtin)}
      return checked(await q.limit(code===null?MEMORY_LIMIT:VERSION_LIMIT))||[];
    },
    async catalogLabels(code){
      const gtin=normalizedGTIN(code);if(!gtin)return [];
      return checked(await client.from('suvali_product_catalog').select(CATALOG_FIELDS).eq('gtin',gtin).order('reviewed_at',{ascending:false}).limit(VERSION_LIMIT))||[];
    },
    async communityProduct(code){
      const gtin=normalizedGTIN(code);if(!gtin)return null;
      return communityEvidence(checked(await client.rpc('suvali_community_product',{p_gtin:gtin})),gtin);
    },
    async contributions(){
      return checked(await client.from('suvali_community_contributions').select(COMMUNITY_FIELDS).order('contributed_at',{ascending:false}).limit(COMMUNITY_LIMIT))||[];
    },
    async contributeProduct(labelId){
      const existing=(await this.contributions()).find(r=>r.label_id===labelId);
      if(existing)return {row:existing,duplicate:true};
      try{return {row:checked(await client.from('suvali_community_contributions').insert({label_id:labelId}).select(COMMUNITY_FIELDS).single()),duplicate:false}}
      catch(e){if(e.code==='WRITE_CONFLICT'||e.code==='23505'){const retry=(await this.contributions()).find(r=>r.label_id===labelId);if(retry)return {row:retry,duplicate:true}}throw e}
    },
    async withdrawContribution(labelId){return checked(await client.from('suvali_community_contributions').delete().eq('label_id',labelId).select('label_id').single())},
    async rememberProduct(observation){
      const existing=await this.productLabels(observation.gtin);
      const duplicate=existing.find(r=>sameObservation(r,observation));if(duplicate)return {row:duplicate,duplicate:true};
      if(existing.length>=VERSION_LIMIT)throw Error('This barcode already has four saved labels. Remove an older reading first.');
      try{return {row:checked(await client.from('suvali_product_labels').insert(observation).select(MEMORY_FIELDS).single()),duplicate:false}}
      catch(e){if(e.code==='WRITE_CONFLICT'||e.code==='23505'){const retry=(await this.productLabels(observation.gtin)).find(r=>sameObservation(r,observation));if(retry)return {row:retry,duplicate:true}}throw e}
    },
    async forgetProduct(id){return checked(await client.from('suvali_product_labels').delete().eq('id',id).select('id').single())},
    async deleteScan(profileId,scanId){return checked(await scans().delete().eq('profile_id',profileId).eq('id',scanId).select('id').single())},
    async clearHistory(id){checked(await scans().delete().eq('profile_id',id))},
    async deleteProfile(id){checked(await profiles().delete().eq('id',id).select().single())}
  }
}
