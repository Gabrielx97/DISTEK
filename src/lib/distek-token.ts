import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
export const joinDistek = createServerFn({method:"POST"}).inputValidator(z.object({name:z.string().trim().min(1).max(40),room:z.enum(["geral","gaming","ranked","resenha"]),code:z.string().min(1).max(128)})).handler(async ({data})=>{
 const response=await fetch("https://frlcbymvjeqkkyhbftsd.supabase.co/functions/v1/distek-token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
 const result=await response.json();
 if(!response.ok)throw new Error(typeof result.error==="string"?result.error:"Falha ao conectar ao servidor de voz.");
 return z.object({url:z.string(),token:z.string()}).parse(result);
});
