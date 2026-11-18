// Read API schema metadata only. Never reads or changes database records.
import { createRequire } from 'node:module';
const nativeRequire = createRequire(import.meta.url);
const nextRequire = createRequire(nativeRequire.resolve('next/package.json'));
nextRequire('@next/env').loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Supabase public configuration is missing.');
const response = await fetch(`${url}/rest/v1/`, { headers: { apikey:key, Accept:'application/openapi+json' }, signal:AbortSignal.timeout(15000) });
const schema = response.ok ? await response.json() : null;
const expected = {
  projects:['slug','kind','title','data','featured','featured_order','current_build','state','sort_order','created_at','updated_at'],
  posts:['slug','title','body','excerpt','category','read_time','status','seo_title','seo_description','published_at','updated_at'],
  contact_messages:['id','name','email','message','status','created_at'],
  experiences:['id','role','company','location','start_label','end_label','kind','description','achievements','sort_order','is_published'],
  skills:['id','name','category','level','evidence','sort_order','is_published'],
  site_settings:['key','data'],
};
for (const [table,fields] of Object.entries(expected)) {
  if (!schema) {
    // Some deployments disable OpenAPI. Validate selected columns with zero rows.
    const probe = await fetch(`${url}/rest/v1/${table}?select=${fields.join(',')}&limit=0`, { headers:{apikey:key},signal:AbortSignal.timeout(15000) });
    const result = probe.ok ? null : await probe.json();
    const missing=[];
    if(result?.code==='42703') {
      for(let offset=0;offset<fields.length;offset+=4) {
        const checks=await Promise.all(fields.slice(offset,offset+4).map(async field=>{
          const r=await fetch(`${url}/rest/v1/${table}?select=${field}&limit=0`,{headers:{apikey:key},signal:AbortSignal.timeout(15000)});
          if(r.ok) return null;
          const error=await r.json();
          return error.code==='42703'?field:null;
        }));
        missing.push(...checks.filter(Boolean));
      }
    }
    console.log(JSON.stringify({table,zeroRowColumnCheck:probe.ok,status:probe.status,errorCode:result?.code,missing}));
    if(!probe.ok) process.exitCode=1;
    continue;
  }
  const columns = Object.keys(schema.definitions?.[table]?.properties ?? {});
  const missing = fields.filter(field=>!columns.includes(field));
  console.log(JSON.stringify({table,exposed:columns.length>0,missing,columns}));
  if(columns.length && missing.length) process.exitCode=1;
}
console.log(JSON.stringify({adminRoleFunctionExposed:schema ? !!schema.paths?.['/rpc/has_role'] : 'OpenAPI unavailable; authenticated role verification still required'}));
