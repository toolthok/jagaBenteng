// Koneksi tanpa server: HP pembuat room menjadi "server", teman tersambung lewat WebRTC (PeerJS).
// createSocket() meniru WebSocket sehingga client.js tidak perlu tahu bedanya.
(function(){
const PREFIX='perang-mahkota-v1-';
const clean=s=>String(s||'').replace(/[\u0000-\u001f<>]/g,'').trim().slice(0,12)||'Pemain';
const rand=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v%256);
const newCode=()=>rand(4).map(v=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[v%24]).join('');
const newPeer=id=>new Peer(id,window.PEER_OPTS||{});

function hostRoom(sock,name){
  let peer,code,S=null,names=[],seats=Array(6).fill(null),timer,last=Date.now(),acc=0,closed=false,wake=null;
  const deliver=(c,m)=>{
    if(!c)return;
    const text=JSON.stringify(m);
    if(c.local)setTimeout(()=>!closed&&sock.onmessage({data:text}));
    else if(c.open)c.send(text);
  };
  const lobby=()=>seats.forEach((s,i)=>s&&deliver(s.c,{t:'lobby',code,you:i,host:0,token:s.token,players:seats.map(p=>p&&p.name),playing:!!S&&!S.over}));
  const snapshot=()=>{const f=v=>Math.round(v*10)/10;
    return{t:'state',time:f(S.t),over:S.over,win:S.win,names,
      T:S.T.map(t=>[t.x,t.y,t.type,t.o,f(t.n),t.links,t.shot&&S.t-t.shot.at<.2?[f(t.shot.x),f(t.shot.y)]:0]),
      U:S.U.map(u=>[u.o,u.from,u.to,f(u.p)])}};
  const broadcast=m=>seats.forEach(s=>s&&deliver(s.c,m));
  function start(total,lv){
    const people=seats.filter(s=>s&&s.c);
    const n=Math.max(total,people.length,3);
    seats=Array.from({length:6},(_,i)=>people[i]||null);
    people.forEach((p,i)=>p.c.seat=i);
    names=Array.from({length:n},(_,i)=>people[i]?people[i].name:'Bot '+(i-people.length+1));
    S=E.newGame(n,lv,Array.from({length:n},(_,i)=>!people[i]));
    lobby();broadcast(snapshot());
  }
  function seatIn(c,i){c.seat=i;seats[i].c=c;if(S&&i<S.n)S.bots[i]=false;lobby();if(S)deliver(c,snapshot())}
  function drop(c){
    const s=seats[c.seat];if(!s||s.c!==c)return;
    s.c=null;
    if(S&&!S.over)S.bots[c.seat]=true;else seats[c.seat]=null;
    lobby();
  }
  function reject(c,msg){deliver(c,{t:'error',msg});setTimeout(()=>c.close&&c.close(),500)}
  function handle(c,m){
    if(!m||typeof m!=='object')return;
    if(m.t==='join'){
      if(c.seat!==undefined)return;
      const back=seats.findIndex(s=>s&&s.token===m.token&&s.c!==c&&c.seat!==0);
      if(back>0){const old=seats[back].c;seats[back].c=null;old&&old.close&&old.close();return seatIn(c,back)}
      if(S&&!S.over)return reject(c,'Pertandingan sedang berjalan.');
      const free=seats.findIndex(s=>!s||!s.c);
      if(free<0)return reject(c,'Room penuh (maks. 6).');
      S=null;seats[free]={name:clean(m.name),token:rand(12).join('-'),c:null};seatIn(c,free);
    }else if(c.seat===undefined||!seats[c.seat]||seats[c.seat].c!==c)return;
    else if(m.t==='start'){
      if(c.seat!==0||(S&&!S.over))return;
      start([3,4,5,6].includes(m.n)?m.n:4,[0,1,2].includes(m.lv)?m.lv:1);
    }else if(m.t==='link'||m.t==='cut'){
      if(!S||S.over)return;
      const ok=i=>Number.isInteger(i)&&i>=0&&i<S.T.length;
      if(!ok(m.a)||!ok(m.b)||m.a===m.b||S.T[m.a].o!==c.seat)return;
      if(m.t==='link')E.link(S,m.a,m.b);
      else S.T[m.a].links=S.T[m.a].links.filter(j=>j!==m.b);
    }else if(m.t==='leave'){drop(c);c.seat=undefined}
  }
  const local={local:true};
  let tries=0;
  function open(){
    code=newCode();peer=newPeer(PREFIX+code);
    peer.on('open',()=>{
      if(seats[0])return;                       // tersambung ulang ke server perantara
      seats[0]={name:clean(name),token:'host',c:null};
      sock.readyState=1;sock.onopen();seatIn(local,0);
    });
    peer.on('connection',c=>{
      let count=0,since=Date.now();
      c.seen=Date.now();
      c.on('data',raw=>{
        const now=Date.now();c.seen=now;
        if(now-since>1000){since=now;count=0}
        if(++count>80||typeof raw!=='string'||raw.length>1024)return;
        let m;try{m=JSON.parse(raw)}catch{return}
        if(m&&m.t==='ping')return deliver(c,{t:'pong'});
        handle(c,m);
      });
      c.on('close',()=>drop(c));c.on('error',()=>drop(c));
    });
    peer.on('disconnected',()=>setTimeout(()=>{if(!closed&&!peer.destroyed)peer.reconnect()},1000));
    peer.on('error',err=>{
      if(seats[0])return;
      if(err.type==='unavailable-id'&&tries++<5){peer.destroy();return open()}
      sock.close(true);
    });
  }
  timer=setInterval(()=>{
    const now=Date.now();acc+=Math.min(1,(now-last)/1000);last=now;
    seats.forEach(s=>{if(s&&s.c&&!s.c.local&&now-s.c.seen>12000){const c=s.c;drop(c);c.close()}});
    if(!S||S.over){acc=0;return}
    while(acc>=.05&&!S.over){E.update(S,.05);acc-=.05}
    if(now%200<100||S.over)broadcast(snapshot());
  },100);
  const lock=()=>navigator.wakeLock?.request('screen').then(w=>wake=w).catch(()=>{});
  lock();document.addEventListener('visibilitychange',lock);
  open();
  return{
    send:m=>handle(local,m),
    close:()=>{closed=true;clearInterval(timer);document.removeEventListener('visibilitychange',lock);wake?.release().catch(()=>{});setTimeout(()=>peer.destroy(),200)}
  };
}

function joinRoom(sock,first){
  const peer=newPeer(undefined);
  let conn=null,ping,seen=Date.now(),closed=false;
  const fail=()=>{if(!closed)sock.close(true)};
  const giveUp=setTimeout(fail,15000);
  peer.on('open',()=>{
    conn=peer.connect(PREFIX+String(first.code).toUpperCase(),{reliable:true});
    conn.on('open',()=>{
      clearTimeout(giveUp);sock.readyState=1;seen=Date.now();sock.onopen();
      ping=setInterval(()=>{conn.send('{"t":"ping"}');if(Date.now()-seen>12000)fail()},2000);
    });
    conn.on('data',text=>{seen=Date.now();if(!text.startsWith('{"t":"pong"'))sock.onmessage({data:text})});
    conn.on('close',fail);conn.on('error',fail);
  });
  peer.on('error',err=>{
    if(err.type==='peer-unavailable'){clearTimeout(giveUp);sock.onmessage({data:JSON.stringify({t:'error',msg:'Room tidak ditemukan.'})})}
    else if(!conn||!conn.open)fail();
  });
  return{
    send:m=>conn&&conn.open&&conn.send(JSON.stringify(m)),
    close:()=>{closed=true;clearTimeout(giveUp);clearInterval(ping);setTimeout(()=>peer.destroy(),200)}
  };
}

window.createSocket=function(first){
  let impl;
  const sock={readyState:0,onopen(){},onmessage(){},onclose(){},
    send:text=>impl.send(JSON.parse(text)),
    close:notify=>{if(sock.readyState===3)return;sock.readyState=3;impl.close();if(notify===true)sock.onclose()}};
  impl=first.t==='create'?hostRoom(sock,first.name):joinRoom(sock,first);
  // Pembuat room sudah duduk di kursi 0; pesan 'create' tidak perlu dikirim lagi.
  if(first.t==='create')sock.send=text=>{const m=JSON.parse(text);if(m.t!=='create')impl.send(m)};
  return sock;
};
})();
