import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
const input=z.discriminatedUnion("action",[
z.object({action:z.literal("create"),name:z.string().trim().min(1).max(40),code:z.string().min(1).max(128),roomName:z.string().trim().min(1).max(60)}),
z.object({action:z.literal("join"),name:z.string().trim().min(1).max(40),invite:z.string().regex(/^[a-f0-9]{64}$/)}),
z.object({action:z.literal("invite"),id:z.string().uuid(),owner:z.string().regex(/^[a-f0-9]{64}$/)}),
z.object({action:z.literal("kick"),id:z.string().uuid(),owner:z.string().regex(/^[a-f0-9]{64}$/),identity:z.string().max(128)})]);
export const privateDistek=createServerFn({method:"POST"}).inputValidator(input).handler(async({data})=>{
 const r=await fetch("https://frlcbymvjeqkkyhbftsd.supabase.co/functions/v1/distek-private",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
 const result=await r.json();if(!r.ok)throw new Error(typeof result.error==="string"?result.error:"Falha no servidor privado");
 return z.object({url:z.string().optional(),token:z.string().optional(),id:z.string().optional(),owner:z.string().optional(),invite:z.string().optional(),ok:z.boolean().optional()}).parse(result);
});
