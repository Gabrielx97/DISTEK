import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
export const joinDistek = createServerFn({method:"POST"}).inputValidator(z.object({name:z.string().trim().min(1).max(40),room:z.enum(["geral","gaming","ranked","resenha"]),code:z.string().min(1).max(128)})).handler(async ({data})=>{
 const {LIVEKIT_URL,LIVEKIT_API_KEY,LIVEKIT_API_SECRET,DISTEK_ACCESS_CODE}=process.env;
 if(!LIVEKIT_URL||!LIVEKIT_API_KEY||!LIVEKIT_API_SECRET||!DISTEK_ACCESS_CODE)throw new Error("Servidor de voz ainda não configurado.");
 if(data.code!==DISTEK_ACCESS_CODE)throw new Error("Código incorreto.");
 const enc=new TextEncoder();
 const b64=(a:Uint8Array)=>btoa(Array.from(a,b=>String.fromCharCode(b)).join("")).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
 const json=(v:unknown)=>b64(enc.encode(JSON.stringify(v)));
 const now=Math.floor(Date.now()/1000);
 const body=json({alg:"HS256",typ:"JWT"})+"."+json({iss:LIVEKIT_API_KEY,sub:crypto.randomUUID(),name:data.name,nbf:now-5,exp:now+600,video:{roomJoin:true,room:"distek-"+data.room,canPublish:true,canSubscribe:true,canPublishData:true}});
 const key=await crypto.subtle.importKey("raw",enc.encode(LIVEKIT_API_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return {url:LIVEKIT_URL,token:body+"."+b64(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(body))))};
});
