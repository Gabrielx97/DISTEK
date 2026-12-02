// DISTEK 1.1.0 — private calls. Server-only; do not expose service key.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { AccessToken, RoomServiceClient } from "npm:livekit-server-sdk@2.13.3";
const env=(k:string)=>Deno.env.get(k)||"";
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
const headers={"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type, authorization","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Método inválido"},405);
 // Keep disabled until rate limiting, secret configuration and integration tests are complete.
 if(env("DISTEK_V2_ENABLED")!=="true")return reply({error:"Versão em validação"},503);
 try{
 const raw=await req.text();if(raw.length>4096)return reply({error:"Dados inválidos"},400);
 const d=JSON.parse(raw);
 const db=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false}});
 const url=env("LIVEKIT_URL"),api=env("LIVEKIT_API_KEY"),secret=env("LIVEKIT_API_SECRET");
 const validName=typeof d.name==="string"&&d.name.trim().length>0&&d.name.length<=40;
 const mint=async(room:string,name:string,identity:string)=>{
 const token=new AccessToken(api,secret,{identity,name,ttl:"60s"});
 token.addGrant({roomJoin:true,room:"distek-v2-"+room,canPublish:true,canSubscribe:true,canPublishData:true});
 return {url,token:await token.toJwt()};
 };
 if(d.action==="create"){
 const admin=env("DISTEK_ADMIN_CODE");
 if(!admin||typeof d.code!=="string"||await hash(d.code)!==await hash(admin))return reply({error:"Acesso negado"},403);
 if(!validName||typeof d.roomName!=="string"||!d.roomName.trim()||d.roomName.length>80)return reply({error:"Dados inválidos"},400);
 const owner=random(),id=crypto.randomUUID();
 const {error}=await db.from("distek_v2_rooms").insert({id,name:d.roomName.trim(),owner:await hash(owner)});
 if(error)throw error;
 return reply({id,owner,...await mint(id,d.name.trim(),"admin-"+id)});
 }
 if(d.action==="join"){
 if(!validName||typeof d.invite!=="string"||! /^[a-f0-9]{64}$/.test(d.invite))return reply({error:"Convite inválido"},400);
 const digest=await hash(d.invite);
 const {data,error}=await db.from("distek_v2_invites").update({used_at:new Date().toISOString()}).eq("digest",digest).is("used_at",null).gt("expires_at",new Date().toISOString()).select("room_id").maybeSingle();
 if(error)throw error;if(!data)return reply({error:"Convite expirado ou utilizado"},403);
 return reply({id:data.room_id,...await mint(data.room_id,d.name.trim(),"guest-"+crypto.randomUUID())});
 }
 if(typeof d.id!=="string"||typeof d.owner!=="string"||! /^[a-f0-9]{64}$/.test(d.owner))return reply({error:"Acesso negado"},403);
 const {data:room,error}=await db.from("distek_v2_rooms").select("id").eq("id",d.id).eq("owner",await hash(d.owner)).maybeSingle();
 if(error)throw error;if(!room)return reply({error:"Acesso negado"},403);
 if(d.action==="invite"){
 const invite=random();
 const {error}=await db.from("distek_v2_invites").insert({digest:await hash(invite),room_id:room.id,expires_at:new Date(Date.now()+86400000).toISOString()});
 if(error)throw error;return reply({invite});
 }
 if(d.action==="kick"){
 if(typeof d.identity!=="string"||!d.identity.startsWith("guest-"))return reply({error:"Participante inválido"},400);
 const svc=new RoomServiceClient(url.replace(/^wss:/,"https:").replace(/^ws:/,"http:"),api,secret);
 await svc.removeParticipant("distek-v2-"+room.id,d.identity);
 return reply({ok:true});
 }
 return reply({error:"Ação inválida"},400);
 }catch{return reply({error:"Falha ao executar ação"},500);}
});
