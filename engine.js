// Logika permainan, dipakai server (online) dan browser (lawan bot).
(function(root){
const W=360,H=600,LIMIT=240,SPEED=65;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const maxLinks=t=>t.n>=35?3:t.n>=15?2:1;

function newGame(n,lv,bots){
  const T=[],add=(x,y,type,o,num)=>T.push({x,y,type,o,n:num,links:[],cd:0,sh:0,shot:null});
  const ring=(rx,ry,off,fn)=>{for(let i=0;i<n;i++){const a=Math.PI/2+(i+off)*2*Math.PI/n;fn(Math.round(W/2+Math.cos(a)*rx),Math.round(H/2+Math.sin(a)*ry),i)}};
  ring(140,255,0,(x,y,i)=>add(x,y,'barak',i,20));
  ring(135,215,.5,(x,y)=>add(x,y,n>4?'pemanah':'barak',-1,8));
  ring(80,115,0,(x,y)=>add(x,y,'benteng',-1,12));
  if(n<5)ring(62,92,.5,(x,y)=>add(x,y,'pemanah',-1,12));
  add(W/2,H/2,'mahkota',-1,30);
  return{n,lv,bots,T,U:[],t:0,ai:Array.from({length:n},(_,i)=>1+i*.2),over:false,win:null};
}
function link(S,a,b){
  const s=S.T[a];
  if(a===b)return;
  if(s.links.includes(b)){s.links=s.links.filter(l=>l!==b);return}
  const d=S.T[b];
  if(d.o===s.o)d.links=d.links.filter(l=>l!==a);
  s.links.push(b);
  while(s.links.length>maxLinks(s))s.links.shift();
}
function stats(S){
  const r=Array.from({length:S.n},()=>({tw:0,tr:0,u:0}));
  for(const t of S.T)if(t.o>=0){r[t.o].tw++;r[t.o].tr+=t.n}
  for(const u of S.U){r[u.o].u++;r[u.o].tr++}
  return r;
}
function bot(S,p){
  const lv=S.lv;
  S.T.forEach((s,i)=>{
    if(s.o!==p)return;
    s.links=s.links.filter(j=>{const d=S.T[j];return d.o!==p||d.n<12});
    if(s.links.length&&Math.random()<.12)s.links.shift();
    if(s.links.length||s.n<[16,11,8][lv])return;   // fokus satu target agar kekuatan tidak terbagi
    let best=-1,score=1e9;
    S.T.forEach((d,j)=>{
      if(j===i||s.links.includes(j))return;
      let v=dist(s,d)/8+d.n*(d.type==='benteng'?1.7:1);
      if(d.o===p){if(d.n>8||!S.U.some(u=>u.to===j&&u.o!==p))return;v-=5}
      if(d.type==='mahkota')v-=[0,10,20][lv];
      v+=Math.random()*[30,14,5][lv];
      if(v<score){score=v;best=j}
    });
    if(best>=0&&Math.random()<[.45,.75,.95][lv])link(S,i,best);
  });
}
// Menara TIDAK berkurang saat mengirim pasukan; angkanya hanya turun jika diserang.
function update(S,dt){
  if(S.over)return;
  const T=S.T,st=stats(S);
  S.t+=dt;
  const alive=st.map((s,i)=>({i,v:s.tr+s.tw*10,a:s.tw>0||s.u>0})).filter(x=>x.a);
  const weak=alive.length>2?alive.reduce((a,b)=>a.v<b.v?a:b).i:-1;
  const king=T[T.length-1].o;
  T.forEach((t,i)=>{
    if(t.o<0)return;
    let rate=t.type==='barak'?1.1:.8;
    if(t.o===king)rate*=1.5;
    if(t.o===weak)rate*=1.2;
    if(t.n<60)t.n=Math.min(60,t.n+rate*dt);
    t.cd-=dt;
    if(t.cd<=0&&t.links.length&&t.n>=1){
      t.cd=t.type==='barak'?.5:.6;
      relay(S,i,t.o);
    }
    if(t.type==='pemanah'){
      t.sh-=dt;
      if(t.sh<=0){const u=S.U.find(u=>u.o!==t.o&&!u.dead&&dist(u,t)<70);if(u){u.dead=true;t.sh=.8;t.shot={x:u.x,y:u.y,at:S.t}}}
    }
  });
  for(const u of S.U){
    u.p+=SPEED*dt;place(S,u);
  }
  for(let i=0;i<S.U.length;i++){const a=S.U[i];if(a.dead)continue;
    for(let j=i+1;j<S.U.length;j++){const b=S.U[j];if(!b.dead&&a.o!==b.o&&Math.abs(a.x-b.x)<6&&Math.abs(a.y-b.y)<6){a.dead=b.dead=true;break}}}
  for(const u of S.U){
    if(u.dead||u.p<u.L)continue;
    u.dead=true;const d=T[u.to];
    if(d.o===u.o){if(d.n>=60)relay(S,u.to,u.o);else d.n=Math.min(60,d.n+1)}
    else{d.n-=d.type==='benteng'?.6:1;if(d.n<0){d.o=u.o;d.n=1;d.links=[]}}
  }
  S.U=S.U.filter(u=>!u.dead);
  for(let p=0;p<S.n;p++){if(!S.bots[p])continue;S.ai[p]-=dt;if(S.ai[p]<=0){S.ai[p]=[3,1.8,1][S.lv]+Math.random()*.4;bot(S,p)}}
  check(S);
}
// Kirim satu pasukan dari menara i ke salah satu cabangnya secara bergiliran.
function relay(S,i,o){
  const t=S.T[i];if(!t.links.length)return;
  t.next=(t.next||0)%t.links.length;
  const j=t.links[t.next++];
  S.U.push({o,from:i,to:j,p:0,L:dist(t,S.T[j]),x:t.x,y:t.y});
}
function place(S,u){
  const a=S.T[u.from],b=S.T[u.to],k=Math.min(1,u.p/u.L);
  u.x=a.x+(b.x-a.x)*k;u.y=a.y+(b.y-a.y)*k;
}
function check(S){
  const st=stats(S),alive=[...Array(S.n).keys()].filter(i=>st[i].tw||st[i].u);
  const score=i=>st[i].tr+st[i].tw*10;
  // Selesai jika tinggal satu, waktu habis, atau semua pemain manusia sudah gugur.
  if(alive.length===1||S.t>=LIMIT||!alive.some(i=>!S.bots[i])){
    S.over=true;S.win=alive.reduce((a,b)=>score(a)>=score(b)?a:b);
  }
}
const api={W,H,LIMIT,SPEED,dist,maxLinks,newGame,link,stats,update,place,bot};
if(typeof module!=='undefined')module.exports=api;else root.E=api;
})(this);
