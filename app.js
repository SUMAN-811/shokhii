import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, remove, onValue, push, runTransaction, onDisconnect } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const configured = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("PASTE_") && !firebaseConfig.projectId.startsWith("YOUR_");
const $ = id => document.getElementById(id);
$("year").textContent = new Date().getFullYear();
let auth, db, confirmation, verifier, localStream, peer, activeRoom, roomListener, candidatesListener, currentUser, isCaller=false, queued=false;
const servers = { iceServers: [{ urls:"stun:stun.l.google.com:19302" },{ urls:"stun:stun1.l.google.com:19302" }] };

function message(id, text){ $(id).textContent=text; }
function show(id){ $(id).classList.remove("hidden"); }
function hide(id){ $(id).classList.add("hidden"); }
function showScreen(id){ ["authScreen","appScreen","callScreen"].forEach(x=>hide(x)); show(id); }
function setupFirebase(){
  const app=initializeApp(firebaseConfig); auth=getAuth(app); db=getDatabase(app);
  onAuthStateChanged(auth, user=>{
    currentUser=user;
    if(user){ $("userLabel").textContent=user.phoneNumber||"SOKHI member"; show("logoutBtn"); showScreen("appScreen"); }
    else { hide("logoutBtn"); showScreen("authScreen"); }
  });
}
if(configured) setupFirebase();
else { message("authMessage","Setup required: add your Firebase web config in firebase-config.js and enable Phone Authentication + Realtime Database."); $("sendOtp").disabled=true; $("sendOtp").textContent="Complete Firebase setup first"; }

$("sendOtp").onclick=async()=>{
  try{
    const phone=$("phone").value.trim();
    if(!/^\+[1-9]\d{7,14}$/.test(phone)) return message("authMessage","Enter your number in international format, e.g. +919876543210.");
    if(!verifier) verifier=new RecaptchaVerifier(auth,"recaptcha-container",{size:"invisible"});
    confirmation=await signInWithPhoneNumber(auth,phone,verifier); show("otpArea"); message("authMessage","Verification code sent. Check your SMS.");
  }catch(e){message("authMessage",friendly(e)); if(verifier){verifier.clear();verifier=null;}}
};
$("verifyOtp").onclick=async()=>{try{await confirmation.confirm($("otp").value.trim());}catch(e){message("authMessage",friendly(e));}};
$("logoutBtn").onclick=async()=>{await leaveCall();await signOut(auth);};
function friendly(e){return e?.message?.replace("Firebase:","")||"Something went wrong. Please try again."}

async function media(){
  if(!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access needs HTTPS. Open your published GitHub Pages website.");
  localStream=await navigator.mediaDevices.getUserMedia({video:true,audio:true}); $("localVideo").srcObject=localStream;
}
function makePeer(){
  peer=new RTCPeerConnection(servers);
  localStream.getTracks().forEach(t=>peer.addTrack(t,localStream));
  peer.ontrack=e=>{ $("remoteVideo").srcObject=e.streams[0]; hide("remotePlaceholder"); };
  peer.onicecandidate=e=>{if(e.candidate&&activeRoom)set(push(ref(db,`calls/${activeRoom}/candidates/${isCaller?"caller":"callee"}`)),e.candidate.toJSON());};
  peer.onconnectionstatechange=()=>{ $("callStatus").textContent=peer.connectionState; if(peer.connectionState==="connected")message("callMessage","You're connected. Enjoy your conversation!"); };
}
async function beginCall(room, caller, title){
  activeRoom=room;isCaller=caller;showScreen("callScreen");$("callTitle").textContent=title;$("callStatus").textContent="Connecting";show("remotePlaceholder");$("remoteVideo").srcObject=null;
  await media();makePeer();
  const callRef=ref(db,`calls/${room}`);
  if(caller){
    const offer=await peer.createOffer();await peer.setLocalDescription(offer);await update(callRef,{offer:{type:offer.type,sdp:offer.sdp},createdAt:Date.now()});
    onValue(callRef,snap=>{const d=snap.val();if(d?.answer&&!peer.currentRemoteDescription)peer.setRemoteDescription(new RTCSessionDescription(d.answer));});
  }else{
    const snap=await get(callRef),d=snap.val();if(!d?.offer)throw new Error("Room offer not found.");
    await peer.setRemoteDescription(new RTCSessionDescription(d.offer));const answer=await peer.createAnswer();await peer.setLocalDescription(answer);await update(callRef,{answer:{type:answer.type,sdp:answer.sdp}});
  }
  const candRef=ref(db,`calls/${room}/candidates/${caller?"callee":"caller"}`);
  candidatesListener=onValue(candRef,snap=>snap.forEach(c=>{try{peer.addIceCandidate(new RTCIceCandidate(c.val()));}catch(_){}}));
}
async function createPrivate(){
  try{const room=Math.random().toString(36).slice(2,8).toUpperCase();await set(ref(db,`rooms/${room}`),{host:currentUser.uid,createdAt:Date.now(),status:"waiting"});await beginCall(room,true,"Private room · "+room);message("callMessage","Share this room code: "+room);}catch(e){message("appMessage",friendly(e));}
}
$("createRoom").onclick=createPrivate;
$("joinRoom").onclick=async()=>{
  const room=$("roomCode").value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(room))return message("appMessage","Enter a valid 6-character room code.");
  try{const s=await get(ref(db,`rooms/${room}`));if(!s.exists())throw new Error("Room not found. Check the code.");await beginCall(room,false,"Private call · "+room);}catch(e){message("appMessage",friendly(e));}
};
$("randomBtn").onclick=async()=>{
  try{
    message("appMessage","Finding someone… please keep this page open.");
    const queueRef=ref(db,"matchQueue");
    const snap=await get(queueRef);let found=null;
    if(snap.exists()) for(const [uid,item] of Object.entries(snap.val())){if(uid!==currentUser.uid&&item?.status==="waiting"&&Date.now()-item.createdAt<60000){found={uid,...item};break;}}
    if(found){
      const room=Math.random().toString(36).slice(2,8).toUpperCase();
      const tx=await runTransaction(ref(db,`matchQueue/${found.uid}`),v=>v&&v.status==="waiting"?{...v,status:"matched",room,partner:currentUser.uid}:v);
      if(tx.committed){await set(ref(db,`rooms/${room}`),{host:found.uid,guest:currentUser.uid,createdAt:Date.now()});await beginCall(room,false,"Random video chat");}
      else return joinQueue();
    }else await joinQueue();
  }catch(e){message("appMessage",friendly(e));}
};
async function joinQueue(){
  queued=true;await set(ref(db,`matchQueue/${currentUser.uid}`),{status:"waiting",createdAt:Date.now()});await onDisconnect(ref(db,`matchQueue/${currentUser.uid}`)).remove();
  message("appMessage","You're in the queue. Waiting for a match…");
  const qref=ref(db,`matchQueue/${currentUser.uid}`);
  roomListener=onValue(qref,async s=>{const d=s.val();if(d?.status==="matched"&&d.room){queued=false;await remove(qref);await beginCall(d.room,true,"Random video chat");}});
}
async function leaveCall(){
  if(roomListener){roomListener();roomListener=null;}if(candidatesListener){candidatesListener();candidatesListener=null;}
  if(queued&&currentUser)await remove(ref(db,`matchQueue/${currentUser.uid}`)).catch(()=>{});queued=false;
  if(peer){peer.close();peer=null;}if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}
  $("localVideo").srcObject=null;$("remoteVideo").srcObject=null;
  if(activeRoom&&currentUser){await remove(ref(db,`calls/${activeRoom}/candidates/${isCaller?"caller":"callee"}`)).catch(()=>{});}
  activeRoom=null;
}
$("endBtn").onclick=async()=>{await leaveCall();showScreen("appScreen");};
$("backBtn").onclick=async()=>{await leaveCall();showScreen("appScreen");};
$("nextBtn").onclick=async()=>{await leaveCall();showScreen("appScreen");$("randomBtn").click();};
$("micBtn").onclick=()=>{const t=localStream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;$("micBtn").style.opacity=t.enabled?"1":".45";}};
$("cameraBtn").onclick=()=>{const t=localStream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;$("cameraBtn").style.opacity=t.enabled?"1":".45";}};
