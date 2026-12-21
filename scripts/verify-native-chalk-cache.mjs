// Run using the same disposable PGlite setup as the other migration checks.
// Example: node scripts/verify-native-chalk-cache.mjs /path/to/package.json
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {resolve} from "node:path";
const {PGlite}=createRequire(resolve(process.argv[2]||"package.json"))("@electric-sql/pglite");
const db=new PGlite();
const lesson="lesson-"+"a".repeat(64), voice="voice-"+"b".repeat(64);
const first="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
try{
 await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
 await db.exec(await readFile("drizzle/migrations/0058_native_chalk_cache.sql","utf8"));
 const claim=async(key,token)=>(await db.query("SELECT public.native_chalk_claim($1,$2) AS ok",[key,token])).rows[0].ok;
 const publish=async()=>(await db.query("SELECT public.native_chalk_publish($1,ARRAY[$2]::text[],$3) AS ok",[lesson,voice,first])).rows[0].ok;
 await db.exec("SET ROLE service_role");
 assert.equal(await claim(lesson,first),true);
 assert.equal(await claim(lesson,other),false);
 await db.query("UPDATE public.native_chalk_cache SET lease_until=now()-interval '1 second' WHERE cache_key=$1",[lesson]);
 assert.equal(await claim(lesson,other),true);
 await db.query("UPDATE public.native_chalk_cache SET state='ready',lease_token=null,lease_until=null,payload=$2::jsonb WHERE cache_key=$1 AND lease_token=$3",[lesson,JSON.stringify({clip:{segments:[{}]}}),other]);
 assert.equal(await claim(lesson,first),false);
 assert.equal(await publish(),false);
 assert.equal(await claim(voice,first),true);
 await db.query("UPDATE public.native_chalk_cache SET state='ready',lease_token=null,lease_until=null,payload=$2::jsonb WHERE cache_key=$1",[voice,JSON.stringify({model:"gemini-4-live",mime:"audio/wav"})]);
 assert.equal(await publish(),true);
 assert.equal(await publish(),true);
 await db.exec("RESET ROLE; SET ROLE authenticated");
 await assert.rejects(()=>db.query("SELECT * FROM public.native_chalk_cache"),/permission denied/);
 await assert.rejects(()=>db.query("SELECT public.native_chalk_claim($1,$2)",[voice,other]),/permission denied/);
 await assert.rejects(()=>db.query("SELECT public.native_chalk_publish($1,ARRAY[$2]::text[],$3)",[lesson,voice,other]),/permission denied/);
 console.log("Native Chalk cache: lease, expiration, approval, and RLS checks passed");
}finally{await db.close()}
