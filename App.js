import React,{useEffect,useState,useRef} from "react";
import * as ScreenOrientation from "expo-screen-orientation";
import {NavigationBar} from "expo-navigation-bar";
import {View,Text,TextInput,TouchableOpacity,ScrollView,StyleSheet,StatusBar,Platform,PermissionsAndroid,ActivityIndicator,BackHandler} from "react-native";
import {AudioSession,LiveKitRoom,useRoomContext,useTracks,useParticipants,VideoTrack,isTrackReference,registerGlobals} from "@livekit/react-native";
import {Track,RoomEvent} from "livekit-client";
registerGlobals();
const ENDPOINT="https://frlcbymvjeqkkyhbftsd.supabase.co/functions/v1/distek-token";
const rooms=["geral","gaming","ranked","resenha"];
const options={adaptiveStream:false,dynacast:true,publishDefaults:{screenShareEncoding:{maxBitrate:8000000,maxFramerate:60},simulcast:false}};
function Button({label,onPress,disabled,danger}){return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,danger&&{backgroundColor:"#bc3048"},disabled&&{opacity:0.5}]}><Text style={styles.buttonText}>{label}</Text></TouchableOpacity>}
function Call({channel,onLeave,onFullscreenChange}){
 const room=useRoomContext(),people=useParticipants(),tracks=useTracks([Track.Source.ScreenShare]);
 const [revision,refresh]=useState(0),[error,setError]=useState(""),[draft,setDraft]=useState(""),[messages,setMessages]=useState([]),[busy,setBusy]=useState(false);
 useEffect(()=>{const update=()=>refresh(x=>x+1);const events=[RoomEvent.LocalTrackPublished,RoomEvent.LocalTrackUnpublished,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.ActiveSpeakersChanged];events.forEach(e=>room.on(e,update));const receive=(payload,p)=>{if(p)setMessages(m=>[...m,{name:p.name||"Amigo",text:new TextDecoder().decode(payload)}].slice(-100));};room.on(RoomEvent.DataReceived,receive);return()=>{events.forEach(e=>room.off(e,update));room.off(RoomEvent.DataReceived,receive);};},[room]);
 const act=async(fn)=>{if(busy)return;setBusy(true);setError("");try{await fn();refresh(x=>x+1);}catch(e){setError(e?.message||"Não foi possível executar a ação.");}finally{setBusy(false);}};
 const [fullSid,setFullSid]=useState(null);
 const [viewport,setViewport]=useState({width:0,height:0});
 const scrollRef=useRef(null);
 const videos=tracks.filter(isTrackReference);
 const fullTrack=videos.find(t=>t.publication.trackSid===fullSid);
 const full=!!fullTrack;
 const orientationQueue=useRef(Promise.resolve());
 useEffect(()=>{if(fullSid&&!fullTrack)setFullSid(null);},[fullSid,fullTrack]);
 useEffect(()=>{
  if(!full)return;
  onFullscreenChange(true);
  scrollRef.current?.scrollTo({x:0,y:0,animated:false});
  let active=true;
  const timer=setTimeout(()=>{orientationQueue.current=orientationQueue.current.catch(()=>{}).then(async()=>{if(active&&await ScreenOrientation.supportsOrientationLockAsync(ScreenOrientation.OrientationLock.LANDSCAPE)&&active)await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);}).catch(e=>console.warn("DISTEK orientation",e));},180);
  const back=BackHandler.addEventListener("hardwareBackPress",()=>{setFullSid(null);return true;});
  return ()=>{
   active=false;
   clearTimeout(timer);
   back.remove();
   onFullscreenChange(false);
   orientationQueue.current=orientationQueue.current.catch(()=>{}).then(()=>ScreenOrientation.unlockAsync()).catch(()=>{});
  };
 },[full,onFullscreenChange]);
 useEffect(()=>{if(full){scrollRef.current?.scrollTo({x:0,y:0,animated:false});}},[full,viewport.width,viewport.height]);
 const local=room.localParticipant;
 const share=()=>act(async()=>{if(Platform.OS!=="android")throw Error("Esta versão de compartilhamento foi preparada para Android.");await local.setScreenShareEnabled(!local.isScreenShareEnabled,{audio:false,resolution:{width:1920,height:1080,frameRate:60}});});
 const send=()=>act(async()=>{const text=draft.trim();if(!text)return;await local.publishData(new TextEncoder().encode(text),{reliable:true});setMessages(m=>[...m,{name:local.name||"Você",text}].slice(-100));setDraft("");});
 return <View style={styles.callViewport} onLayout={e=>{const {width,height}=e.nativeEvent.layout;setViewport(v=>v.width===width&&v.height===height?v:{width,height});}}><ScrollView ref={scrollRef} scrollEnabled={!full} removeClippedSubviews={false} onContentSizeChange={()=>{if(full)scrollRef.current?.scrollTo({x:0,y:0,animated:false});}} style={styles.callViewport} contentContainerStyle={full?[styles.fullscreen,{width:viewport.width,height:viewport.height}]:styles.content}>
 {!full&&<><Text style={styles.title}># {channel.toUpperCase()}</Text><Text style={styles.muted}>{people.length} na sala</Text>{!!error&&<Text style={styles.error}>{error}</Text>}</>}
 {videos.map(t=>{const selected=full&&t.publication.trackSid===fullSid;return <View key={t.publication.trackSid} style={selected?[styles.fullPanel,{width:viewport.width,height:viewport.height}]:full?{display:"none"}:styles.panel}>
 {!selected&&<Text style={styles.label}>{t.participant.name} · Ao vivo</Text>}
 <VideoTrack trackRef={t} objectFit="contain" style={selected?[styles.fullVideo,{width:viewport.width,height:viewport.height}]:{width:"100%",aspectRatio:16/9,backgroundColor:"#000"}} />
 {selected?<View style={styles.fullControls}><Text numberOfLines={1} style={styles.fullLabel}>{t.participant.name||"Amigo"} · Ao vivo</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Sair da tela cheia" onPress={()=>setFullSid(null)} style={styles.fullExit}><Text style={styles.buttonText}>↙ Sair da tela cheia</Text></TouchableOpacity></View>:<Button label="⛶ Tela cheia" onPress={()=>setFullSid(t.publication.trackSid)}/>}
 </View>;})}
 {!full&&<>
 <View style={styles.panel}>{people.map(p=><Text key={p.identity} style={styles.label}>{p.isSpeaking?"●":"○"} {p.name||"Amigo"} {p.isLocal?"(você)":""} {!p.isMicrophoneEnabled?"· Mudo":""}</Text>)}</View>
 <Button label={local.isMicrophoneEnabled?"Silenciar microfone":"Ligar microfone"} disabled={busy} onPress={()=>act(()=>local.setMicrophoneEnabled(!local.isMicrophoneEnabled))}/>
 <Button label={local.isScreenShareEnabled?"Parar transmissão":"Transmitir tela do celular"} disabled={busy} onPress={share}/>
 <Text style={styles.muted}>Autorize a captura na janela do Android. Para parar, volte ao DISTEK ou use o controle do sistema.</Text>
 <Button label="Sair da chamada" danger onPress={onLeave}/>
 <View style={styles.panel}><Text style={styles.title}>Chat</Text>{messages.map((m,i)=><Text key={i} style={styles.label}>{m.name}: {m.text}</Text>)}<TextInput style={styles.input} value={draft} maxLength={1000} onChangeText={setDraft} placeholder="Mensagem" placeholderTextColor="#a3a5b4"/><Button label="Enviar" onPress={send} disabled={busy||!draft.trim()}/></View></>}</ScrollView></View>;
}
export default function App(){
 const [name,setName]=useState(""),[code,setCode]=useState(""),[channel,setChannel]=useState("geral"),[access,setAccess]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [fullscreen,setFullscreen]=useState(false);
 useEffect(()=>{return()=>{void AudioSession.stopAudioSession();};},[]);
 const join=async()=>{if(busy)return;setBusy(true);setError("");try{if(Platform.OS==="android"){const result=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);if(result!==PermissionsAndroid.RESULTS.GRANTED)throw Error("Autorize o microfone para entrar.");if(Platform.Version>=33)await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);}
 const response=await fetch(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:name.trim(),code,room:channel})});const data=await response.json();if(!response.ok||!data.url||!data.token)throw Error(data.error||"Falha ao conectar.");await AudioSession.startAudioSession();setAccess(data);}catch(e){setError(e?.message||"Falha na conexão.");}finally{setBusy(false);}};
 const leave=()=>{setFullscreen(false);setAccess(null);void AudioSession.stopAudioSession();};
 return <View style={[styles.root,fullscreen&&{paddingTop:0,backgroundColor:"#000"}]}><StatusBar barStyle="light-content" hidden={fullscreen}/>{Platform.OS==="android"&&<NavigationBar hidden={fullscreen}/> }{!fullscreen&&<View style={styles.header}><Text style={styles.logo}>DISTEK</Text><Text style={styles.muted}>Sua galera. Sua conexão.</Text></View>}{access?<LiveKitRoom serverUrl={access.url} token={access.token} connect={true} audio={true} video={false} options={options} onDisconnected={leave} onError={e=>{setError(e.message);leave();}}><Call channel={channel} onLeave={leave} onFullscreenChange={setFullscreen}/></LiveKitRoom>:<ScrollView contentContainerStyle={styles.content}><Text style={styles.title}>Entre na call</Text><Text style={styles.muted}>Mesmas salas e código privado do DISTEK web.</Text>{rooms.map(r=><TouchableOpacity key={r} style={[styles.panel,channel===r&&{borderColor:"#9747ff",backgroundColor:"#292047"}]} onPress={()=>setChannel(r)}><Text style={styles.label}>{r.toUpperCase()}</Text></TouchableOpacity>)}<TextInput style={styles.input} placeholder="Apelido" placeholderTextColor="#a3a5b4" value={name} maxLength={40} onChangeText={setName}/><TextInput style={styles.input} placeholder="Código privado" placeholderTextColor="#a3a5b4" value={code} secureTextEntry maxLength={128} onChangeText={setCode}/>{!!error&&<Text style={styles.error}>{error}</Text>}<Button label="Entrar na sala" onPress={join} disabled={busy||!name.trim()||!code}/>{busy&&<ActivityIndicator color="#a675ff"/>}</ScrollView>}</View>;
}
const styles=StyleSheet.create({callViewport:{flex:1,minHeight:0},fullscreen:{backgroundColor:"#000",padding:0,margin:0},fullPanel:{backgroundColor:"#000",position:"relative",overflow:"hidden"},fullVideo:{position:"absolute",top:0,left:0,backgroundColor:"#000"},fullControls:{position:"absolute",top:12,left:32,right:32,flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:12},fullLabel:{color:"#fff",fontWeight:"600",flex:1,backgroundColor:"#0009",padding:8,borderRadius:8},fullExit:{backgroundColor:"#292047ee",padding:12,borderRadius:10},root:{flex:1,backgroundColor:"#10111a",paddingTop:Platform.OS==="android"?(StatusBar.currentHeight||24):48},header:{padding:18,borderBottomWidth:1,borderBottomColor:"#343344"},logo:{fontSize:27,fontWeight:"900",letterSpacing:3,color:"#fff"},content:{padding:18,gap:12,paddingBottom:48},title:{fontSize:21,fontWeight:"700",color:"#fff"},muted:{fontSize:13,color:"#a3a5b4"},label:{fontSize:15,color:"#eee",paddingVertical:4},input:{padding:14,backgroundColor:"#202332",borderRadius:12,color:"#fff",borderWidth:1,borderColor:"#3a3b50"},panel:{padding:14,backgroundColor:"#191c29",borderRadius:12,borderWidth:1,borderColor:"#33354a",gap:8},button:{padding:14,backgroundColor:"#7c36e9",borderRadius:12,alignItems:"center"},buttonText:{color:"white",fontWeight:"700",fontSize:15},error:{color:"#ffb4b4",backgroundColor:"#551a27",padding:10,borderRadius:8}});
