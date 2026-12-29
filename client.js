const {W,H,LIMIT,dist,maxLinks}=E;
const COL=['#3d8bfd','#e5484d','#3fbf5f','#f08c2e','#a564e8','#22c3c9'],NEU='#9a9a8e';
const CNAME=['Biru','Merah','Hijau','Jingga','Ungu','Toska'];
const $=id=>document.getElementById(id),cv=$('c'),g=cv.getContext('2d');
let S=null,me=0,online=false,menu=true,drag=null,ws=null,room=null,names=[],scale=1,ox=0,oy=0,tries=0;
const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
$('name').value=store.get('pm-name')||'';

function show(){menu=true;drag=null;$('menu').hidden=false;
  $('lobby').hidden=!room;$('home').hidden=!!room;
  $('resume').hidden=!(S&&!S.over&&!online);
  $('back').hidden=!(room&&S&&!S.over);
}
function hide(){menu=false;$('menu').hidden=true;$('err').textContent=''}
function result(){
  $('title').textContent=S.win===me?'Kamu menang!':'Kamu kalah';
  $('msg').textContent=S.win===me?'Mahkota jadi milikmu.':'Pemenang: '+(names[S.win]||CNAME[S.win])+' ('+CNAME[S.win]+').';
  show();
}
$('solo').onclick=()=>{
  const n=+$('np').value;online=false;me=0;names=CNAME.slice(0,n);
  S=E.newGame(n,+$('lv').value,Array.from({length:n},(_,i)=>i>0));hide();
};
$('resume').onclick=hide;$('back').onclick=hide;$('pause').onclick=show;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S&&!menu&&!online)show()});

// ---------- online ----------
const send=m=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(m))};
function connect(first){
  if(ws)ws.close();
  const sock=ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host);
  $('err').textContent='Menghubungkan...';
  sock.onopen=()=>{if(ws!==sock)return;tries=0;$('err').textContent='';send(first)};
  sock.onmessage=e=>{if(ws===sock)onMessage(JSON.parse(e.data))};
  sock.onclose=()=>{
    if(ws!==sock)return;
    if(room&&tries++<5){const r=room;setTimeout(()=>{if(room===r)connect({t:'join',code:r.code,token:r.token,name:$('name').value})},1500);$('err').textContent='Koneksi terputus, menyambung ulang...'}
    else{room=null;online=false;S=null;show();$('err').textContent='Tidak bisa terhubung ke server.'}
  };
}
function onMessage(m){
  if(m.t==='error'){room=null;online=false;S=null;show();$('err').textContent=m.msg;return}
  if(m.t==='lobby'){
    room=m;online=true;me=m.you;
    store.set('pm-room',JSON.stringify({code:m.code,token:m.token}));
    $('rcode').textContent=m.code;
    $('plist').replaceChildren(...m.players.map((p,i)=>p&&Object.assign(document.createElement('li'),{textContent:p+(i===m.you?' (kamu)':'')+(i===m.host?' - host':'')})).filter(Boolean));
    const host=m.you===m.host;
    $('go').hidden=!host||m.playing;
    $('np').disabled=$('lv').disabled=!host;
    $('wait').textContent=m.playing?'':host?'Bagikan kode ke teman. Kursi kosong diisi bot.':'Menunggu host memulai...';
    if(menu)show();
  }else if(m.t==='state'){
    const fresh=!S||!S.online||(S.over&&!m.over)||m.time<S.t;
    S={online:true,n:m.names.length,t:m.time,over:m.over,win:m.win,
      T:m.T.map(([x,y,type,o,n,links,shot])=>({x,y,type,o,n,links,shot:shot?{x:shot[0],y:shot[1],at:m.time}:null})),U:[]};
    S.U=m.U.map(([o,from,to,p])=>{const u={o,from,to,p,L:dist(S.T[from],S.T[to])};E.place(S,u);return u});
    names=m.names;
    if(S.over){$('go').hidden=room.you!==room.host;$('wait').textContent=room.you===room.host?'Tekan mulai untuk tanding ulang.':'Menunggu host untuk tanding ulang...';result()}
    else{$('go').hidden=true;$('title').textContent='Perang Mahkota';$('msg').textContent='Warnamu: '+CNAME[me]+'.';if(fresh)hide()}
  }
}
const myName=()=>{const n=$('name').value.trim();store.set('pm-name',n);return n};
$('create').onclick=()=>{S=null;connect({t:'create',name:myName()})};
$('join').onclick=()=>{
  const code=$('code').value.trim().toUpperCase();
  if(code.length!==4){$('err').textContent='Kode room terdiri dari 4 huruf.';return}
  let old={};try{old=JSON.parse(store.get('pm-room'))||{}}catch{}
  S=null;connect({t:'join',code,name:myName(),token:old.code===code?old.token:undefined});
};
$('share').onclick=()=>{
  const link=location.origin+location.pathname+'?room='+room.code;
  const fail=()=>{$('err').textContent=link};
  navigator.clipboard?navigator.clipboard.writeText(link).then(()=>{$('err').textContent='Link disalin.'},fail):fail();
};
$('go').onclick=()=>send({t:'start',n:+$('np').value,lv:+$('lv').value});
$('quit').onclick=()=>{send({t:'leave'});const s=ws;ws=null;s&&s.close();room=null;online=false;S=null;$('np').disabled=$('lv').disabled=false;$('title').textContent='Perang Mahkota';$('msg').textContent='Rebut semua menara. Kuasai mahkota.';show()};
// Tombol online hanya muncul bila halaman ini dilayani server game.
fetch('health').then(r=>r.text()).then(t=>{if(t==='perang-mahkota-ok'){$('online').hidden=false;const c=new URLSearchParams(location.search).get('room');if(c)$('code').value=c}}).catch(()=>{}).finally(()=>{if($('online').hidden)$('msg').textContent='Mode lawan bot. Untuk main online, jalankan di server game.'});

// ---------- kontrol ----------
const pos=e=>{const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left-ox)/scale,y:(e.clientY-r.top-oy)/scale}};
const hit=p=>S.T.findIndex(t=>dist(t,p)<30);
function crosses(a,b,c,d){
  const s=(p,q,r)=>Math.sign((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x));
  return s(a,b,c)!==s(a,b,d)&&s(c,d,a)!==s(c,d,b);
}
cv.onpointerdown=e=>{
  if(!S||menu||S.over)return;
  const p=pos(e),i=hit(p);
  drag={from:i>=0&&S.T[i].o===me?i:-1,a:p,b:p};
  cv.setPointerCapture(e.pointerId);
};
cv.onpointermove=e=>{
  if(!drag||!S)return;
  const p=pos(e);
  if(drag.from<0)S.T.forEach((t,a)=>{
    if(t.o!==me)return;
    for(const b of t.links.filter(j=>crosses(drag.b,p,t,S.T[j]))){
      t.links=t.links.filter(j=>j!==b);
      if(online)send({t:'cut',a,b});
    }
  });
  drag.b=p;
};
cv.onpointerup=()=>{
  if(drag&&S&&drag.from>=0&&S.T[drag.from].o===me){
    const j=hit(drag.b);
    if(j>=0&&j!==drag.from)online?send({t:'link',a:drag.from,b:j}):E.link(S,drag.from,j);
  }
  drag=null;
};
cv.onpointercancel=()=>drag=null;

// ---------- gambar ----------
function line(a,b){g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()}
function disc(x,y,r){g.beginPath();g.arc(x,y,r,0,7);g.fill()}
function poly(pts){g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fill();g.stroke()}
function tower(t){
  const {x,y}=t,c=t.o<0?NEU:COL[t.o];
  g.fillStyle='#0004';disc(x,y+8,26);
  if(t.o===me){g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(x,y+8,27,0,7);g.stroke()}
  g.fillStyle=c;g.strokeStyle='#1b1b14';g.lineWidth=2;
  if(t.type==='barak')poly([[x-19,y+16],[x-19,y-6],[x,y-24],[x+19,y-6],[x+19,y+16]]);
  else if(t.type==='benteng')poly([[x-21,y+16],[x-21,y-22],[x-13,y-22],[x-13,y-15],[x-4,y-15],[x-4,y-22],[x+4,y-22],[x+4,y-15],[x+13,y-15],[x+13,y-22],[x+21,y-22],[x+21,y+16]]);
  else if(t.type==='pemanah')poly([[x-17,y+16],[x-12,y-6],[x-20,y-6],[x,y-30],[x+20,y-6],[x+12,y-6],[x+17,y+16]]);
  else{poly([[x-22,y+18],[x-22,y-12],[x+22,y-12],[x+22,y+18]]);g.fillStyle='#f2c14e';poly([[x-16,y-14],[x-18,y-34],[x-8,y-24],[x,y-37],[x+8,y-24],[x+18,y-34],[x+16,y-14]])}
  g.fillStyle='#fff';g.font='700 15px system-ui';g.lineWidth=3;
  g.strokeText(Math.floor(t.n),x,y+5);g.fillText(Math.floor(t.n),x,y+5);
  if(t.o===me)for(let i=0;i<maxLinks(t);i++){g.fillStyle=i<t.links.length?'#f2c14e':'#fff';disc(x-8+i*8,y+23,3)}
}
function draw(){
  const d=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;
  if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
  scale=Math.min(w/W,h/H);ox=(w-W*scale)/2;oy=(h-H*scale)/2;
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);
  if(!S)return;
  g.setTransform(d*scale,0,0,d*scale,d*ox,d*oy);
  g.fillStyle='#5d7f45';g.fillRect(0,0,W,H);
  g.textAlign='center';g.lineCap='round';
  for(const t of S.T)for(const j of t.links){g.strokeStyle=COL[t.o]+'99';g.lineWidth=5;line(t,S.T[j])}
  for(const u of S.U){g.fillStyle='#1b1b14';disc(u.x,u.y,4.5);g.fillStyle=COL[u.o];disc(u.x,u.y,3.2)}
  for(const t of S.T){tower(t);if(t.shot&&S.t-t.shot.at<.15){g.strokeStyle='#fff';g.lineWidth=1.5;line(t,t.shot)}}
  if(drag&&drag.b){g.strokeStyle=drag.from<0?'#fff':'#f2c14e';g.lineWidth=drag.from<0?2:4;g.setLineDash([8,6]);line(drag.from<0?drag.a:S.T[drag.from],drag.b);g.setLineDash([])}
}
let last=performance.now();
function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;
  if(S&&!S.over){
    if(online){S.t+=dt;for(const u of S.U){u.p=Math.min(u.L,u.p+E.SPEED*dt);E.place(S,u)}}   // haluskan gerak di antara paket server
    else if(!menu){E.update(S,dt);if(S.over)result()}
  }
  draw();
  const left=S?Math.max(0,Math.ceil(LIMIT-S.t)):0;
  $('time').textContent=S?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'';
  $('info').textContent=S?CNAME[me]+': '+S.T.filter(t=>t.o===me).length+'/'+S.T.length:'Perang Mahkota';
  $('info').style.color=S?COL[me]:'';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
