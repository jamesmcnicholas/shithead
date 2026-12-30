const H={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const reply=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:H});
const error=(s,status=400)=>reply({error:s},status);
const token=()=>crypto.randomUUID().replaceAll('-','');
const now=()=>Date.now(),ttl=3*60*60*1000;
const name=x=>String(x||'Player').trim().slice(0,20)||'Player';
const code=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),v=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[v%32]).join('');
const bounded=(x,n=30000)=>typeof x==='string'&&x.length<=n;
async function api(req,env){
 if(req.method!=='POST')return error('POST required',405);
 const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return error('Origin denied',403);
 if(Number(req.headers.get('content-length')||0)>180000)return error('Message too large',413);
 let b;try{const t=await req.text();if(t.length>180000)return error('Message too large',413);b=JSON.parse(t)}catch{return error('Invalid request')}
 if(!b||typeof b!=='object')return error('Invalid request');
 const db=env.DB,op=new URL(req.url).pathname.split('/').pop();
 if(op.startsWith('cloud-'))return cloudApi(db,op,b);
 if(op==='create'){
  const cutoff=now()-ttl;
  await db.batch([db.prepare('DELETE FROM seats WHERE room IN (SELECT code FROM rooms WHERE cloud_state IS NULL AND created<?)').bind(cutoff),db.prepare('DELETE FROM rooms WHERE cloud_state IS NULL AND created<?').bind(cutoff)]);
  for(let i=0;i<5;i++){const c=code(),host=token();const q=await db.prepare('INSERT OR IGNORE INTO rooms(code,host,name,created) VALUES(?,?,?,?)').bind(c,host,name(b.name),now()).run();if(q.meta.changes)return reply({code:c,token:host})}
  return error('Try creating again',503);
 }
 const c=String(b.code||'').toUpperCase();if(!/^[A-Z2-9]{6}$/.test(c))return error('Enter a six-character room code');
 const room=await db.prepare('SELECT * FROM rooms WHERE code=? AND created>?').bind(c,now()-ttl).first();
 if(!room)return error('Room not found or expired',404);
 if(room.cloud_state!==null)return error('This online room requires the latest game version. Refresh and try again.',409);
 if(op==='join'){
  if(room.locked)return error('Round already started',409);
  const id=token();
  const r=await db.prepare('INSERT INTO seats(room,id,name,updated) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM seats WHERE room=?)<4 AND (SELECT locked FROM rooms WHERE code=?)=0').bind(c,id,name(b.name),now(),c,c).run();
  if(!r.meta.changes)return error('Room full or started',409);
  return reply({code:c,token:id,hostName:room.name});
 }
 const host=b.token===room.host,seat=host?null:await db.prepare('SELECT * FROM seats WHERE room=? AND id=?').bind(c,String(b.token||'')).first();
 if(!host&&!seat)return error('Not a member of this room',403);
 if(op==='resume'){
  if(!host)await db.prepare('UPDATE seats SET offer=NULL,answer=NULL,updated=? WHERE room=? AND id=?').bind(now(),c,seat.id).run();
  return reply({ok:true,locked:!!room.locked,name:host?room.name:seat.name,host})
 }
 if(op==='hostpoll'&&host){
  const r=await db.prepare('SELECT id,name,offer,answer,command,command_order,updated,rowid AS order_id,0 AS is_host FROM seats WHERE room=? UNION ALL SELECT host,name,NULL,NULL,host_command,host_command_order,created,-1,1 FROM rooms WHERE code=? ORDER BY order_id').bind(c,c).all();const h=r.results.find(x=>x.is_host);return reply({seats:r.results.filter(x=>!x.is_host),locked:!!room.locked,host_command:h?.command,host_command_order:h?.command_order})
 }
 if(op==='poll'&&!host){await db.prepare('UPDATE seats SET updated=? WHERE room=? AND id=?').bind(now(),c,seat.id).run();return reply({offer:seat.offer,snapshot:seat.snapshot,locked:!!room.locked})}
 if(op==='offer'&&host&&bounded(b.offer,20000)){await db.prepare('UPDATE seats SET offer=?,answer=NULL WHERE room=? AND id=?').bind(b.offer,c,String(b.id||'')).run();return reply({ok:true})}
 if(op==='answer'&&!host&&bounded(b.answer,20000)){if(b.offer!==undefined&&b.offer!==seat.offer)return error('Direct offer changed',409);await db.prepare('UPDATE seats SET answer=? WHERE room=? AND id=?').bind(b.answer,c,seat.id).run();return reply({ok:true})}
 if(op==='command'&&bounded(b.command,2000)){
  if(host)await db.prepare('UPDATE rooms SET host_command=?,host_command_order=MAX(host_command_order,(SELECT COALESCE(MAX(command_order),0) FROM seats WHERE room=?))+1 WHERE code=?').bind(b.command,c,c).run();
  else await db.prepare('UPDATE seats SET command=?,updated=?,command_order=MAX((SELECT COALESCE(MAX(command_order),0) FROM seats WHERE room=?),(SELECT host_command_order FROM rooms WHERE code=?))+1 WHERE room=? AND id=?').bind(b.command,now(),c,c,c,seat.id).run();
  return reply({ok:true})
 }
 if(op==='publish'&&host&&Array.isArray(b.states)&&b.states.length<=4&&b.states.every(x=>bounded(x.snapshot,30000))){
  if(b.states.length)await db.batch(b.states.map(x=>db.prepare('UPDATE seats SET snapshot=? WHERE room=? AND id=?').bind(x.snapshot,c,String(x.id||''))));return reply({ok:true})
 }
 if(op==='lock'&&host){await db.prepare('UPDATE rooms SET locked=1 WHERE code=?').bind(c).run();return reply({ok:true})}
 if(op==='kick'&&host&&!room.locked){await db.prepare('DELETE FROM seats WHERE room=? AND id=?').bind(c,String(b.id||'')).run();return reply({ok:true})}
 if(op==='leave'&&!host&&!room.locked){await db.prepare('DELETE FROM seats WHERE room=? AND id=?').bind(c,seat.id).run();return reply({ok:true})}
 if(op==='close'&&host){await db.batch([db.prepare('DELETE FROM seats WHERE room=?').bind(c),db.prepare('DELETE FROM rooms WHERE code=?').bind(c)]);return reply({ok:true})}
 return error('Unknown operation',404)
}
export default {async fetch(req,env){
 const p=new URL(req.url).pathname;
 if(p.startsWith('/api/')){try{return await api(req,env)}catch(e){console.error('room API error',e?.message);return error('Room service unavailable. Try again.',503)}}
 if(req.method!=='GET'&&req.method!=='HEAD')return error('Not found',404);
 const a=ASSETS[p];if(typeof a!=='string')return new Response('Not found',{status:404});
 const type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.webmanifest')?'application/manifest+json':'text/html';
 return new Response(req.method==='HEAD'?null:a,{headers:{'content-type':type+'; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'}})
}};
