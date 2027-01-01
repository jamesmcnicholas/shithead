// Server-owned online rooms. A revision-checked SQL update is the commit point;
// every caller can safely reach a different Worker isolate.
const CE=globalThis.Shithead, CG=globalThis.RoomGame;
const cloudTTL=24*60*60*1000, directoryTTL=2*60*1000;
const cloudCodePattern=/^[A-Z2-9]{6}$/;
const cloudSeat=(n,host=false)=>({id:token(),key:token(),name:name(n),host,acks:[]});
function cloudLobby(s){return s.members.map((p,i)=>({id:p.id,name:p.name,host:p.host,direct:false,losses:s.game?.players[i]?.losses||0,waiting:!!s.game&&i>=s.game.players.length}))}
function cloudView(s,index,seq){
 const v=s.game?CG.view(s.game,index<s.game.players.length?index:null):null;
 if(v){v.roundId=s.roundId;v.openingRelay=false;v.memberId=s.members[index].id}
 return {kind:'state',seq,view:v,lobby:cloudLobby(s),publicRoom:s.publicRoom===true,config:s.config,deal:s.deal||CG.DEFAULT_DEAL,capacity:CG.MAX_PLAYERS,chat:s.chat,ack:null}
}
function cloudResponse(s,index,seq,extra={}){return reply({...extra,snapshot:cloudView(s,index,seq)})}
async function cloudLoad(db,c){return db.prepare('SELECT cloud_state,cloud_rev,created,cloud_listed_at FROM rooms WHERE code=? AND cloud_state IS NOT NULL AND created>?').bind(c,now()-cloudTTL).first()}
async function cloudCommit(db,c,rev,s){const r=await db.prepare('UPDATE rooms SET cloud_state=?,cloud_rev=cloud_rev+1,created=?,locked=?,cloud_public=?,cloud_count=?,cloud_listed_at=? WHERE code=? AND cloud_rev=? AND cloud_state IS NOT NULL').bind(JSON.stringify(s),now(),s.game?1:0,s.publicRoom===true?1:0,s.members.length,s.publicRoom===true&&!s.game?now():0,c,rev).run();return !!r.meta.changes}
function cloudBegin(s){if(s.game?.phase==='countdown'&&CG.begin(s.game))return true;return false}
function cloudApply(s,i,m){
 const p=s.members[i],a=m?.action;
 if(!a||typeof a.type!=='string'||typeof m.id!=='string'||!m.id||m.id.length>100)return false;
 if(p.acks.includes(m.id))return 'duplicate';
 const g=s.game;
 if(a.type==='visibility'){
  if(!p.host||g||typeof a.publicRoom!=='boolean')return false;s.publicRoom=a.publicRoom;
 }else if(a.type==='configure'){
  if(!p.host||g&&!['setup','done'].includes(g.phase)||g&&m.roundId!==s.roundId)return false;
  const config=CE.normalizeConfig(a.config);s.config=config;if(g?.phase==='setup')CG.configure(g,config);
 }else if(a.type==='configureDeal'){
   if(!p.host||g&&g.phase!=='done'||g&&m.roundId!==s.roundId||!CG.validDeal(a.deal))return false;
   s.deal={decks:a.deal.decks,handSize:a.deal.handSize,tableSize:a.deal.tableSize};
  }else if(a.type==='deal'){
  if(!p.host||g||!CG.fitsDeal(s.deal||CG.DEFAULT_DEAL,s.members.length))return false;
  s.roundId=token();s.game=CG.create(s.members.map(p=>p.name),undefined,s.config,[],s.deal||CG.DEFAULT_DEAL);
 }else if(a.type==='again'){
  if(!p.host||g?.phase!=='done'||m.roundId!==s.roundId||!CG.fitsDeal(s.deal||CG.dealOf(g),s.members.length))return false;
  s.game=CG.create(s.members.map(p=>p.name),undefined,s.config,s.members.map((p,j)=>g.players[j]?.losses||0),s.deal||CG.dealOf(g));s.roundId=token();
 }else if(a.type==='chat'){
  if(!g||m.roundId!==s.roundId)return false;
  const text=String(a.text||'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,240);
  if(!text)return false;
  s.chat.push({name:p.name,text,id:token(),player:i,memberId:p.id});if(s.chat.length>40)s.chat.shift();
 }else if(a.type==='kick'){
  if(!p.host||g&&m.roundId!==s.roundId)return false;
  const j=s.members.findIndex(x=>x.id===a.id&&!x.host);if(j<0||g&&j<g.players.length)return false;s.members.splice(j,1);
 }else{
  if(!g||i>=g.players.length||m.roundId!==s.roundId||!['ready','swap','play','pickup','failedUp','blind'].includes(a.type))return false;
  if(!CG.remoteAction(g,i,m))return false;
  // Keep bounded room state even in pathological games.
  if(g.phase==='play'&&g.moves>=2000){g.phase='done';g.loser=null;g.last='Stalemate. Round move limit reached.';g.events.push(g.last);g.lastMove=null;g.rev++}
 }
 p.acks.push(m.id);if(p.acks.length>64)p.acks.shift();
 if(s.game?.phase==='done')s.game.seen={};
 return true
}
async function cloudApi(db,op,b){
 if(op==='cloud-list'){
  // Only the explicitly listed, currently open public rooms. Never select tokens,
  // snapshots, private codes, or chat from the room record.
  const rows=await db.prepare('SELECT code,name,cloud_count FROM rooms WHERE cloud_public=1 AND locked=0 AND cloud_count BETWEEN 1 AND ? AND cloud_listed_at>? AND cloud_state IS NOT NULL ORDER BY cloud_listed_at DESC LIMIT 30').bind(CG.MAX_PLAYERS-1,now()-directoryTTL).all();
  return reply({rooms:rows.results.map(r=>({code:r.code,hostName:r.name,players:r.cloud_count,capacity:CG.MAX_PLAYERS}))})
 }
 if(op==='cloud-create'){
  await db.prepare('DELETE FROM rooms WHERE cloud_state IS NOT NULL AND created<?').bind(now()-cloudTTL).run();
  for(let i=0;i<5;i++){
   const c=code(),p=cloudSeat(b.name,true),s={members:[p],config:CE.normalizeConfig(b.config),deal:{...CG.DEFAULT_DEAL},game:null,roundId:null,chat:[],publicRoom:b.publicRoom===true};
   const q=await db.prepare('INSERT OR IGNORE INTO rooms(code,host,name,created,cloud_state,cloud_rev,cloud_public,cloud_count,cloud_listed_at) VALUES(?,?,?,?,?,1,?,1,?)').bind(c,p.key,p.name,now(),JSON.stringify(s),s.publicRoom?1:0,s.publicRoom?now():0).run();
   if(q.meta.changes)return cloudResponse(s,0,1,{code:c,token:p.key,host:true,name:p.name})
  }
  return error('Try creating again',503)
 }
 const c=String(b.code||'').toUpperCase();if(!cloudCodePattern.test(c))return error('Enter a six-character room code');
 for(let attempt=0;attempt<12;attempt++){
  const row=await cloudLoad(db,c);if(!row)return error('Online room not found or expired',404);
  const s=JSON.parse(row.cloud_state),rev=row.cloud_rev;
  if(op==='cloud-join'){
   if(b.fromList===true&&s.publicRoom!==true)return error('Room is now private. Use an invitation code.',403);
   if(s.game&&s.publicRoom===true)return error('Round already started',409);if(s.members.length>=CG.MAX_PLAYERS)return error('Room full',409);
   const p=cloudSeat(b.name);s.members.push(p);
   if(await cloudCommit(db,c,rev,s))return cloudResponse(s,s.members.length-1,rev+1,{code:c,token:p.key,host:false,name:p.name});
   continue
  }
  const i=s.members.findIndex(p=>p.key===b.token);
  if(i<0)return error('Not a member of this room',403);
  let changed=cloudBegin(s);
  if(op==='cloud-poll'||op==='cloud-resume'){
   if(changed&&!await cloudCommit(db,c,rev,s))continue;
   if(!s.game&&s.publicRoom===true&&s.members[i].host&&row.cloud_listed_at<now()-30000){
    await db.prepare('UPDATE rooms SET cloud_listed_at=? WHERE code=? AND cloud_public=1 AND locked=0 AND cloud_listed_at<?').bind(now(),c,now()-30000).run()
   }
   if(op==='cloud-poll'&&!changed&&b.after===rev)return reply({unchanged:true});
   return cloudResponse(s,i,rev+(changed?1:0),{host:s.members[i].host,name:s.members[i].name,locked:!!s.game})
  }
  if(op==='cloud-leave'){
   // Once dealt, any player can leave the page and resume the same seat.
   if(s.game&&i<s.game.players.length)return reply({ok:true,retained:true});
   if(s.members[i].host){const q=await db.prepare('DELETE FROM rooms WHERE code=? AND cloud_rev=? AND cloud_state IS NOT NULL').bind(c,rev).run();if(q.meta.changes)return reply({ok:true});continue}
   s.members.splice(i,1);if(await cloudCommit(db,c,rev,s))return reply({ok:true});continue
  }
  if(op!=='cloud-action')return error('Unknown operation',404);
  const m=b.command;
  if(!m||JSON.stringify(m).length>4000)return error('Invalid action');
  const valid=cloudApply(s,i,m);
  if(!valid){
   if(changed&&!await cloudCommit(db,c,rev,s))continue;
   return error('That move is no longer available',409)
  }
  if(valid==='duplicate'){
   if(changed&&!await cloudCommit(db,c,rev,s))continue;
   return cloudResponse(s,i,rev+(changed?1:0))
  }
  if(await cloudCommit(db,c,rev,s))return cloudResponse(s,i,rev+1);
 }
 return error('Room is busy. Try again.',409)
}
