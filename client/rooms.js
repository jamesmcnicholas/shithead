'use strict';
const E=Shithead,G=RoomGame,$=id=>document.getElementById(id);
let session=null,game=null,state=null,peers=new Map(),guestPeer=null,selected=[],swap=null,pending=null,pollTimer=null,serial=0,seen=0,publishing=Promise.resolve(),lastLobby='',pollErrors=0,locked=false,roomChat=[],hostPeer={index:0,ack:null},roomConfig=RuleConfig.load();
let roomDeal=G.DEFAULT_DEAL,roomCapacity=G.MAX_PLAYERS,lobbyMembers=[];
let unread=false,lastChatId=null,connecting=false,relayDirty=false,countdownTimer=null,publicRoom=false,listLoading=false;
const ACTIVE='shithead-room-active-v1',LAST='shithead-room-last-v1',checkpointKey=s=>'shithead-room-host-v1:'+s.token,chatKey=s=>'shithead-room-chat-v1:'+s.token;
function readSaved(storage,key){try{return JSON.parse(storage.getItem(key)||'null')}catch{return null}}
function writeSaved(storage,key,value){try{if(value===null)storage.removeItem(key);else storage.setItem(key,JSON.stringify(value));return true}catch{return false}}
function validSession(s){return s&&typeof s.host==='boolean'&&/^[A-Z2-9]{6}$/.test(s.code)&&/^[a-f0-9]{32}$/.test(s.token)}
function rememberSession(){writeSaved(sessionStorage,ACTIVE,session);writeSaved(localStorage,LAST,session)}
function checkpoint(){
 if(!session?.host)return;
 const saved={game,serial,locked,roomChat,roomConfig,hostPeer:{ack:hostPeer.ack,seen:[...(hostPeer.seenCommands||[])]},peers:[...peers.values()].map(p=>({id:p.id,name:p.name,index:p.index,ack:p.ack,seen:[...(p.seenCommands||[])]}))};
 if(!writeSaved(localStorage,checkpointKey(session),saved))notice('Game could not be saved on this device.');
}
function restoreHost(saved){
 if(!saved)return;
 game=saved.game;if(game&&game.players.every(p=>p.losses===undefined)){for(const p of game.players)p.losses=0;if(game.phase==='done'&&Number.isInteger(game.loser)&&game.players[game.loser])game.players[game.loser].losses=1}serial=saved.serial||0;locked=!!game;roomChat=saved.roomChat||[];roomConfig=E.normalizeConfig(saved.roomConfig);hostPeer={index:0,ack:saved.hostPeer?.ack,seenCommands:new Set(saved.hostPeer?.seen||[])};
 for(const p of saved.peers||[])peers.set(p.id,{...p,seenCommands:new Set(p.seen||[])});
}
function updateRejoin(){
 const s=readSaved(localStorage,LAST),ok=validSession(s)&&!session;
 $('rejoin').hidden=$('rejoinHint').hidden=!ok;
 if(ok){$('rejoin').textContent='Rejoin room '+s.code;$('rejoinHint').textContent='Continue as '+s.name;$('rejoin').disabled=connecting}
}
function updateChatDot(){
 const chatOpen=$('historyDialog').open&&!$('chatPanel').hidden;
 if(chatOpen&&unread){unread=false;saveChatRead()}
 $('chatDot').hidden=!unread||$('historyDialog').open;
 $('tabChatDot').hidden=!unread;
 $('logHandle').setAttribute('aria-label',unread?'Open activity and chat, unread messages':'Open activity and chat');
 $('chatTab').setAttribute('aria-label',unread?'Chat, unread messages':'Chat');
}
function saveChatRead(){if(session)writeSaved(localStorage,chatKey(session),{lastChatId,unread})}
function ownChat(m,view){return m.memberId&&view.memberId?m.memberId===view.memberId:view.me!==null&&m.player===view.me}
function newChat(messages,view){
 const newest=messages.at(-1)?.id||null;
 if(newest&&newest!==lastChatId){
  const previous=messages.findIndex(m=>m.id===lastChatId);
  if(messages.slice(previous+1).some(m=>!ownChat(m,view))&&!($('historyDialog').open&&!$('chatPanel').hidden))unread=true;
  lastChatId=newest;saveChatRead();
 }
 updateChatDot()
}
function initChat(){const saved=readSaved(localStorage,chatKey(session));lastChatId=saved?.lastChatId||null;unread=!!saved?.unread;updateChatDot()}
const notice=s=>{$('notice').textContent=s||''};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const randomId=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();
async function api(op,data={}){
 const r=await fetch('/api/'+op,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...session,...data}),signal:AbortSignal.timeout(12000)});
 const b=await r.json();if(!r.ok){const e=Error(b.error||'Connection failed');e.status=r.status;throw e}return b
}
async function refreshRoomList(){
 if(session||listLoading||document.hidden)return;listLoading=true;$('refreshRooms').disabled=true;
 const box=$('publicRooms');try{
  const r=await api('cloud-list');if(session)return;box.replaceChildren();
  if(!r.rooms?.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No open public rooms. Create one to get started.';box.append(empty);return}
  for(const room of r.rooms){const row=document.createElement('div');row.className='directory-row';const desc=document.createElement('div'),title=document.createElement('b'),count=document.createElement('small'),join=document.createElement('button');
   title.textContent=room.hostName+'’s room';count.textContent=room.players+' / '+room.capacity+' players';desc.append(title,count);join.className='secondary directory-join';join.textContent='Join';join.setAttribute('aria-label','Join '+room.hostName+'’s room');join.onclick=()=>{if(!session&&!connecting){$('code').value=room.code;enter(false,true)}};row.append(desc,join);box.append(row)}
 }catch(e){if(!session){box.replaceChildren();const note=document.createElement('p');note.className='hint';note.textContent='Couldn’t load rooms. Tap refresh to retry.';box.append(note)}}
 finally{listLoading=false;$('refreshRooms').disabled=false}
}
function visibilityUI(){
 $('visibilityHelp').textContent=$('publicChoice').checked?'Your player name and room will appear in the public list.':'Private rooms are joinable by code or invite, including during a round.';
}
$('publicChoice').onchange=$('privateChoice').onchange=visibilityUI;
$('refreshRooms').onclick=()=>refreshRoomList();
$('toggleVisibility').onclick=()=>{if(session?.cloud&&session.host&&!state&&!pending)cloudSend({type:'visibility',publicRoom:!publicRoom})};
function canConfigureDeal(){return !!session?.cloud&&session.host&&(!state||state.phase==='done')}
const memberCount=()=>session?.cloud?lobbyMembers.length:state?.players.length||lobbyMembers.length;
const canDeal=()=>G.fitsDeal(roomDeal,memberCount());
function dealDescription(d,n){const {required,remaining}=G.dealStats(d,n);return d.decks+' deck'+(d.decks===1?'':'s')+' · '+d.handSize+' hand / '+d.tableSize+' up / '+d.tableSize+' down · '+required+' needed · '+(remaining>=0?remaining+' in draw pile':(-remaining)+' cards short. Use two decks or deal fewer cards.')}
function renderDealSettings(){const online=!!session?.cloud,finished=state?.phase==='done';$('dealSettings').hidden=!online||!!state;$('lobbyDeal').hidden=!canConfigureDeal();$('lobbyDeal').disabled=!!pending;$('dealSummary').textContent=dealDescription(roomDeal,memberCount());$('dealSummary').classList.toggle('invalid',!canDeal()&&memberCount()>=2);$('nextDeal').hidden=!online||!finished;$('roundDeal').hidden=!canConfigureDeal();$('roundDeal').disabled=!!pending;$('nextDealSummary').textContent=dealDescription(roomDeal,memberCount());$('nextDealSummary').classList.toggle('invalid',!canDeal());$('dealMenu').hidden=!canConfigureDeal();if(!canConfigureDeal()&&$('dealDialog').open)$('dealDialog').close()}
function canConfigureRoom(){return !!session?.host&&(session.cloud?(!state||['setup','done'].includes(state.phase)):(!game&&!locked||game?.phase==='setup'||game?.phase==='done'))}
function screen(id){if(id!=='game'){TableUI.resetTurnCue();TableUI.clearCountdown();TableUI.closeJump();TableUI.clearBlindMotion()}for(const key of ['connect','lobby','game'])$(key).hidden=key!==id;$('history').hidden=id!=='game';$('shareGame').hidden=!(id==='game'&&session?.cloud&&!publicRoom);$('exit').hidden=id==='connect';$('logHandle').hidden=id!=='game';$('configBtn').hidden=!(id!=='connect'&&canConfigureRoom());if(!canConfigureRoom()&&$('configDialog').open)$('configDialog').close();$('lobbyConfig').hidden=!(session?.host&&id==='lobby'&&!locked);$('dealMenu').hidden=!canConfigureDeal();if(!canConfigureDeal()&&$('dealDialog').open)$('dealDialog').close()}
function showLobby(){screen('lobby');$('roomCode').textContent=session.code;$('start').hidden=!session.host;$('start').disabled=true;$('lobbyNote').textContent=session.host?'Share the code with your friends.':'Waiting for the host to deal.'}
function lobbyData(){return [{name:session.name,host:true,direct:true,losses:game?.players[0]?.losses||0},...Array.from(peers.values()).map(p=>({name:p.name,direct:p.dc?.readyState==='open',id:p.id,losses:game?.players[p.index]?.losses||0}))]}
function lossBadge(value,el=document.createElement('span')){
 const count=Number.isSafeInteger(value)&&value>=0?value:0;
 el.className='loss-badge'+(count?' has-loss':'');el.textContent=String(count);
 el.title=count+' '+(count===1?'loss':'losses')+' in this room';el.setAttribute('role','img');el.setAttribute('aria-label',el.title);return el
}
function renderLobby(list){
 lobbyMembers=list;
 $('lobbyVisibility').hidden=!session?.cloud;$('lobbyVisibilityText').textContent=publicRoom?'Public · Listed in room browser':'Private · Code only';$('toggleVisibility').hidden=!session?.host;$('toggleVisibility').textContent=publicRoom?'Make private':'Make public';$('toggleVisibility').disabled=!!pending;
 $('lobbyPlayers').replaceChildren();list.forEach((p,i)=>{
 const row=document.createElement('div');row.className='lobby-row';const avatar=document.createElement('span');avatar.className='avatar';avatar.textContent=p.name[0].toUpperCase();
 const n=document.createElement('b');n.textContent=p.name;const meta=document.createElement('small');meta.textContent=p.host?'HOST':p.direct?'DIRECT':'ONLINE';
 row.append(avatar,n,lossBadge(p.losses),meta);if(session.host&&!p.host){const btn=document.createElement('button');btn.textContent='Remove';btn.onclick=async()=>{try{if(session.cloud){await cloudSend({type:'kick',id:p.id});return}await api('kick',{id:p.id});removePeer(p.id);publish()}catch(e){notice(e.message)}};row.append(btn)}$('lobbyPlayers').append(row)
 });$('start').disabled=list.length<2||locked||!!pending||session.cloud&&!canDeal();$('lobbyNote').textContent=list.length+' / '+(session.cloud?roomCapacity:5)+' players · '+(session.host?(list.length<2?'Waiting for a friend':session.cloud&&!canDeal()?'Configure a deal that fits':'Ready to deal'):'Waiting for the host to deal.');renderDealSettings()}
function removePeer(id){const p=peers.get(id);p?.pc?.close();peers.delete(id)}
function wire(dc,p,host){
 p.dc=dc;dc.onopen=()=>{notice('');if(host){p.direct=true;publish()}else{$('linkState').textContent='DIRECT';notice('Connected directly to host.')}};
 dc.onclose=()=>{if(host&&session?.host){p.direct=false;publish()}else if(session){$('linkState').textContent='ONLINE';notice('Direct link lost. Using online connection.')}};
 dc.onmessage=ev=>{try{const m=JSON.parse(ev.data);if(host&&m.kind==='action')handleAction(p,m);else if(!host&&m.kind==='state')receive(m)}catch{}}
}
async function gather(pc,desc){
 await pc.setLocalDescription(desc);
 if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{let t;const done=()=>{clearTimeout(t);pc.removeEventListener('icegatheringstatechange',f);resolve()};const f=()=>{if(pc.iceGatheringState==='complete')done()};pc.addEventListener('icegatheringstatechange',f);t=setTimeout(done,3500)});
 return JSON.stringify(pc.localDescription)
}
async function offer(p){
 if(!window.RTCPeerConnection||p.trying||p.pc)return;p.trying=true;
 try{const pc=new RTCPeerConnection({iceServers:[]});p.pc=pc;wire(pc.createDataChannel('table',{ordered:true}),p,true);const s=await gather(pc,await pc.createOffer());if(session?.host&&peers.get(p.id)===p){await api('offer',{id:p.id,offer:s});p.offered=true}}catch(e){p.pc?.close();p.pc=null;console.warn('Direct offer unavailable',e.message)}finally{p.trying=false}
}
async function answer(s){
 if(!window.RTCPeerConnection||guestPeer?.offer===s||!s)return;
 guestPeer?.pc?.close();const p={offer:s};guestPeer=p;
 try{const pc=new RTCPeerConnection({iceServers:[]});p.pc=pc;pc.ondatachannel=e=>wire(e.channel,p,false);await pc.setRemoteDescription(JSON.parse(s));const a=await gather(pc,await pc.createAnswer());if(session&&!session.host)await api('answer',{answer:a,offer:s})}catch(e){console.warn('Direct connection unavailable',e.message);p.pc?.close()}
}
function hostMessage(p){return {kind:'state',seq:serial,ack:(p||hostPeer).ack||null,chat:roomChat.slice(),config:roomConfig,lobby:lobbyData().map(({name,host,direct,losses})=>({name,host,direct,losses})),view:game?G.view(game,p?p.index:0):null}}
function armCountdown(){
 clearTimeout(countdownTimer);countdownTimer=null;
 if(!session?.host||game?.phase!=='countdown')return;
 const round=game;
 countdownTimer=setTimeout(()=>{if(!session?.host||game!==round)return;if(G.begin(game))publish();else armCountdown()},Math.max(0,game.countdownUntil-Date.now()))
}
function publish(){
 if(!session?.host)return;armCountdown();if(game?.openingRank!=null&&game.openingRelay===undefined)game.openingRelay=Array.from(peers.values()).some(p=>p.dc?.readyState!=='open');serial++;
 checkpoint();const msg=hostMessage(null);receive(msg);
 const relay=[];
 for(const p of peers.values()){
  if(game&&p.index===undefined)continue;
  const m=hostMessage(p),snapshot=JSON.stringify(m);
  if(p.dc?.readyState==='open'){try{p.dc.send(snapshot)}catch{}}
  relay.push({id:p.id,snapshot});
 }
 if(relay.length){const thisSession=session;relayDirty=false;publishing=publishing.catch(()=>{}).then(()=>session===thisSession?api('publish',{states:relay}):null).catch(e=>{if(session===thisSession){relayDirty=true;notice('Online sync delayed: '+e.message)}})}
}
function addChat(i,value){const text=String(value||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,240);if(!text||!game?.players[i])return false;roomChat.push({name:game.players[i].name,text,id:randomId(),player:i});if(roomChat.length>40)roomChat.shift();return true}
function handleAction(p,m){
 if(!game||!p||p.index===undefined||!m.id||typeof m.id!=='string')return;
 p.seenCommands??=new Set();if(p.seenCommands.has(m.id))return;p.seenCommands.add(m.id); // deduplicate direct and relay copies
 p.ack=m.id;
 if(m.action?.type==='chat')addChat(p.index,m.action.text);
 else G.remoteAction(game,p.index,m);
 publish();
}
function receive(m){
 if(!session||m.seq<=seen)return;seen=m.seq;
 if(pending&&m.ack===pending.id){clearTimeout(pending.retry);clearTimeout(pending.timeout);pending=null}
 const old=state,oldRects=old?capture():null;
 state=m.view;lobbyMembers=m.lobby||[];roomChat=m.chat||[];if(state)newChat(roomChat,state);if(session.cloud){locked=!!state;publicRoom=m.publicRoom===true;roomDeal=m.deal||G.DEFAULT_DEAL;roomCapacity=m.capacity||G.MAX_PLAYERS;}if(!session.host||session.cloud)roomConfig=E.normalizeConfig(m.config||state?.config);roomRules?.refreshRules();
 if(old?.phase==='setup'&&state?.phase==='setup'&&old.rulesRev!==state.rulesRev)notice('House rules changed. Ready again.');
 if(!state){showLobby();renderLobby(m.lobby);return}
 if(!old||old.rev!==state.rev||old.phase!==state.phase||old.roundId!==state.roundId||old.spectator!==state.spectator){if(state.phase==='setup'){TableUI.clearPickupMotion();TableUI.clearBlindMotion()}selected=[];swap=null}
 screen('game');$('tableCode').textContent=session.code;
 $('linkState').textContent=session.cloud?(state.spectator?'WATCHING':'CLOUD'):session.host?(Array.from(peers.values()).every(p=>p.dc?.readyState==='open')?'DIRECT':'ONLINE / MIXED'):(guestPeer?.dc?.readyState==='open'?'DIRECT':'ONLINE');
 const move=old&&old.roundId===state.roundId&&old.rev!==state.rev&&state.lastMove;
 if(move)GameSound.play(move.kind);renderGame();renderDrawer();if(move)animateMove(old,oldRects,move)
}
async function hostPoll(){
 const r=await api('hostpoll'),alive=new Set(r.seats.map(x=>x.id));
 if(!game){for(const id of peers.keys())if(!alive.has(id))removePeer(id)}
 let changed=false;
 for(const x of r.seats){
  let p=peers.get(x.id);
  if(!p&&!game){p={id:x.id,name:x.name,ack:null};peers.set(x.id,p);changed=true;offer(p)}
  if(!p)continue;
  if(p.offered&&!x.offer){p.pc?.close();p.pc=null;p.dc=null;p.offered=false;changed=true}
  if(!p.pc)offer(p);
  if(x.answer&&p.pc&&p.offered&&!p.trying&&!p.pc.remoteDescription&&!p.answering){p.answering=true;p.pc.setRemoteDescription(JSON.parse(x.answer)).catch(e=>console.warn(e)).finally(()=>p.answering=false)}

 }
 if(game){const commands=r.seats.filter(x=>x.command).map(x=>({p:peers.get(x.id),command:x.command,order:x.command_order||0}));if(r.host_command)commands.push({p:hostPeer,command:r.host_command,order:r.host_command_order||0});commands.sort((a,b)=>a.order-b.order);for(const x of commands){try{handleAction(x.p,JSON.parse(x.command))}catch{}}}
 if(changed||relayDirty||!game&&lastLobby!==JSON.stringify(lobbyData())){lastLobby=JSON.stringify(lobbyData());publish()}
}
async function guestPoll(){
 const r=await api('poll');
 if(r.offer)answer(r.offer);
 if(r.snapshot)try{receive(JSON.parse(r.snapshot))}catch{}
}
async function cloudPoll(){
 const current=session,r=await api('cloud-poll',{after:seen});if(session===current&&r.snapshot)receive(r.snapshot)
}
async function cloudSend(action){
 if(!session?.cloud||pending)return;
 const current=session,command={kind:'action',id:randomId(),rev:state?.rev??0,rulesRev:state?.rulesRev??0,playToken:state?.playToken??null,roundId:state?.roundId??null,opening:state?.openingRank!=null&&action.type==='play',action};
 pending={id:command.id};if(state)renderGame();else {$('start').disabled=true;$('toggleVisibility').disabled=true}
 try{
  const r=await api('cloud-action',{command});if(session!==current)return;
  pending=null;notice('');if(r.snapshot)receive(r.snapshot);
 }catch(e){if(session===current){pending=null;notice(e.message);try{await cloudPoll()}catch{}}}
 finally{if(session===current){pending=null;if(state){renderGame();renderDrawer()}else {renderLobby(lobbyMembers);$('toggleVisibility').disabled=false}}}
}
async function tick(){
 const current=session;if(!current)return;
 try{
  await(current.cloud?cloudPoll():current.host?hostPoll():guestPoll());if(pollErrors>=2){notice('');if(state)$('linkState').textContent=current.cloud?(state.spectator?'WATCHING':'CLOUD'):current.host?'ONLINE / MIXED':guestPeer?.dc?.readyState==='open'?'DIRECT':'ONLINE'}pollErrors=0
 }catch(e){pollErrors++;if(pollErrors>=2){const direct=!current.cloud&&(current.host?game&&[...peers.values()].every(p=>p.dc?.readyState==='open'):guestPeer?.dc?.readyState==='open');if(!direct){$('linkState').textContent='RECONNECTING';notice(e.message+' · retrying')}}if(e.status===403||e.status===404){await forgetRoom(e.message);return}}
 if(session===current)pollTimer=setTimeout(tick,800);
}
async function enter(host,fromList=false){
 if(session||connecting)return;
 const name=$('name').value.trim()||'Player',code=$('code').value.trim().toUpperCase(),saved=readSaved(localStorage,LAST);
 if(!host&&!validCode(code)){notice('Enter a six-character room code using A–Z and 2–9.');$('code').focus();return}
 if(!host&&validSession(saved)&&!saved.host&&saved.code===code&&saved.name===name)return resume(saved);
 connecting=true;updateRejoin();
 $('create').disabled=$('join').disabled=true;notice('Connecting…');
 try{
  let r,cloud=!host||!(params.get('mode')==='phone'||window.__legacyFixture);
  if(cloud){try{r=await api(host?'cloud-create':'cloud-join',{name,code,config:RuleConfig.load(),publicRoom:host&&$('publicChoice').checked,fromList})}catch(e){if(host||fromList||e.status!==404)throw e;cloud=false}}
  if(!cloud)r=await api(host?'create':'join',{name,code});
  session={host,name,code:r.code,token:r.token,cloud};roomConfig=host?RuleConfig.load():E.normalizeConfig(null);seen=serial=0;rememberSession();initChat();showLobby();notice('');
  if(cloud&&r.snapshot)receive(r.snapshot);else if(host)publish();tick()
 }catch(e){notice(e.message);if(fromList)refreshRoomList()}finally{connecting=false;$('create').disabled=$('join').disabled=false;updateRejoin()}
}
async function resume(s){
 if(session||connecting||!validSession(s))return;
 connecting=true;session=s;$('create').disabled=$('join').disabled=true;updateRejoin();notice('Rejoining room '+s.code+'…');
 try{
  const saved=s.host?readSaved(localStorage,checkpointKey(s)):null;
  const r=await api(s.cloud?'cloud-resume':'resume');
  if(r.host!==s.host)throw Error('Room identity changed.');
  if(!s.cloud&&s.host&&r.locked&&!saved){const e=Error('The host’s saved game is unavailable on this device.');e.unrecoverable=true;throw e}
  session.name=r.name;rememberSession();initChat();seen=serial=0;roomConfig=s.host?RuleConfig.load():E.normalizeConfig(null);
  if(s.cloud){showLobby();if(r.snapshot)receive(r.snapshot)}else if(s.host){restoreHost(saved);showLobby();publish()}else showLobby();
  notice('');tick()
 }catch(e){
  session=null;screen('connect');notice(e.message);
  if(e.status===403||e.status===404||e.unrecoverable){writeSaved(sessionStorage,ACTIVE,null);if(readSaved(localStorage,LAST)?.token===s.token)writeSaved(localStorage,LAST,null)}
 }finally{connecting=false;$('create').disabled=$('join').disabled=false;updateRejoin()}
}
async function forgetRoom(message){
 const s=session;await resetRoom();if(s){writeSaved(sessionStorage,ACTIVE,null);if(readSaved(localStorage,LAST)?.token===s.token)writeSaved(localStorage,LAST,null);if(s.host)writeSaved(localStorage,checkpointKey(s),null)}
 updateRejoin();notice(message)
}
$('rejoin').onclick=()=>resume(readSaved(localStorage,LAST));
$('create').onclick=()=>enter(true);$('join').onclick=()=>enter(false);
$('code').addEventListener('input',()=>{$('code').value=$('code').value.toUpperCase().replace(/[^A-Z2-9]/g,'')});
$('shareGame').onclick=$('share').onclick=async()=>{
 const url=new URL('/rooms.html',location.origin);
 url.searchParams.set('code',session.code);
 if(navigator.share&&matchMedia('(pointer: coarse)').matches){
  try{await navigator.share({title:'Join my Shithead room',url:url.href});return}
  catch(error){if(error.name==='AbortError')return}
 }
 try{await navigator.clipboard.writeText(url.href);notice('Invite link copied.')}
 catch{window.prompt('Copy invite link',url.href)}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(session.code);notice('Room code copied.')}catch{notice('Room code: '+session.code)}};
$('start').onclick=async()=>{
 if(session?.cloud){if(session.host&&!locked&&canDeal())cloudSend({type:'deal'});return}
 if(!session?.host||peers.size<1||locked)return;
 locked=true;$('start').disabled=true;try{await api('lock');await hostPoll();let i=1;for(const p of peers.values())p.index=i++;game=G.create([session.name,...Array.from(peers.values()).map(p=>p.name)],undefined,roomConfig);publish();notice('')}catch(e){locked=false;$('start').disabled=false;notice(e.message)}
}
async function leave(){
 if(!session)return;if(!state?.spectator&&['play','countdown'].includes(state?.phase)&&!confirm('Leave this round?'))return;
 const s=session;clearTimeout(pollTimer);clearTimeout(countdownTimer);if(pending){clearTimeout(pending.retry);clearTimeout(pending.timeout)}pending=null;
 let retained=!!state;if(s.cloud&&state?.spectator){try{retained=!!(await api('cloud-leave')).retained}catch{retained=true}}else try{if(s.cloud){if(!state)await api('cloud-leave')}else if(s.host)await api('close');else if(!state)await api('leave')}catch{}
 const activeGame=retained;
 if(!activeGame||s.host&&!s.cloud){if(readSaved(localStorage,LAST)?.token===s.token)writeSaved(localStorage,LAST,null);if(s.host)writeSaved(localStorage,checkpointKey(s),null)}
 await resetRoom();updateRejoin();notice('');
}
async function resetRoom(){
 clearTimeout(pollTimer);clearTimeout(countdownTimer);countdownTimer=null;if(pending){clearTimeout(pending.retry);clearTimeout(pending.timeout)}pending=null;
 TableUI.clearPickupMotion();if($('historyDialog').open)$('historyDialog').close();session=null;state=game=null;roomDeal=G.DEFAULT_DEAL;roomCapacity=G.MAX_PLAYERS;lobbyMembers=[];roomChat=[];hostPeer={index:0,ack:null};locked=false;seen=serial=0;selected=[];swap=null;lastLobby='';unread=false;lastChatId=null;pollErrors=0;relayDirty=false;
 writeSaved(sessionStorage,ACTIVE,null);
 for(const id of peers.keys())removePeer(id);guestPeer?.pc?.close();guestPeer=null;screen('connect');updateChatDot();refreshRoomList();
}
$('leave').onclick=$('exit').onclick=leave;
function sendAction(action){
 if(session?.cloud){if(state&&(!pending)&&(!state.spectator||action.type==='chat')&&(state.phase!=='countdown'||action.type==='chat'))cloudSend(action);return}
 if(!state||pending||state.phase==='countdown'&&action.type!=='chat')return;
 const opening=state.openingRank!=null&&action.type==='play',openingRelay=opening&&state.openingRelay;
 if(session.host&&!openingRelay){
  const ok=action.type==='chat'?addChat(0,action.text):G.action(game,0,action);
  if(!ok)notice('That move is no longer available.');else{notice('');publish()}return
 }
 const m={kind:'action',id:randomId(),rev:state.rev,rulesRev:state.rulesRev,playToken:state.playToken,opening,action};pending={id:m.id};const thisSession=session;
 const relay=()=>{if(session===thisSession&&pending?.id===m.id)api('command',{command:JSON.stringify(m)}).catch(e=>{notice(e.message)})};
 if(!openingRelay&&!session.host&&guestPeer?.dc?.readyState==='open'){try{guestPeer.dc.send(JSON.stringify(m));pending.retry=setTimeout(relay,2300)}catch{relay()}}else relay();
 pending.timeout=setTimeout(()=>{if(pending?.id===m.id){pending=null;notice('No response from host. Try again.');renderGame();renderDrawer()}},12000);
 renderGame();renderDrawer()
}
function card(c,{small=false,back=false,click,chosen=false,dim=false,burn=false}={}){
 const el=document.createElement(click?'button':'div');el.className=(back?'card-back':'card')+(small?' small':'')+(click?' selectable':'')+(chosen?' selected':'')+(dim?' dim':'')+(burn?' burn-ready':'');
 if(click){el.type='button';el.onclick=click;el.setAttribute('aria-pressed',String(chosen))}
 if(back){el.innerHTML='<span>♠</span>';el.setAttribute('aria-label','Face-down card');return el}
 el.dataset.cardId=c.id;el.setAttribute('aria-label',E.label(c.r)+c.s+(E.special(c.r,state?.config||roomConfig)?', '+E.special(c.r,state?.config||roomConfig):'')+(burn?', can burn pile':''));
 if(['♥','♦'].includes(c.s))el.classList.add('red');el.innerHTML='<span class="corner">'+E.label(c.r)+'<span>'+c.s+'</span></span><span class="suit">'+c.s+'</span><span class="corner bottom">'+E.label(c.r)+'<span>'+c.s+'</span></span>';return el
}
const canSelect=c=>state.canFailUp||state.options.some(ids=>ids.includes(c.id));
function select(c,zone){
 if(pending||!state)return;
 if(state.phase==='setup'){
  if(state.players[state.me].ready)return;
  if(swap&&swap.zone!==zone){const a={type:'swap',hand:zone==='hand'?c.id:swap.id,up:zone==='up'?c.id:swap.id};swap=null;sendAction(a)}else{swap=swap?.id===c.id?null:{zone,id:c.id};renderGame()}return
 }
 if(state.phase!=='play'||zone!==state.zone)return;
 if(selected.includes(c.id))selected=selected.filter(id=>id!==c.id);else{const pool=zone==='hand'?state.hand:state.players[state.me].up;const first=pool.find(x=>x.id===selected[0]);const next=first&&first.r!==c.r?[c.id]:[...selected,c.id];if(state.turn!==state.me&&state.openingRank==null&&!state.options.some(group=>next.every(id=>group.includes(id))))return;selected=next}renderGame()
}
function stacks(p,el,own){
 el.replaceChildren();
 const revealed=state.phase==='done'&&Array.isArray(p.revealedDown)?p.revealedDown:null;
 el.classList.toggle('round-revealed',!!revealed?.length);
 if(revealed?.length){
  // Separate the formerly stacked cards so no revealed rank is obscured.
  for(const c of [...p.up,...revealed]){const n=card(c,{small:true});if(revealed.includes(c))n.classList.add('revealed-down');el.append(n)}
  return;
 }
 for(let i=0;i<Math.max(p.up.length,p.downCount);i++){
 const s=document.createElement('div');s.className='table-stack'+(i<p.downCount?' has-back':'');
 if(i<p.downCount){const b=card(null,{small:true,back:true,click:own&&!pending&&state.canBlind?()=>sendAction({type:'blind',index:i}):null});b.dataset.blind=i;s.append(b)}
 if(p.up[i]){const c=p.up[i],active=own&&!pending&&(state.phase==='setup'&&!p.ready||state.phase==='play'&&state.zone==='up');s.append(card(c,{small:true,click:active?()=>select(c,'up'):null,chosen:selected.includes(c.id)||swap?.id===c.id,dim:active&&state.phase==='play'&&!canSelect(c),burn:active&&(state.burnIds||[]).includes(c.id)}))}
 el.append(s)}
 if(!el.children.length){const n=document.createElement('span');n.className='hand-empty';n.textContent='Cleared';el.append(n)}
}
function renderGame(){
 const s=state,p=s.players[s.me],spectating=!!s.spectator,others=(spectating?s.players.map((_,i)=>i):TableUI.clockwiseSeats(s.players.length,s.me)).map(i=>({...s.players[i],i}));
 const waiting=lobbyMembers.filter(m=>m.waiting);$('waitingNotice').hidden=!spectating&&!waiting.length;$('spectatorStatus').textContent=spectating?'Spectating · you’ll join the next round.':waiting.length+' waiting for the next round';
 $('waitingPlayers').replaceChildren();for(const m of waiting){const row=document.createElement('span');row.className='waiting-person';row.textContent=m.name;if(session.host){const remove=document.createElement('button');remove.textContent='×';remove.type='button';remove.setAttribute('aria-label','Remove '+m.name+' from next round');remove.disabled=!!pending;remove.onclick=()=>cloudSend({type:'kick',id:m.id});row.append(remove)}$('waitingPlayers').append(row)}
 $('localPlayer').hidden=spectating;$('opponents').classList.toggle('spectating',spectating);
 $('opponents').replaceChildren();$('opponents').classList.toggle('one',others.length===1);$('opponents').dataset.seats=others.length;$('opponents').classList.toggle('crowd',others.length>4);
 const crowdLayout=others.length===5?[[2,1],[1,1],[1,2],[1,3],[2,3]]:others.length===6?[[2,1],[1,1],[1,2],[1,3],[2,3],[2,2]]:others.length===7?[[2,1],[1,1],[1,2],[1,3],[1,4],[2,4],[2,3]]:others.length===8?[[2,1],[1,1],[1,2],[1,3],[1,4],[2,4],[2,3],[2,2]]:[[3,1],[2,1],[1,1],[1,2],[1,3],[1,4],[2,4],[3,4],[3,3]];
 $('directionMark').textContent=s.direction===-1?'↺':'↻';$('directionMark').title=s.direction===-1?'Anticlockwise (reverse rule)':'Clockwise';$('directionMark').setAttribute('aria-label',$('directionMark').title);
 for(const op of others){const seat=document.createElement('div');seat.dataset.playerIndex=op.i;if(!spectating&&others.length>4){const [row,col]=crowdLayout[others.indexOf(op)];seat.style.gridRow=row;seat.style.gridColumn=col}seat.className='opponent-seat'+(s.phase==='play'&&s.turn===op.i?' active':'')+(op.out?' out':'');const head=document.createElement('div');head.className='person';const av=document.createElement('span');av.className='avatar bot-avatar';av.textContent=op.name[0].toUpperCase();const info=document.createElement('div'),b=document.createElement('b'),sm=document.createElement('small');b.textContent=op.name;const summary=op.handCount+' in hand · '+op.total+' left';sm.textContent=op.out?'OUT':s.phase==='setup'&&op.ready?'READY':others.length>1?op.handCount+' hand · '+op.total+' left':summary;sm.title=op.out?'Out':summary;info.append(b,lossBadge(op.losses),sm);head.append(av,info);seat.append(head);const h=document.createElement('div');h.className='op-hand';for(let i=0;i<Math.min(9,op.handCount);i++)h.append(card(null,{back:true}));seat.append(h);const t=document.createElement('div');t.className='table-cards';t.setAttribute('role','group');t.setAttribute('aria-label',op.name+'’s table cards');stacks(op,t,false);seat.append(t);$('opponents').append(seat)}
 TableUI.updateStock(s.stock);$('burnCount').textContent=s.burned;$('burnPile').classList.toggle('active',s.burned>0);$('burnCards').replaceChildren(...(s.burnedCards||[]).map(c=>card(c)));$('pile').replaceChildren();if(s.pile.length)s.pile.forEach(c=>$('pile').append(card(c)));else $('pile').textContent='—';
 $('pileCount').textContent=s.pileCount+' IN PILE';
 if(spectating){
  $('myUp').replaceChildren();$('hand').replaceChildren();
  TableUI.rehidePickup();TableUI.update({spectator:true,phase:s.phase,countdownUntil:s.countdownUntil,openingRank:s.openingRank,turn:false,rule:s.constraint,otherName:s.players[s.turn]?.name||'Opponent',doneStatus:s.loser===null?'Stalemate':s.players[s.loser].name+' is the shithead'});
  renderDealSettings();return
 }
 $('myName').textContent=p.name+' · You';lossBadge(p.losses,$('myLosses'));$('myText').textContent=p.handCount+' in hand · '+p.total+' left';
 stacks(p,$('myUp'),true);$('hand').replaceChildren();$('hand').classList.toggle('many',s.hand.length>4);
 $('handLabel').textContent=s.zone==='up'&&s.phase==='play'?'FACE-UP PHASE':s.zone==='down'&&s.phase==='play'?'BLIND PHASE':'YOUR HAND';$('selectCount').textContent=selected.length?selected.length+' SELECTED':'';
 for(const c of s.hand)$('hand').append(card(c,{click:!pending&&!p.out&&(s.phase==='play'||s.phase==='setup'&&!p.ready)?()=>select(c,'hand'):null,chosen:selected.includes(c.id)||swap?.id===c.id,dim:s.phase==='play'&&!canSelect(c),burn:!pending&&s.zone==='hand'&&(s.burnIds||[]).includes(c.id)}));
 if(!s.hand.length){const e=document.createElement('span');e.className='hand-empty';e.textContent=p.out?'You’re out!':s.zone==='up'?(s.canFailUp?'No cards in hand':'Play your face-up cards.'):'Tap a face-down card.';$('hand').append(e)}
 const selectedValid=selected.length>0&&s.options.some((ids,i)=>selected.every(id=>ids.includes(id))&&selected.length>=s.minPlay[i]);
 const other=s.players[s.turn]?.name||'Opponent';
 TableUI.rehidePickup();TableUI.update({phase:s.phase,countdownUntil:s.countdownUntil,openingRank:s.openingRank,ready:p.ready,swap:!!swap,turn:s.turn===s.me,rule:s.constraint,valid:selectedValid,selection:selected.length,canPick:s.canPickup,canFailUp:s.canFailUp,pileCount:s.pileCount,canBlind:s.canBlind,canJump:s.options.length>0,pending:!!pending,otherName:other.length>17?other.slice(0,16)+'…':other,out:p.out,multiplayer:true,host:session.host,doneLabel:session.host?'New round':'Round over',doneStatus:s.loser===null?'Stalemate':s.loser===s.me?'You’re the shithead':s.players[s.loser].name+' is the shithead'});
 renderDealSettings();if(s.phase==='done'&&session.cloud&&session.host&&!canDeal())$('play').disabled=true;
}
$('play').onclick=()=>{if(!state||state.spectator||pending)return;switch($('play').dataset.action){
 case 'ready':swap=null;sendAction({type:'ready'});break;
 case 'again':if(session.cloud){if(session.host&&canDeal())cloudSend({type:'again'});break}if(session.host){const next=G.nextRound(game,undefined,roomConfig);if(next){game=next;publish()}}break;
 case 'pickup':sendAction({type:'pickup'});break;
 case 'failedUp':sendAction({type:'failedUp',ids:selected.slice(),...(selected.length===1?{id:selected[0]}:{})});break;
 case 'jump':if(state.phase==='play'&&state.openingRank==null&&state.turn!==state.me)TableUI.chooseJump(state.options,selected,ids=>{if(state?.phase==='play'&&state.openingRank==null&&state.turn!==state.me&&state.options.some((group,i)=>ids.every(id=>group.includes(id))&&ids.length>=state.minPlay[i]))sendAction({type:'play',ids})});break;
 case 'play':sendAction({type:'play',ids:selected.slice()});break;
}};
const draftDeal=()=>({decks:Number($('dealDecks').value),handSize:Number($('dealHand').value),tableSize:Number($('dealTable').value)});
function setDealForm(d){$('dealDecks').value=d.decks;$('dealHand').value=d.handSize;$('dealTable').value=d.tableSize;previewDeal()}
function previewDeal(){const d=draftDeal();$('dealPreview').textContent=dealDescription(d,memberCount());$('dealPreview').classList.toggle('invalid',G.dealStats(d,memberCount()).remaining<0)}
function openDeal(){if(!canConfigureDeal()||pending)return;setDealForm(roomDeal);$('dealDialog').showModal()}
$('dealMenu').onclick=$('lobbyDeal').onclick=$('roundDeal').onclick=openDeal;
$('dealClose').onclick=()=>$('dealDialog').close();$('dealReset').onclick=()=>setDealForm(G.DEFAULT_DEAL);$('dealForm').oninput=previewDeal;
$('dealForm').onsubmit=e=>{e.preventDefault();if(canConfigureDeal()&&!pending&&G.validDeal(draftDeal())){$('dealDialog').close();cloudSend({type:'configureDeal',deal:draftDeal()})}};
const roomRules=RuleConfig.wire({
 get:()=>state&&['play','countdown'].includes(state.phase)?state.config:roomConfig,
 canEdit:canConfigureRoom,
 onSave:c=>{if(!canConfigureRoom())return;if(session.cloud){cloudSend({type:'configure',config:c});return}roomConfig=c;if(game?.phase==='setup')G.configure(game,c);publish()}
});
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>$(b.dataset.close).close();
$('soloLink').onclick=async e=>{if(!session)return;e.preventDefault();await leave();if(!session)location.href='/solo.html'};
TableUI.wireMenu();
function renderDrawer(){
 updateChatDot();if(!$('historyDialog').open||!state)return;
 const log=$('logList');log.replaceChildren();for(const s of [...state.events].reverse()){log.append(TableUI.logEntry(s))}if(!state.events.length)log.textContent='The round hasn’t started.';
 const chat=$('chatList'),newest=roomChat.at(-1)?.id||null;
 if(chat.dataset.rendered!==String(newest)||!chat.children.length){
  chat.replaceChildren();for(const m of roomChat){const e=document.createElement('div');e.className='chat-message'+(ownChat(m,state)?' own':'');const n=document.createElement('b');n.textContent=m.name;const t=document.createElement('div');t.textContent=m.text;e.append(n,t);chat.append(e)}
  if(!roomChat.length){const e=document.createElement('p');e.className='chat-empty';e.textContent='Say something to the room.';chat.append(e)}
  chat.dataset.rendered=String(newest);chat.scrollTop=chat.scrollHeight;
 }
 $('chatSend').disabled=!!pending;
}
function drawerTab(chat){
 $('activityTab').setAttribute('aria-pressed',String(!chat));$('chatTab').setAttribute('aria-pressed',String(chat));$('logList').hidden=chat;$('chatPanel').hidden=!chat;renderDrawer();if(chat)$('chatList').scrollTop=$('chatList').scrollHeight;
}
$('activityTab').onclick=()=>drawerTab(false);$('chatTab').onclick=()=>drawerTab(true);
$('chatForm').onsubmit=e=>{e.preventDefault();const text=$('chatText').value.trim();if(!text||pending||!state)return;$('chatText').value='';sendAction({type:'chat',text})};
$('historyDialog').addEventListener('close',()=>{$('chatText').blur();updateChatDot()});
TableUI.wireDrawer('historyDialog','history',renderDrawer);
$('closeHistory').onclick=()=>$('historyDialog').close();
function capture(){const m=new Map();m.blind=new Map();for(const el of document.querySelectorAll('#myUp [data-blind],#opponents [data-blind]')){const seat=el.closest('[data-player-index]');m.blind.set((seat?seat.dataset.playerIndex:state.me)+':'+el.dataset.blind,el.getBoundingClientRect())}for(const el of document.querySelectorAll('#hand [data-card-id],#myUp [data-card-id],#opponents [data-card-id]'))m.set(el.dataset.cardId,el.getBoundingClientRect());m.pileRect=$('pile').getBoundingClientRect();return m}
function ghost(c,r){const e=card(c);e.classList.add('motion-card');e.setAttribute('aria-hidden','true');Object.assign(e.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',zIndex:90});document.body.append(e);return e}
function animateMove(old,rects,m){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const blindOrigin=m.blindIndex==null?null:rects.blind.get(m.player+':'+m.blindIndex);
 if(m.kind==='pickup'){
  const mine=m.player===state.me,destination=mine?$('hand'):document.querySelector('[data-player-index="'+m.player+'"] .op-hand');
  if(!destination)return;
  const prior=old.players[m.player],oldIds=new Set(old.hand.map(c=>c.id));
  const hide=mine?[...destination.querySelectorAll('[data-card-id]')].filter(e=>!oldIds.has(e.dataset.cardId)):[...destination.children].slice(Math.min(prior.handCount,9));
  const delay=blindOrigin&&mine?TableUI.blindFlip({c:m.extra?.[0],origin:blindOrigin,makeCard:c=>card(c),makeBack:()=>card(null,{back:true})}):0;
  TableUI.pickupMotion({move:{...m,cards:m.cards||old.pile,count:m.count||old.pileCount},origin:rects.pileRect,destination:destination.getBoundingClientRect(),extraOrigins:rects,blindOrigin,delay,makeCard:c=>card(c),makeBack:()=>card(null,{back:true}),mine,hide});return;
 }
 if(!m.cards)return;
 const r=$('pile').getBoundingClientRect(),mine=m.player===state.me,delay=blindOrigin?TableUI.blindFlip({c:m.cards[0],origin:blindOrigin,makeCard:c=>card(c),makeBack:()=>card(null,{back:true})}):0;let time=delay;
 if(mine||blindOrigin){for(let i=0;i<m.cards.length;i++){const c=m.cards[i],o=blindOrigin||rects.get(c.id);if(!o)continue;const e=ghost(c,o);if(delay)e.style.opacity=0;const target=Array.from($('pile').children).find(x=>x.dataset.cardId===c.id);if(target)target.style.visibility='hidden';const a=e.animate([{transform:'translate(0,0)'},{transform:'translate('+(r.left-o.left)+'px,'+(r.top-o.top)+'px) scale('+r.width/o.width+','+r.height/o.height+')'}],{duration:230,delay:delay+i*20,fill:delay?'forwards':'both',easing:'cubic-bezier(.2,.72,.25,1)'});a.onfinish=()=>{e.remove();if(target)target.style.visibility=''};time=delay+230+i*20}}
 if(m.kind==='burn')setTimeout(()=>{const b=$('burnPile').getBoundingClientRect();for(const c of m.burned){const e=ghost(c,r);const a=e.animate([{transform:'scale(1)',opacity:1},{transform:'translate('+(b.left-r.left)+'px,'+(b.top-r.top)+'px) scale(.35)',opacity:0}],{duration:245,fill:'both',easing:'ease-in-out'});a.onfinish=()=>e.remove()}$('burnPile').classList.remove('burn-flash');void $('burnPile').offsetWidth;$('burnPile').classList.add('burn-flash')},time)
}
const params=new URLSearchParams(location.search);if(params.get('mode')==='phone'||window.__legacyFixture)$('capacityLabel').textContent='2–5 players (phone-hosted)';
const invite=(params.get('code')||'').trim().toUpperCase();
const validCode=value=>/^[A-Z2-9]{6}$/.test(value);
updateRejoin();
const active=readSaved(sessionStorage,ACTIVE);
if(validSession(active)&&(!params.has('code')||invite===active.code)){
 resume(active);
}else if(params.has('code')){
 $('createFields').before($('joinFields'));
 $('joinFields').prepend($('playerName'));
 if(validCode(invite)){
  $('code').value=invite;
  $('name').focus();
 }else{
  notice('Invalid invite. Enter a six-character room code using A–Z and 2–9.');
 }
}
window.addEventListener('online',()=>{
 const saved=readSaved(sessionStorage,ACTIVE);
 if(!session&&validSession(saved)&&(!params.has('code')||invite===saved.code))resume(saved);
});
visibilityUI();refreshRoomList();setInterval(()=>{if(!session&&!connecting)refreshRoomList()},15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!session)refreshRoomList()});
