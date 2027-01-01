(function(root){
'use strict';
// Short, synthesized card-table effects. No network assets or background music.
const KEY='shithead-sound';
let enabled=true,ctx=null,noise=null,button=null;
try{enabled=root.localStorage.getItem(KEY)!=='off'}catch{}
function unlock(){
 if(!enabled)return;
 try{
  const Audio=root.AudioContext||root.webkitAudioContext;
  if(!Audio)return;
  if(!ctx)ctx=new Audio();
  if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});
 }catch{}
}
function rustle(t,duration,frequency,volume,endFrequency=frequency){
 if(!noise){noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1}
 const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
 source.buffer=noise;filter.type='bandpass';filter.Q.value=.75;
 filter.frequency.setValueAtTime(frequency,t);filter.frequency.exponentialRampToValueAtTime(endFrequency,t+duration);
 gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume,t+Math.min(.012,duration/3));gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
 source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);source.start(t,Math.random()*.35);source.stop(t+duration);
}
function tick(t,f,duration,volume){
 const source=ctx.createOscillator(),gain=ctx.createGain();source.type='sine';source.frequency.setValueAtTime(f,t);
 gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume,t+.008);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
 source.connect(gain);gain.connect(ctx.destination);source.start(t);source.stop(t+duration);
}
function play(kind){
 if(!enabled||!ctx||ctx.state!=='running'||root.document?.hidden)return;
 try{
  const t=ctx.currentTime+.015;
  if(kind==='play'){rustle(t,.095,2300,.13,750);rustle(t+.042,.055,480,.10)}
  else if(kind==='pickup'){for(let i=0;i<4;i++)rustle(t+i*.095,.18,1400+i*260,.085,670)}
  else if(kind==='burn'){rustle(t,.38,380,.15,3100);rustle(t+.055,.26,1050,.095,260)}
  else if(kind==='turn')tick(t+.12,580,.12,.065);
  else if(kind==='countdown')tick(t,420,.075,.045);
 }catch{} // Audio is optional; never interrupt play.
}
function syncButton(){if(button){button.textContent='Sound: '+(enabled?'on':'off');button.setAttribute('aria-pressed',String(enabled));button.setAttribute('aria-label',enabled?'Mute game sound':'Enable game sound')}}
function wire(){
 button=root.document.getElementById('soundToggle');
 // A direct touch/click/key gesture is needed to unlock Web Audio on iOS.
 for(const type of ['pointerdown','touchend','click','keydown'])root.document.addEventListener(type,unlock,{capture:true,passive:true});
 syncButton();
 if(button)button.addEventListener('click',()=>{
  enabled=!enabled;try{root.localStorage.setItem(KEY,enabled?'on':'off')}catch{}
  syncButton();if(enabled)unlock();
  else if(ctx&&ctx.state==='running')ctx.suspend().catch(()=>{});
 });
}
root.GameSound={play,wire};
})(globalThis);
