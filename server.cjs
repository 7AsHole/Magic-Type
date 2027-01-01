// One Node process per service. Rooms and replay events live only in memory.
const publicHost=process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RENDER_EXTERNAL_HOSTNAME
const hosted=Boolean(publicHost||process.env.RAILWAY_ENVIRONMENT_ID)||process.env.RENDER==='true'
const http=require('node:http')
const {randomUUID,randomInt}=require('node:crypto')
const path=require('node:path'),fs=require('node:fs')
const solo=fs.readFileSync(path.join(__dirname,'index.html'))
const page=fs.readFileSync(path.join(__dirname,'Multiplayer.html'),'utf8').replace('<script>','<script>window.magicNetwork=true;')
// Anonymous browser profiles. No guest key or individual run is sent to peers.
const {DatabaseSync}=require('node:sqlite')
const db=new DatabaseSync(process.env.PROFILE_DB_PATH||path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH||require('node:os').tmpdir(),'magic-type-profiles.sqlite'))
db.exec('CREATE TABLE IF NOT EXISTS profiles (guest TEXT PRIMARY KEY, summary TEXT NOT NULL, updated INTEGER NOT NULL)')
const readStats=db.prepare('SELECT summary FROM profiles WHERE guest=?')
const writeStats=db.prepare('INSERT INTO profiles VALUES (?,?,?) ON CONFLICT(guest) DO UPDATE SET summary=excluded.summary,updated=excluded.updated')
function guestKey(req,res){
 const key=/(?:^|; *)magic_guest=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie||'')?.[1]||randomUUID()
 res.setHeader('Set-Cookie','magic_guest='+key+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000'+(hosted?'; Secure':''))
 return key
}
function updateProfile(c,s){
 if(!s||typeof s!=='object')return
 const stats={}
 for(const k of ['games','wins','bestWave','bestWpm','bestKills','kills','damage']){
  if(!Number.isSafeInteger(s[k])||s[k]<0)return
  stats[k]=s[k]
 }
 if(!stats.games||stats.wins>stats.games||stats.bestKills>stats.kills||stats.bestWpm>5000||stats.bestWave>100000)return
 stats.difficulty=num(s.difficulty,3,-1)
 if(c.stats?.games>stats.games)return
 writeStats.run(c.guest,JSON.stringify(stats),Date.now())
 for(const peer of clients.values())if(peer.guest===c.guest){
  peer.stats=stats
  if(peer.room){
   peer.player.stats=stats
   if(!peer.room.run)broadcast(peer.room,'profile',{tag:peer.player.tag,stats})
  }
 }
}


const tracks=new Map(['camp.ogg','battle.ogg','boss.ogg'].map(name=>['/'+name,fs.readFileSync(path.join(__dirname,name))]))
const clients=new Map(),rooms=new Map()
const grace=60000
function send(client,type,data){
 const out=client.stream
 if(!out||out.destroyed)return
 if(out.writableLength>1024*1024){out.destroy();return}
 out.write('data: '+JSON.stringify([type,data])+'\n\n')
}
const broadcast=(r,type,data)=>r.members.forEach(c=>send(c,type,data))
const meta=r=>({name:r.name,max:r.max,diff:r.diff,level:r.level,same:r.same,endless:r.endless,private:r.private,pass:!!r.pass,host:r.members[0].player.name,code:r.code,count:r.members.length})
const list=()=>[...rooms.values()].filter(r=>!r.private&&!r.run).map(meta)
function publish(){
 const data=list()
 for(const c of clients.values())if(!c.room)send(c,'list',data)
}
function sync(r){
 if(r.run)return presence(r)
 const room={...meta(r),people:r.members.map(c=>({...c.player,away:!c.stream}))}
 r.members.forEach((c,me)=>send(c,'room',{room,me,chat:r.chat}))
 publish()
}
function reset(r,message){
 r.run=null
 r.members.forEach(c=>c.player.ready=false)
 if(message)log(r,null,message)
}
function log(r,i,message){
 r.chat.push([i,message])
 if(r.chat.length>60)r.chat.shift()
}
// Lobby order can change. Combat seats stay fixed for the whole match.
function promote(r){
 const i=r.members.findIndex(c=>c.stream)
 if(i<=0)return
 const [host]=r.members.splice(i,1)
 r.members.unshift(host)
 r.chat=r.chat.map(([j,s])=>[j===null?null:j===i?0:j<i?j+1:j,s])
 log(r,null,host.player.name+' is now hosting.')
}
function presence(r){
 const g=r.run
 if(!g)return
 const host=g.seats.indexOf(r.members[0])
 for(const c of g.loaded)send(c,'presence',{host})
}
function launch(c){
 const g=c.room.run
 send(c,'room',{room:g.snapshot,me:g.seats.indexOf(c),chat:[]})
 send(c,'start',{id:g.id,seed:g.seed,host:g.seats.indexOf(c.room.members[0])})
}
function detach(c){
 const r=c.room,g=r?.run
 if(g){
  g.loaded.delete(c)
  const seat=g.seats.indexOf(c)
  if(!g.bots.has(seat)){
   g.bots.add(seat)
   g.queue.push([seat,'bot',true])
  }
 }
}
function disconnect(c){
 clients.delete(c.id)
 c.stream=null
 const r=c.room
 if(!r)return
 detach(c)
 if(!r.run)c.player.ready=false
 c.expire=setTimeout(()=>leave(c),grace)
 promote(r)
 sync(r)
}
function resume(c,token){
 const old=seats.get(token)
 if(!old||old.stream||!old.room)return send(c,'expired')
 clearTimeout(old.expire)
 seats.delete(token)
 const r=c.room=old.room
 c.player=old.player;c.guest=old.guest;c.stats=old.stats
 r.members[r.members.indexOf(old)]=c
 old.room=null
 seats.set(c.id,c)
 send(c,'seat',c.id)
 if(r.run){
  r.run.seats[r.run.seats.indexOf(old)]=c
  promote(r)
  launch(c)
  presence(r)
 }else{
  promote(r)
  sync(r)
 }
}
const seats=new Map()
function leave(c){
 const r=c.room
 if(!r)return
 clearTimeout(c.expire);seats.delete(c.id);detach(c)
 const id=r.members.indexOf(c)
 r.members.splice(id,1);c.room=null
 if(clients.has(c.id))send(c,'left')
 if(!r.members.length)rooms.delete(r.code)
 else{
  r.chat=r.chat.map(([i,s])=>i===id?[null,c.player.name+' > '+s]:[i>id?i-1:i,s])
  log(r,null,c.player.name+' left the party.')
  if(!id)log(r,null,r.members[0].player.name+' is now hosting.')
  promote(r)
  if(!r.run)r.members.forEach(x=>x.player.ready=false)
  sync(r)
 }
 publish()
}
const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):''
const num=(v,max,d=0)=>Number.isInteger(v)&&v>=0&&v<=max?v:d
function code(){
 let s
 do{s=randomInt(36**4).toString(36).toUpperCase().padStart(4,'0')}while(rooms.has(s))
 return s
}
function handle(c,m){
 if(!m||typeof m!=='object')return
 const fail=s=>send(c,'error',s)
 const r=c.room,a=m.action
 // Limit chat and room changes separately from real-time typing.
 if(a!=='key'&&a!=='leave'&&a!=='loaded'&&a!=='resume'){
  if(c.actions++>=12)return fail('Please slow down.')
 }
 if(a==='join'&&c.joins++>=5)return fail('Wait a moment before joining again.')
 if(a==='profile')return updateProfile(c,m.stats)
 if(a==='list')return send(c,'list',list())
 if(a==='leave')return leave(c)
 if(!r){
  if(a==='resume')return resume(c,m.token)
  let room
  if(a==='create'){
   if(rooms.size>=64)return fail('Room limit reached. Try again later.')
   if(!str(m.name,20))return fail('Enter a room name')
   room={code:code(),members:[],name:str(m.name,20),level:num(m.level,3,1),diff:num(m.diff,3,1),pass:str(m.pass,24),private:!!m.private,same:!!m.same,endless:false,max:Math.max(2,num(m.max,4,4)),chat:[]}
   rooms.set(room.code,room)
  }else if(a==='join'){
   room=rooms.get(str(m.code,4).toUpperCase())
   if(!room)return fail('Lobby not found')
   if(room.run||room.members.length>=room.max)return fail('Party full or in battle')
   if(room.pass&&room.pass!==str(m.pass,24))return send(c,'locked',room.code)
  }else return
  c.player={tag:randomUUID(),stats:c.stats,name:str(m.nick,12)||'Rune',hero:num(m.hero,4),level:room.level,ready:false}
  c.room=room;seats.set(c.id,c);send(c,'seat',c.id)
  room.members.push(c)
  log(room,null,c.player.name+' joined the party.')
  return sync(room)
 }
 const i=r.members.indexOf(c),p=c.player
 if(r.run){
  const g=r.run,seat=g.seats.indexOf(c)
  if(m.match!==g.id)return
  if(a==='loaded'&&!g.loaded.has(c)){
   g.loaded.add(c)
   if(g.bots.delete(seat))g.queue.push([seat,'bot',false])
   // Sparse history stores input-bearing steps only. Empty steps cost one counter.
   send(c,'go',{steps:g.steps,history:g.history})
   presence(r)
  }
  if(a==='decision'&&!i&&g.loaded.has(c)&&['1','2'].includes(m.value)&&g.queue.length<96)
   g.queue.push([seat,'decision',m.value])
  if(a==='return'&&(i===0||m.finished)){
   reset(r,'Back at the campfire.');sync(r)
  }
  if(a==='key'&&g.loaded.has(c)&&typeof m.k==='string'&&typeof m.raw==='string'&&m.raw.length<=12&&/^(?:[a-z0-9 .,!?]|arrow(up|down|right|left)|enter|control|backspace|escape)$/.test(m.k)&&g.queue.length<96)
   g.queue.push([seat,m.k,m.raw])
  return
 }
 if(a==='chat'){
  const s=str(m.text,90);if(s)log(r,i,s)
  return broadcast(r,'chat',r.chat)
 }
 if(a==='start'&&!i&&r.members.length>=2&&r.members.every(x=>x.stream&&x.player.ready)){
  const snapshot={...meta(r),people:r.members.map(x=>({...x.player}))}
  r.run={id:randomUUID(),seed:randomInt(1,2147483647),seats:r.members.slice(),snapshot,queue:[],loaded:new Set(),bots:new Set(),steps:0,history:[],started:Date.now()}
  r.members.forEach(launch)
  return publish()
 }
 if(a==='ready')p.ready=!p.ready
 else if(a==='hero'){p.hero=num(m.value,4);p.ready=false}
 else if(a==='level'&&!r.same){p.level=num(m.value,3);p.ready=false;if(!i)r.level=p.level}
 else if(!i&&['game','shared','level','endless'].includes(a)){
  if(a==='game')r.diff=num(m.value,3)
  if(a==='shared')r.same=!r.same
  if(a==='endless')r.endless=!r.endless
  if(a==='level')r.level=num(m.value,3)
  if(r.same)r.members.forEach(x=>x.player.level=r.level)
  reset(r,'Settings changed. Ready up again.')
 }else if(a==='kick'&&!i&&m.value>0&&r.members[num(m.value,3,-1)])return leave(r.members[m.value])
 else return
 sync(r)
}
const server=http.createServer(async(req,res)=>{
 const url=req.url
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Frame-Options','SAMEORIGIN')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 if(req.method==='GET'&&tracks.has(url)){
  const music=tracks.get(url)
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  const start=range?Number(range[1]):0,end=Math.min(music.length-1,Number(range?.[2]||music.length-1))
  if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+music.length});return res.end()}
  if(range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+music.length)
  res.writeHead(range?206:200,{'Content-Type':'audio/ogg','Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'public, max-age=86400'})
  return res.end(music.subarray(start,end+1))
 }
 if(req.method==='GET'&&url==='/healthz'){
  res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok')
 }
 // Railway and Render terminate TLS. Browsers still send the external HTTPS origin.
 const origin=(hosted?'https://':'http://')+(publicHost||req.headers.host)
 if((req.headers.origin&&req.headers.origin!==origin)||
    (hosted&&req.method==='POST'&&!req.headers.origin)){
  res.writeHead(403);return res.end()
 }
 if(req.method==='GET'&&['/','/index.html'].includes(url.split('?')[0])){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(solo)
 }
 if(req.method==='GET'&&['/multiplayer','/Multiplayer.html'].includes(url.split('?')[0])){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(page)
 }
 if(req.method==='GET'&&url==='/events'){
  if(clients.size>=128){res.writeHead(503);return res.end()}
  const guest=guestKey(req,res)
  const stats=JSON.parse(readStats.get(guest)?.summary||'null')
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no','Connection':'keep-alive'})
  res.flushHeaders()
  const c={guest,stats,id:randomUUID(),stream:res,room:null,actions:0,joins:0,requests:0}
  clients.set(c.id,c)
  send(c,'hello',c.id);send(c,'list',list())
  res.on('close',()=>disconnect(c))
  return
 }
 if(req.method==='POST'&&url==='/action'&&req.headers['content-type']==='application/json'){
  const c=clients.get(req.headers['x-player'])
  if(c){
   if(++c.requests>90){res.writeHead(429);return res.end()}
   try{
    let body=''
    for await(const data of req.setEncoding('utf8')){body+=data;if(body.length>2048)throw Error()}
    if(clients.has(c.id))handle(c,JSON.parse(body))
    res.writeHead(204);return res.end()
   }catch{res.writeHead(400);return res.end()}
  }
 }
 res.writeHead(404);res.end()
})
setInterval(()=>{
 for(const r of rooms.values()){
  const game=r.run
  if(!game||!game.loaded.size)continue
  if(game.loaded.size+game.bots.size<game.seats.length){
   if(Date.now()-game.started<10000)continue
   for(const c of game.seats)if(c.room===r&&!game.loaded.has(c))detach(c)
  }
  const events=game.queue.splice(0)
  if(events.length)game.history.push([game.steps,events])
  game.steps++
  if(game.steps>180000||game.history.length>90000){reset(r,'Session limit reached.');sync(r);continue}
  for(const c of game.loaded)send(c,'tick',events)
 }
},40)
setInterval(()=>{for(const c of clients.values()){c.actions=0;c.requests=0}},1000).unref()
setInterval(()=>{for(const c of clients.values())c.joins=0},10000).unref()
setInterval(()=>{for(const c of clients.values())c.stream.write(':ping\n\n')},15000).unref()
const host=hosted?'0.0.0.0':process.env.HOST||'127.0.0.1'
server.listen(Number(process.env.PORT||8787),host,()=>console.log('Magic Type at http://'+host+':'+server.address().port))
