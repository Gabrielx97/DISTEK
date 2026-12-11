
import { useEffect,useRef,useState } from "react";
import { Room,RoomEvent,Track,RemoteTrackPublication,VideoQuality,type TrackPublication } from "livekit-client";
import { Headphones,Mic,MicOff,MonitorUp,PhoneOff,Send,Volume2,Users,Copy,Gamepad2 } from "lucide-react";
import { privateDistek } from "../lib/distek-private";


function Video({p,local}:{p:TrackPublication;local:boolean}){
 const ref=useRef<HTMLVideoElement>(null);
 const [resolution,setResolution]=useState("");
 useEffect(()=>{if(p instanceof RemoteTrackPublication)p.setVideoQuality(VideoQuality.HIGH);},[p,p.track]);
 useEffect(()=>{const el=ref.current,t=p.track;if(!el||!t)return;t.attach(el);return()=>{t.detach(el);};},[p.track]);
 return <div><video ref={ref} autoPlay playsInline muted={local} controls onResize={e=>{const v=e.currentTarget;setResolution(v.videoWidth&&v.videoHeight?v.videoWidth+" × "+v.videoHeight:"");}} onLoadedMetadata={e=>{const v=e.currentTarget;setResolution(v.videoWidth+" × "+v.videoHeight);}} className="w-full max-h-[70vh] object-contain rounded-xl bg-black"/><p className="mt-1 text-xs text-[#a8a8b0]">{resolution?"Resolução recebida: "+resolution:"Carregando vídeo..."}</p></div>;
}
function Audio({p,volume}:{p:TrackPublication;volume:number}){
 const ref=useRef<HTMLAudioElement>(null);
 useEffect(()=>{const el=ref.current,t=p.track;if(!el||!t)return;t.attach(el);return()=>{t.detach(el);};},[p.track]);
 useEffect(()=>{if(ref.current){ref.current.volume=volume;ref.current.muted=volume===0;}},[volume]);
 return <audio ref={ref} autoPlay/>;
}
export default function PrivateCalls(){
 const [name,setName]=useState(""),[code,setCode]=useState(""),[channel,setChannel]=useState(""),[invite,setInvite]=useState(""),[owner,setOwner]=useState(""),[roomId,setRoomId]=useState(""),[link,setLink]=useState("");
 const [room,setRoom]=useState<Room|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [rev,refresh]=useState(0),[messages,setMessages]=useState<{name:string;text:string}[]>([]),[draft,setDraft]=useState("");
 const [volumes,setVolumes]=useState<Record<string,number>>({}),[deaf,setDeaf]=useState(false);

 const [device,setDevice]=useState<"desktop"|"android"|"ios">("desktop");
 const [webMode,setWebMode]=useState(false);
 const [deviceReady,setDeviceReady]=useState(false);
 useEffect(()=>{
  const ua=navigator.userAgent;
  const hints=(navigator as Navigator & {userAgentData?:{platform?:string;mobile?:boolean}}).userAgentData;
  const touchOnly=navigator.maxTouchPoints>0&&window.matchMedia("(pointer: coarse)").matches&&window.matchMedia("(hover: none)").matches;
  if(/iPhone|iPad|iPod/i.test(ua)||/iOS/i.test(hints?.platform||"")||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1))setDevice("ios");
  else if(/Android/i.test(ua)||/Android/i.test(hints?.platform||"")||hints?.mobile===true||(navigator.maxTouchPoints>0&&(touchOnly||Math.min(window.screen.width,window.screen.height)<=800)&&! /CrOS/i.test(ua)))setDevice("android");
  setDeviceReady(true);
 },[]);
  const current=useRef<Room|null>(null);
 useEffect(()=>()=>{void current.current?.disconnect();},[]);
 useEffect(()=>{const read=()=>setInvite(new URLSearchParams(window.location.hash.slice(1)).get("invite")||new URLSearchParams(window.location.search).get("invite")||"");read();window.addEventListener("hashchange",read);return()=>window.removeEventListener("hashchange",read);},[]);
 const people=room?[room.localParticipant,...room.remoteParticipants.values()]:[];
 const action=async(fn:()=>Promise<unknown>)=>{try{setError("");await fn();refresh(x=>x+1);}catch(e){setError(e instanceof Error?e.message:String(e));}};
 const leave=async()=>{const r=current.current;current.current=null;setRoom(null);if(r)await r.disconnect();};
 const connect=async()=>{
 if(!deviceReady||device==="android"||busy)return;setBusy(true);setError("");setMessages([]);let r:Room|null=null;
 try{await leave();const access=await privateDistek({data:invite?{action:"join",name,invite}:{action:"create",name,code,roomName:channel}}); const {url,token}=access;if(!url||!token)throw new Error("Acesso indisponível"); setRoomId(access.id||"");setOwner(access.owner||"");setCode("");setLink("");
 r=new Room({adaptiveStream:false,dynacast:true,publishDefaults:{screenShareEncoding:{maxBitrate:8_000_000,maxFramerate:60},videoCodec:"h264",simulcast:false}});const instance=r;current.current=r;
 const update=()=>refresh(x=>x+1);
 for(const ev of [RoomEvent.ParticipantConnected,RoomEvent.ParticipantDisconnected,RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.ActiveSpeakersChanged,RoomEvent.ConnectionStateChanged])r.on(ev,update);
 r.on(RoomEvent.Disconnected,()=>{if(current.current===instance){current.current=null;setRoom(null);}});
 r.on(RoomEvent.DataReceived,(payload,participant)=>{if(participant){const text=new TextDecoder().decode(payload);if(text.length<=1000)setMessages(m=>[...m,{name:participant.name||"Amigo",text}]);}});
 await r.connect(url,token);setRoom(r);if(invite)setChannel("Call privada");window.history.replaceState(null,"",window.location.pathname);
 try{await r.startAudio();await r.localParticipant.setMicrophoneEnabled(true);}catch{setError("Autorize o microfone ou toque no botão de áudio.");}
 }catch(e){if(r)await r.disconnect();current.current=null;setRoom(null);setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 };
 const send=async()=>{const text=draft.trim();if(!room||!text)return;await action(async()=>{await room.localParticipant.publishData(new TextEncoder().encode(text),{reliable:true});setMessages(m=>[...m,{name,text}]);setDraft("");});};
 const mic=room?.localParticipant.isMicrophoneEnabled,sharing=room?.localParticipant.isScreenShareEnabled;
 const screens=people.flatMap(p=>Array.from(p.trackPublications.values()).filter(t=>t.source===Track.Source.ScreenShare&&t.track).map(t=>({p,t})));
 if(!deviceReady)return <div className="min-h-dvh bg-[#141416] flex items-center justify-center text-white">DISTEK · Carregando...</div>;
 if(device==="android"||(device==="ios"&&!room&&!webMode)){
  const valid=/^[a-f0-9]{64}$/.test(invite);
  return <div className="flex min-h-dvh items-center justify-center bg-[#141416] p-5 text-[#f2f3f5]"><div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#222226] p-6 text-center">
   <img src="/distek-wolf.webp" alt="DISTEK" width={80} height={80} className="mx-auto h-20 w-20 rounded-full object-contain bg-black"/>
   <h1 className="text-2xl font-black tracking-widest">DISTEK</h1>
   <h2 className="text-xl font-bold">{valid?"Você recebeu um convite privado":"DISTEK no celular"}</h2>
   {device==="android"?<>
    <p className="text-sm text-[#c4c4cb]">Baixe o aplicativo Android para conversar, assistir e transmitir sua tela.</p>
    <a href="https://github.com/Gabrielx97/DISTEK/releases/download/mobile-v1.1.0/DISTEK-1.1.0.apk" referrerPolicy="no-referrer" className="block w-full rounded-lg bg-violet-600 p-4 font-bold text-white hover:bg-violet-500">Baixar DISTEK 1.1.0</a>
    {!valid&&<><a href="distek://admin" className="block w-full rounded-lg border border-violet-400/40 p-3 font-bold text-violet-200">Já tenho o app · Abrir DISTEK</a><p className="text-sm text-[#c4c4cb]">Administrador: instale ou abra o aplicativo, selecione Administrador e informe seu apelido, código administrativo e nome da call.</p><p className="text-xs text-[#a8a8b0]">Se o WhatsApp bloquear a abertura do app, abra o DISTEK pelo ícone instalado no celular.</p></>}
    {valid&&<><a href={"distek://join?invite="+invite} className="block w-full rounded-lg border border-violet-400/40 p-3 font-bold text-violet-200">Já tenho o app · Entrar na call</a>
    <p className="text-xs text-[#a8a8b0]">Depois de instalar, volte a este link e toque em Entrar na call. Se o WhatsApp bloquear a abertura do app, abra o convite no Chrome.</p>
    <button type="button" className="text-sm text-violet-300 underline" onClick={()=>void action(()=>navigator.clipboard.writeText(window.location.origin+window.location.pathname+"#invite="+invite))}>Copiar convite para colar no aplicativo</button></>}
   </>:<><p className="text-sm text-[#c4c4cb]">O aplicativo para iPhone ainda não está disponível. Use o navegador para acessar como administrador ou com um convite.</p><button type="button" onClick={()=>setWebMode(true)} className="w-full rounded-lg bg-violet-600 p-3 font-bold text-white">{valid?"Entrar pelo navegador":"Acessar como administrador"}</button></>}
   {!valid&&<p role="status" className="text-sm text-[#a8a8b0]">Convidados precisam do link individual. Administradores podem criar suas próprias calls no DISTEK.</p>}
   {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
   {valid&&<p className="text-xs text-[#a8a8b0]">Seu convite é individual. Não compartilhe com outras pessoas.</p>}
  </div></div>;
 }
 return <div data-revision={rev} className="min-h-dvh bg-[#1a1a1e] text-[#f2f3f5] text-sm">
 <header className="flex h-14 items-center justify-between border-b border-white/10 bg-[#141416] px-4"><div className="flex items-center gap-3"><img src="/distek-wolf.webp" alt="DISTEK" width={36} height={36} className="h-9 w-9 shrink-0 rounded-full object-contain bg-black"/><div><h1 className="text-lg font-extrabold tracking-wide">DISTEK</h1><p className="text-xs text-[#a8a8b0]">Sua galera. Sua conexão.</p></div></div><span className="text-xs text-[#a8a8b0]">{room?"● Conectado":"○ Desconectado"}</span></header>
 <div className="grid min-h-[calc(100dvh-3.5rem)] lg:grid-cols-[64px_240px_minmax(0,1fr)_224px] md:grid-cols-[210px_minmax(0,1fr)]">
 <div aria-label="Servidor DISTEK" className="hidden flex-col items-center gap-3 border-r border-white/5 bg-[#111113] py-4 lg:flex"><div title="DISTEK" className="relative flex h-11 w-11 items-center justify-center rounded-full bg-black text-white shadow-lg shadow-black/20"><img src="/distek-wolf.webp" alt="DISTEK" width={44} height={44} className="h-11 w-11 rounded-full object-contain bg-black"/><span className="absolute -left-3 h-8 w-1 rounded-r-full bg-white"/></div><div className="h-px w-8 bg-white/10"/><div title="Call privada" className="flex h-11 w-11 items-center justify-center rounded-full bg-[#28282d] text-[#b5bac1]"><Gamepad2 size={20}/></div></div>
 <aside className="flex min-w-0 flex-col border-r border-white/5 bg-[#18181b] p-3"><h2 className="mb-5 flex h-10 items-center gap-2 border-b border-white/10 px-2 pb-3 text-base font-bold"><Gamepad2 size={18}/> Seu servidor</h2><p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wide text-[#a8a8b0]">Canais de voz</p>{room&&<div className="flex items-center gap-2 rounded-md bg-[#34343a] px-3 py-2 font-medium"><Volume2 size={18}/>{channel}</div>}{room&&owner&&<><button className="mt-4 flex gap-2 text-sm text-violet-300" onClick={()=>void action(async()=>{const result=await privateDistek({data:{action:"invite",id:roomId,owner}});if(!result.invite)throw new Error("Convite indisponível");const next=window.location.origin+window.location.pathname+"#invite="+result.invite;setLink(next);})}><Copy size={16}/> Gerar convite</button>{link&&<><input readOnly value={link} aria-label="Link de convite" className="mt-2 w-full rounded bg-black/30 p-2 text-xs"/><button className="mt-2 text-violet-300" onClick={()=>void action(()=>navigator.clipboard.writeText(link))}>Copiar link</button><a className="mt-2 block text-green-300" href={"https://wa.me/?text="+encodeURIComponent(link)} target="_blank" rel="noreferrer">Enviar no WhatsApp</a></>}<p className="mt-2 text-xs text-[#a8a8b0]">Um convite por convidado, válido por 24 horas.</p></>}</aside>
 <main className="flex min-w-0 flex-col bg-[#1a1a1e] px-4 pb-4 md:px-5"><h2 className="mb-4 flex min-h-12 items-center gap-2 border-b border-white/10 text-base font-semibold capitalize"><Volume2 size={19} className="text-[#a8a8b0]"/><span className="truncate">{channel||"Call privada"}</span><span className="ml-2 shrink-0 text-xs font-normal text-[#a8a8b0]">· {people.length} na sala</span></h2>
 {error&&<p role="alert" className="mb-3 rounded-lg bg-red-950 p-3 text-red-200">{error}</p>}
 {!room?<form onSubmit={e=>{e.preventDefault();void connect();}} className="mx-auto my-12 w-full max-w-md space-y-5 rounded-xl border border-white/10 bg-[#222226] p-7 shadow-xl shadow-black/20"><h2 className="text-2xl font-bold">Entre na call</h2><p className="text-sm text-[#a8a8b0]">{invite?"Você recebeu um convite privado. Informe seu nome.":"Administrador: informe seu nome, código e nome da call."}</p><label className="block text-sm">Apelido<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} className="mt-2 w-full rounded-md border border-white/10 bg-[#141416] px-3 py-3 outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500"/></label>{!invite&&<><label className="block text-sm">Código administrativo<input required type="password" value={code} onChange={e=>setCode(e.target.value)} className="mt-2 w-full rounded-md border border-white/10 bg-[#141416] px-3 py-3 outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500"/></label><label className="block text-sm">Nome da call<input required maxLength={60} value={channel} onChange={e=>setChannel(e.target.value)} className="mt-2 w-full rounded-md border border-white/10 bg-[#141416] px-3 py-3 outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500"/></label></>}<button disabled={busy} className="w-full rounded-lg bg-violet-600 hover:bg-violet-500 p-3 font-bold disabled:opacity-50">{busy?"Conectando...":invite?"Aceitar convite":"Criar call"}</button><a href="https://github.com/Gabrielx97/DISTEK/releases/download/mobile-v1.1.0/DISTEK-1.1.0.apk" referrerPolicy="no-referrer" className="block text-center text-xs text-violet-300 hover:underline">Usando Android? Baixar o aplicativo</a></form>:<>
 <div className={"grid gap-3 "+(screens.length===1?"grid-cols-1":"sm:grid-cols-2")}>{screens.map(({p,t})=><div key={t.trackSid} className="rounded-xl border border-violet-500/30 p-2"><p className="mb-2 text-sm">{p.name} · Ao vivo</p><Video p={t} local={p.isLocal}/></div>)}{!screens.length&&people.map(p=><div key={p.identity} className={"flex min-h-32 flex-col items-center justify-center rounded-xl border bg-[#222226] "+(p.isSpeaking?"border-green-400":"border-white/10")}><div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-violet-700 text-xl font-bold">{(p.name||"?")[0].toUpperCase()}</div>{p.name||"Amigo"} {p.isLocal?"(você)":""}</div>)}</div>
 {people.filter(p=>!p.isLocal).flatMap(p=>Array.from(p.trackPublications.values()).filter(t=>t.kind===Track.Kind.Audio&&t.track).map(t=><Audio key={t.trackSid} p={t} volume={deaf?0:volumes[p.identity]??1}/>))}
 <div className="my-4 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-white/5 bg-[#222226] p-2.5"><button aria-label="Microfone" className="rounded-lg bg-[#35353c] hover:bg-[#45454e] p-3" onClick={()=>void action(()=>room.localParticipant.setMicrophoneEnabled(!mic))}>{mic?<Mic/>:<MicOff/>}</button><button aria-label="Áudio" className={"rounded-lg p-3 "+(deaf?"bg-red-700":"bg-[#35353c] hover:bg-[#45454e]")} onClick={()=>{setDeaf(!deaf);void action(()=>room.startAudio());}}><Headphones/></button><button className="flex gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 p-3" onClick={()=>void action(async()=>{if(!navigator.mediaDevices?.getDisplayMedia)throw new Error("Compartilhamento indisponível neste navegador. Use o DISTEK Android ou um PC.");await room.localParticipant.setScreenShareEnabled(!sharing,{audio:true,resolution:{width:1920,height:1080,frameRate:60}});})}><MonitorUp/>{sharing?"Parar":"Transmitir Full HD"}</button><button aria-label="Sair" className="rounded-lg bg-red-600 p-3" onClick={()=>void leave()}><PhoneOff/></button></div>
 <section className="flex min-h-56 flex-1 flex-col border-t border-white/10 pt-3"><h2 className="mb-3 font-semibold text-[#c4c4cb]"># Chat da sala</h2><div className="min-h-32 max-h-[50vh] flex-1 space-y-3 overflow-auto px-2">{messages.map((m,i)=><p key={i} className="break-words text-sm"><b className="text-violet-300">{m.name}: </b>{m.text}</p>)}{!messages.length&&<p className="text-sm text-[#92929b]">Nenhuma mensagem nesta sessão.</p>}</div><form className="mt-3 flex gap-2" onSubmit={e=>{e.preventDefault();void send();}}><input value={draft} maxLength={1000} onChange={e=>setDraft(e.target.value)} placeholder="Enviar mensagem..." className="min-w-0 flex-1 rounded-lg border border-white/5 bg-[#28282d] px-4 py-3 outline-none focus:border-violet-500"/><button aria-label="Enviar" className="rounded-lg bg-violet-600 hover:bg-violet-500 p-3"><Send size={18}/></button></form></section></>}
 </main><aside className="min-w-0 border-l border-white/5 bg-[#1a1a1e] p-3 md:col-span-2 lg:col-span-1"><h2 className="mb-4 flex h-9 items-center gap-2 border-b border-white/10 pb-3 text-xs font-bold uppercase tracking-wide text-[#a8a8a8]"><Users size={16}/> Participantes — {people.length}</h2>{people.map(p=><div key={p.identity} className="mb-2 rounded-md px-2 py-2 hover:bg-white/5"><div className="flex items-center gap-2 text-sm"><span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-800 font-semibold text-white">{(p.name||"?")[0].toUpperCase()}<span className={"absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#1a1a1e] "+(p.isSpeaking?"bg-green-400":"bg-[#81818a]")}/></span>{p.name||"Amigo"}{!p.isMicrophoneEnabled&&<MicOff size={14}/>}</div>{owner&&!p.isLocal&&p.identity.startsWith("guest-")&&<button className="mt-1 text-xs text-red-300" onClick={()=>void action(async()=>{await privateDistek({data:{action:"kick",id:roomId,owner,identity:p.identity}});})}>Expulsar</button>}{!p.isLocal&&<input aria-label={"Volume de "+p.name} type="range" min="0" max="1" step=".05" value={volumes[p.identity]??1} onChange={e=>setVolumes(v=>({...v,[p.identity]:Number(e.target.value)}))} className="mt-2 w-full accent-violet-500"/>}</div>)}{!room&&<p className="text-sm text-[#92929b]">Entre em uma sala para ver os participantes.</p>}</aside></div></div>;
}
