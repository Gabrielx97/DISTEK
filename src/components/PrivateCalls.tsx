
import { useEffect,useRef,useState } from "react";
import { Room,RoomEvent,Track,RemoteTrackPublication,VideoQuality,type TrackPublication } from "livekit-client";
import { Headphones,Mic,MicOff,MonitorUp,PhoneOff,Send,Volume2,Users,Copy,Gamepad2 } from "lucide-react";
import { privateDistek } from "../lib/distek-private";


function Video({p,local}:{p:TrackPublication;local:boolean}){
 const ref=useRef<HTMLVideoElement>(null);
 const [resolution,setResolution]=useState("");
 useEffect(()=>{if(p instanceof RemoteTrackPublication)p.setVideoQuality(VideoQuality.HIGH);},[p,p.track]);
 useEffect(()=>{const el=ref.current,t=p.track;if(!el||!t)return;t.attach(el);return()=>{t.detach(el);};},[p.track]);
 return <div><video ref={ref} autoPlay playsInline muted={local} controls onResize={e=>{const v=e.currentTarget;setResolution(v.videoWidth&&v.videoHeight?v.videoWidth+" × "+v.videoHeight:"");}} onLoadedMetadata={e=>{const v=e.currentTarget;setResolution(v.videoWidth+" × "+v.videoHeight);}} className="w-full max-h-[70vh] object-contain rounded-xl bg-black"/><p className="mt-1 text-xs text-slate-400">{resolution?"Resolução recebida: "+resolution:"Carregando vídeo..."}</p></div>;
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
 const [apkReady,setApkReady]=useState(false);
 useEffect(()=>{
  const ua=navigator.userAgent;
  if(/Android/i.test(ua))setDevice("android");
  else if(/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1))setDevice("ios");
 },[]);
 useEffect(()=>{
  if(device!=="android"||!invite)return;
  let active=true;
  fetch("https://api.github.com/repos/Gabrielx97/DISTEK/releases/tags/mobile-v1.1.0",{cache:"no-store",referrerPolicy:"no-referrer"})
   .then(r=>r.ok?r.json():null).then(r=>{if(active)setApkReady(!!r&&!r.draft&&Array.isArray(r.assets)&&r.assets.some((a:{name:string;state:string;browser_download_url:string})=>a.name==="DISTEK-1.1.0.apk"&&a.state==="uploaded"&&a.browser_download_url==="https://github.com/Gabrielx97/DISTEK/releases/download/mobile-v1.1.0/DISTEK-1.1.0.apk"));}).catch(()=>{});
  return()=>{active=false;};
 },[device,invite]);
  const current=useRef<Room|null>(null);
 useEffect(()=>()=>{void current.current?.disconnect();},[]);
 useEffect(()=>{setInvite(new URLSearchParams(window.location.hash.slice(1)).get("invite")||"");},[]);
 const people=room?[room.localParticipant,...room.remoteParticipants.values()]:[];
 const action=async(fn:()=>Promise<unknown>)=>{try{setError("");await fn();refresh(x=>x+1);}catch(e){setError(e instanceof Error?e.message:String(e));}};
 const leave=async()=>{const r=current.current;current.current=null;setRoom(null);if(r)await r.disconnect();};
 const connect=async()=>{
 if(busy)return;setBusy(true);setError("");setMessages([]);let r:Room|null=null;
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
 if(invite&&device!=="desktop"&&!webMode&&!room){
  const valid=/^[a-f0-9]{64}$/.test(invite);
  return <div className="flex min-h-[90vh] items-center justify-center bg-[#1e1f22] p-5 text-slate-100"><div className="w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-[#2b2d31] p-6 text-center">
   <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-600"><Headphones size={32}/></div>
   <h1 className="text-3xl font-black tracking-widest">DISTEK</h1>
   <h2 className="text-xl font-bold">Você recebeu um convite privado</h2>
   {!valid?<p role="alert" className="text-red-300">Convite inválido. Solicite outro ao administrador.</p>:device==="android"?<>
    <p className="text-sm text-slate-300">Instale o DISTEK 1.1.0 para entrar na call e compartilhar a tela.</p>
    {apkReady?<a href="https://github.com/Gabrielx97/DISTEK/releases/download/mobile-v1.1.0/DISTEK-1.1.0.apk" className="block w-full rounded-xl bg-violet-600 p-4 font-bold text-white">Baixar DISTEK para Android</a>:<p role="status" className="text-sm text-slate-300">Download ainda não confirmado. Você pode entrar pelo navegador ou atualizar esta página.</p>}
    <a href={"distek://join?invite="+invite} className="block w-full rounded-xl border border-violet-400/40 p-3 font-bold text-violet-200">Já instalei · Abrir convite no app</a>
    <p className="text-xs text-slate-400">Após instalar, volte a este convite e toque em Abrir convite no app. Se o WhatsApp bloquear, abra este link no Chrome.</p>
    <button type="button" className="text-sm text-violet-300 underline" onClick={()=>void action(()=>navigator.clipboard.writeText(window.location.origin+window.location.pathname+"#invite="+invite))}>Copiar convite para colar no aplicativo</button>
   </>:<p className="text-sm text-slate-300">O aplicativo para iPhone ainda não está disponível. Entre pelo navegador para conversar e assistir.</p>}
   {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
   {valid&&<button type="button" onClick={()=>setWebMode(true)} className="w-full rounded-xl border border-white/20 p-3 text-sm font-semibold">Entrar pelo navegador</button>}
   <p className="text-xs text-slate-400">Seu convite é individual. Não compartilhe com outras pessoas.</p>
  </div></div>;
 }
 return <div data-revision={rev} className="min-h-screen bg-[#313338] text-slate-100">
 <header className="flex items-center justify-between border-b border-white/10 p-4"><div className="flex items-center gap-3"><div className="rounded-xl bg-violet-600 p-3"><Headphones/></div><div><h1 className="text-2xl font-black tracking-widest">DISTEK</h1><p className="text-xs text-slate-400">Sua galera. Sua conexão.</p></div></div><span className="text-xs text-slate-400">{room?"● Conectado":"○ Desconectado"}</span></header>
 <div className="grid min-h-[85vh] md:grid-cols-[220px_minmax(0,1fr)_240px]">
 <aside className="bg-[#2b2d31] p-4"><h2 className="mb-4 flex gap-2 font-bold"><Gamepad2/> DISTEK</h2><p className="mb-2 text-xs uppercase tracking-widest text-slate-400">Call privada</p>{room&&<div className="flex items-center gap-2 rounded bg-white/10 p-3"><Volume2 size={18}/>{channel}</div>}{room&&owner&&<><button className="mt-4 flex gap-2 text-sm text-violet-300" onClick={()=>void action(async()=>{const result=await privateDistek({data:{action:"invite",id:roomId,owner}});if(!result.invite)throw new Error("Convite indisponível");const next=window.location.origin+window.location.pathname+"#invite="+result.invite;setLink(next);})}><Copy size={16}/> Gerar convite</button>{link&&<><input readOnly value={link} aria-label="Link de convite" className="mt-2 w-full rounded bg-black/30 p-2 text-xs"/><button className="mt-2 text-violet-300" onClick={()=>void action(()=>navigator.clipboard.writeText(link))}>Copiar link</button><a className="mt-2 block text-green-300" href={"https://wa.me/?text="+encodeURIComponent(link)} target="_blank" rel="noreferrer">Enviar no WhatsApp</a></>}<p className="mt-2 text-xs text-slate-400">Um convite por convidado, válido por 24 horas.</p></>}</aside>
 <main className="flex min-w-0 flex-col p-4 md:p-6"><h2 className="mb-4 text-xl font-bold capitalize">{channel} <span className="text-xs font-normal text-slate-400">· {people.length} na sala</span></h2>
 {error&&<p role="alert" className="mb-3 rounded-lg bg-red-950 p-3 text-red-200">{error}</p>}
 {!room?<form onSubmit={e=>{e.preventDefault();void connect();}} className="mx-auto my-12 w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-[#2b2d31] p-6"><h2 className="text-2xl font-bold">Entre na call</h2><p className="text-sm text-slate-400">{invite?"Você recebeu um convite privado. Informe seu nome.":"Administrador: informe seu nome, código e nome da call."}</p><label className="block text-sm">Apelido<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} className="mt-2 w-full rounded-lg bg-[#313338] p-3"/></label>{!invite&&<><label className="block text-sm">Código administrativo<input required type="password" value={code} onChange={e=>setCode(e.target.value)} className="mt-2 w-full rounded-lg bg-[#313338] p-3"/></label><label className="block text-sm">Nome da call<input required maxLength={60} value={channel} onChange={e=>setChannel(e.target.value)} className="mt-2 w-full rounded-lg bg-[#313338] p-3"/></label></>}<button disabled={busy} className="w-full rounded-lg bg-violet-600 p-3 font-bold disabled:opacity-50">{busy?"Conectando...":invite?"Aceitar convite":"Criar call"}</button></form>:<>
 <div className={"grid gap-3 "+(screens.length===1?"grid-cols-1":"sm:grid-cols-2")}>{screens.map(({p,t})=><div key={t.trackSid} className="rounded-xl border border-violet-500/30 p-2"><p className="mb-2 text-sm">{p.name} · Ao vivo</p><Video p={t} local={p.isLocal}/></div>)}{!screens.length&&people.map(p=><div key={p.identity} className={"flex min-h-32 flex-col items-center justify-center rounded-xl border bg-[#2b2d31] "+(p.isSpeaking?"border-green-400":"border-white/10")}><div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-violet-700 text-xl font-bold">{(p.name||"?")[0].toUpperCase()}</div>{p.name||"Amigo"} {p.isLocal?"(você)":""}</div>)}</div>
 {people.filter(p=>!p.isLocal).flatMap(p=>Array.from(p.trackPublications.values()).filter(t=>t.kind===Track.Kind.Audio&&t.track).map(t=><Audio key={t.trackSid} p={t} volume={deaf?0:volumes[p.identity]??1}/>))}
 <div className="my-4 flex flex-wrap justify-center gap-2 rounded-xl bg-[#2b2d31] p-3"><button aria-label="Microfone" className="rounded-lg bg-slate-700 p-3" onClick={()=>void action(()=>room.localParticipant.setMicrophoneEnabled(!mic))}>{mic?<Mic/>:<MicOff/>}</button><button aria-label="Áudio" className={"rounded-lg p-3 "+(deaf?"bg-red-700":"bg-slate-700")} onClick={()=>{setDeaf(!deaf);void action(()=>room.startAudio());}}><Headphones/></button><button className="flex gap-2 rounded-lg bg-violet-600 p-3" onClick={()=>void action(async()=>{if(!navigator.mediaDevices?.getDisplayMedia)throw new Error("Compartilhamento indisponível neste navegador. Use o DISTEK Android ou um PC.");await room.localParticipant.setScreenShareEnabled(!sharing,{audio:true,resolution:{width:1920,height:1080,frameRate:60}});})}><MonitorUp/>{sharing?"Parar":"Transmitir Full HD"}</button><button aria-label="Sair" className="rounded-lg bg-red-600 p-3" onClick={()=>void leave()}><PhoneOff/></button></div>
 <section className="flex min-h-44 flex-1 flex-col rounded-xl border border-white/10 p-3"><h2 className="font-bold">Chat da sala</h2><div className="max-h-56 flex-1 space-y-2 overflow-auto">{messages.map((m,i)=><p key={i} className="break-words text-sm"><b className="text-violet-300">{m.name}: </b>{m.text}</p>)}{!messages.length&&<p className="text-sm text-slate-500">Nenhuma mensagem nesta sessão.</p>}</div><form className="mt-3 flex gap-2" onSubmit={e=>{e.preventDefault();void send();}}><input value={draft} maxLength={1000} onChange={e=>setDraft(e.target.value)} placeholder="Enviar mensagem..." className="min-w-0 flex-1 rounded-lg bg-[#2b2d31] p-3"/><button aria-label="Enviar" className="rounded-lg bg-violet-600 p-3"><Send size={18}/></button></form></section></>}
 </main><aside className="bg-[#2b2d31] p-4"><h2 className="mb-4 flex gap-2 font-bold"><Users/> Participantes</h2>{people.map(p=><div key={p.identity} className="mb-4"><div className="flex items-center gap-2 text-sm"><span className={"h-2 w-2 rounded-full "+(p.isSpeaking?"bg-green-400":"bg-slate-500")}/>{p.name||"Amigo"}{!p.isMicrophoneEnabled&&<MicOff size={14}/>}</div>{owner&&!p.isLocal&&p.identity.startsWith("guest-")&&<button className="mt-1 text-xs text-red-300" onClick={()=>void action(async()=>{await privateDistek({data:{action:"kick",id:roomId,owner,identity:p.identity}});})}>Expulsar</button>}{!p.isLocal&&<input aria-label={"Volume de "+p.name} type="range" min="0" max="1" step=".05" value={volumes[p.identity]??1} onChange={e=>setVolumes(v=>({...v,[p.identity]:Number(e.target.value)}))} className="mt-2 w-full accent-violet-500"/>}</div>)}{!room&&<p className="text-sm text-slate-500">Entre em uma sala para ver os participantes.</p>}</aside></div></div>;
}
