const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const E=require('./engine.js');
const PORT=process.env.PORT||3000,rooms=new Map(),MAX_ROOMS=200;
const FILES={'/':['index.html','text/html'],'/engine.js':['engine.js','text/javascript'],'/client.js':['client.js','text/javascript']};

const server=http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url==='/health'){res.writeHead(200,{'content-type':'text/plain'});return res.end('perang-mahkota-ok')}
  const f=FILES[url];
  if(!f){res.writeHead(404);return res.end('Tidak ditemukan')}
  res.writeHead(200,{'content-type':f[1]+';charset=utf-8','cache-control':'no-cache'});
  fs.createReadStream(path.join(__dirname,f[0])).pipe(res);
});
const wss=new WebSocketServer({server,maxPayload:1024});

const send=(ws,m)=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(m))};
const clean=s=>String(s||'').replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,12)||'Pemain';
function newCode(){let c;do c=Array.from({length:4},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join('');while(rooms.has(c));return c}
const hostSeat=r=>r.seats.findIndex(s=>s&&s.ws);
function lobby(r){
  const host=hostSeat(r);
  r.seats.forEach((s,i)=>s&&send(s.ws,{t:'lobby',code:r.code,you:i,host,token:s.token,players:r.seats.map(p=>p&&p.name),playing:!!r.S&&!r.S.over}));
}
function snapshot(r){
  const S=r.S,f=v=>Math.round(v*10)/10;
  return{t:'state',time:f(S.t),over:S.over,win:S.win,names:r.names,
    T:S.T.map(t=>[t.x,t.y,t.type,t.o,f(t.n),t.links,t.shot&&S.t-t.shot.at<.2?[f(t.shot.x),f(t.shot.y)]:0]),
    U:S.U.map(u=>[u.o,u.from,u.to,f(u.p)])};
}
function start(r,total,lv){
  // Kursi dirapatkan supaya manusia menempati posisi 0..k-1, sisanya bot.
  const people=r.seats.filter(s=>s&&s.ws);
  const n=Math.max(total,people.length,3);
  r.seats=Array.from({length:6},(_,i)=>people[i]||null);
  people.forEach((p,i)=>p.ws.seat=i);
  r.names=Array.from({length:n},(_,i)=>people[i]?people[i].name:'Bot '+(i-people.length+1));
  r.S=E.newGame(n,lv,Array.from({length:n},(_,i)=>!people[i]));
  lobby(r);
}
function enter(ws,r,seat){ws.room=r;ws.seat=seat;r.seats[seat].ws=ws;r.emptyAt=0;if(r.S&&seat<r.S.n)r.S.bots[seat]=false;lobby(r);if(r.S)send(ws,snapshot(r))}
function leave(ws){
  const r=ws.room;if(!r)return;ws.room=null;
  const s=r.seats[ws.seat];if(!s||s.ws!==ws)return;
  s.ws=null;
  if(r.S&&!r.S.over)r.S.bots[ws.seat]=true;   // bot mengambil alih sampai pemain kembali
  else r.seats[ws.seat]=null;
  if(hostSeat(r)<0)r.emptyAt=Date.now();
  lobby(r);
}
const seatFor=name=>({name,token:crypto.randomBytes(12).toString('hex'),ws:null});

wss.on('connection',ws=>{
  ws.alive=true;ws.count=0;ws.on('pong',()=>ws.alive=true);
  ws.on('error',()=>{});ws.on('close',()=>leave(ws));
  ws.on('message',raw=>{
    if(++ws.count>80)return;                      // batas 80 pesan per detik
    let m;try{m=JSON.parse(raw)}catch{return}
    if(!m||typeof m!=='object')return;
    const r=ws.room;
    if(m.t==='create'){
      leave(ws);
      if(rooms.size>=MAX_ROOMS)return send(ws,{t:'error',msg:'Server penuh, coba lagi nanti.'});
      const room={code:newCode(),seats:Array(6).fill(null),S:null,names:[],emptyAt:0};
      room.seats[0]=seatFor(clean(m.name));rooms.set(room.code,room);enter(ws,room,0);
    }else if(m.t==='join'){
      leave(ws);
      const room=rooms.get(String(m.code||'').toUpperCase());
      if(!room)return send(ws,{t:'error',msg:'Room tidak ditemukan.'});
      const back=room.seats.findIndex(s=>s&&!s.ws&&s.token===m.token);
      if(back>=0)return enter(ws,room,back);
      if(room.S&&!room.S.over)return send(ws,{t:'error',msg:'Pertandingan sedang berjalan.'});
      const free=room.seats.findIndex(s=>!s||!s.ws);
      if(free<0)return send(ws,{t:'error',msg:'Room penuh (maks. 6).'});
      room.S=null;room.seats[free]=seatFor(clean(m.name));enter(ws,room,free);
    }else if(!r)return;
    else if(m.t==='start'){
      if(ws.seat!==hostSeat(r)||(r.S&&!r.S.over))return;
      start(r,[3,4,5,6].includes(m.n)?m.n:4,[0,1,2].includes(m.lv)?m.lv:1);
    }else if(m.t==='link'||m.t==='cut'){
      const S=r.S;if(!S||S.over)return;
      const ok=i=>Number.isInteger(i)&&i>=0&&i<S.T.length;
      if(!ok(m.a)||!ok(m.b)||m.a===m.b||S.T[m.a].o!==ws.seat)return;
      if(m.t==='link')E.link(S,m.a,m.b);
      else S.T[m.a].links=S.T[m.a].links.filter(j=>j!==m.b);
    }else if(m.t==='leave')leave(ws);
  });
});

let last=Date.now(),tick=0;
const loop=setInterval(()=>{
  const now=Date.now(),dt=Math.min(.1,(now-last)/1000);last=now;tick++;
  for(const r of rooms.values()){
    if(r.emptyAt&&now-r.emptyAt>60000){rooms.delete(r.code);continue}
    if(!r.S||r.S.over||hostSeat(r)<0)continue;   // jeda bila tak ada pemain terhubung
    E.update(r.S,dt);
    if(tick%2===0||r.S.over){const m=snapshot(r);r.seats.forEach(s=>s&&send(s.ws,m))}
  }
},50);
const beat=setInterval(()=>wss.clients.forEach(ws=>{if(!ws.alive)return ws.terminate();ws.alive=false;ws.ping()}),15000);
setInterval(()=>wss.clients.forEach(ws=>ws.count=0),1000).unref();
server.listen(PORT,()=>console.log('Perang Mahkota di http://localhost:'+PORT));
