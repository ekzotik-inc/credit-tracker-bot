import {install} from './install.js'
import {swapLedger} from './plans.js'
import {weather} from './weather.js'
import {BadRequest, check, change, clock, extend, empty, reminderDate, notices} from './ledger.js'

const bytes=s=>new TextEncoder().encode(s)
const hex=buffer=>Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,'0')).join('')
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',bytes(value)))
const random=()=>hex(crypto.getRandomValues(new Uint8Array(24)))
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const deny='Откройте приложение через личный чат с ботом'
const conflict='Данные изменились. Откройте приложение заново и проверьте историю.'
const same=async (expected,value)=>typeof value==='string' &&
  (await digest(expected))===(await digest(value))
const secret=token=>digest('credit-tracker-webhook:'+token)
async function key(raw) {
  return crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
}
export async function userId(raw,token){
  const data=new URLSearchParams(raw)
  const hash=data.get('hash')
  if(!hash || !/^[a-f0-9]{64}$/.test(hash)) return null
  data.delete('hash')
  data.sort()
  const message=Array.from(data,([k,v])=>k+'='+v).join('\n')
  const k=await crypto.subtle.sign('HMAC',await key(bytes('WebAppData')),bytes(token))
  const sig=Uint8Array.from(hash.match(/../g),s=>parseInt(s,16))
  if(!await crypto.subtle.verify('HMAC',await key(k),sig,bytes(message))) return null
  const age=Date.now()/1000-Number(data.get('auth_date'))
  if(!(age>=-30 && age<86400)) return null
  try {return JSON.parse(data.get('user')).id} catch {return null}
}

async function telegram(token,method,params={}){
  const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
    method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(params),
    signal:AbortSignal.timeout(9000)
  })
  check(response.ok,'Telegram отклонил запрос. Проверьте токен и доступ к боту.',502)
  const data=await response.json()
  check(data.ok,'Ошибка Telegram',502)
  return data.result
}
const button=url=>({text:'Мои кредиты',web_app:{url}})
function send(env,row,text){
  return telegram(env.BOT_TOKEN,'sendMessage',{chat_id:row.owner,text,
    reply_markup:{inline_keyboard:[[button(row.url)]]}})
}

async function init(db){
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS tracker (
      id INTEGER PRIMARY KEY CHECK(id=1), owner INTEGER, url TEXT NOT NULL,
      pairing TEXT, expires INTEGER, rev INTEGER NOT NULL DEFAULT 0, ledger TEXT NOT NULL
    )`),
    db.prepare('CREATE TABLE IF NOT EXISTS delivered (notice TEXT PRIMARY KEY, until INTEGER NOT NULL)')
  ])
}
async function setup(env,origin,x){
  check(env.SETUP_KEY?.length>=20 && await same(env.SETUP_KEY,x.key),'Проверьте секрет SETUP_KEY (от 20 символов)',403)
  check(origin.startsWith('https://'),'Требуется HTTPS')
  const bot=await telegram(env.BOT_TOKEN,'getMe')
  await init(env.DB)
  const code=random()
  const row=await env.DB.prepare(`INSERT INTO tracker(id,url,pairing,expires,ledger)
    VALUES (1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET url=excluded.url,
    pairing=CASE WHEN owner IS NULL THEN excluded.pairing END,expires=excluded.expires RETURNING owner`)
    .bind(origin,await digest(code),Date.now()+600000,JSON.stringify(empty())).first()
  await telegram(env.BOT_TOKEN,'setWebhook',{url:origin+'/telegram',
    secret_token:await secret(env.BOT_TOKEN),allowed_updates:['message']})
  return json({url:'https://t.me/'+bot.username+(row.owner?'?start=menu':'?start='+code),linked:!!row.owner})
}
async function webhook(env,update){
  const msg=update.message, id=msg?.chat?.id
  if(!id || msg.chat.type!=='private' || msg.from?.id!==id || !msg.text?.startsWith('/start')) return
  const code=msg.text.split(' ')[1]
  if(code?.length===48){
    await env.DB.prepare(`UPDATE tracker SET owner=?, pairing=NULL,expires=NULL
      WHERE id=1 AND owner IS NULL AND pairing=? AND expires>?`)
      .bind(id,await digest(code),Date.now()).run()
  }
  const row=await env.DB.prepare('SELECT owner,url FROM tracker WHERE id=1 AND owner=?').bind(id).first()
  if(!row) return
  await telegram(env.BOT_TOKEN,'setChatMenuButton',{
    chat_id:id,menu_button:{type:'web_app',...button(row.url)}
  })
  await send(env,row,'Выберите месяц и отметьте оплаченные кредиты. Время напоминаний — Ташкент.')
}

async function api(env,request,x) {
  const owner=await userId(request.headers.get('X-Telegram')||'',env.BOT_TOKEN)
  check(owner,deny,403)
  const row=await env.DB.prepare('SELECT rev,ledger FROM tracker WHERE id=1 AND owner=?').bind(owner).first()
  check(row,deny,403)
  let state=JSON.parse(row.ledger)
  const {today,hour,minute}=clock()
  if(x.action==='restorePrevious'){
    check(x.rev===row.rev,conflict,409)
    check(state.imported,'Нет сохранённой копии')
    const copy=await env.DB.prepare('SELECT ledger FROM ledger_backups WHERE owner=? AND reason=?')
      .bind(owner,'before-'+state.imported).first()
    check(copy,'Копия не найдена')
    const previous=JSON.parse(copy.ledger)
    previous.seq=Math.max(state.seq,previous.seq)
    extend(previous,today)
    await swapLedger(env.DB,{owner,rev:row.rev},previous,'replaced-'+row.rev)
    row.rev++
    state=previous
  }else if(x.action || extend(state,today)){
    if(x.action){
      check(row.rev===x.rev,conflict,409)
      change(state,x,today,hour*60+minute)
      extend(state,today)
    }
    const ledger=JSON.stringify(state)
    check(bytes(ledger).length<1800000,'Достигнут предел размера личного журнала')
    // One conditional write for both the payment and the balance prevents duplicate submissions.
    const saved=await env.DB.prepare('UPDATE tracker SET ledger=?,rev=rev+1 WHERE id=1 AND owner=? AND rev=?')
      .bind(ledger,owner,row.rev).run()
    check(saved.meta.changes===1,conflict,409)
    row.rev++
  }
  const loans=new Map(state.loans.map(l=>[l.id,l]))
  for(const b of state.bills)b.notify=reminderDate(b,loans.get(b.loan))
  return json({...state,rev:row.rev,today,zone:'Asia/Tashkent'})
}

export async function scheduled(event,env) {
  if(!env.BOT_TOKEN) return
  const db=env.DB
  if(!await db.prepare("SELECT name FROM sqlite_master WHERE name='tracker'").first()) return
  const row=await db.prepare('SELECT * FROM tracker WHERE id=1 AND owner IS NOT NULL').first()
  if(!row) return
  const now=Date.now()
  const local=clock(now)
  const state=JSON.parse(row.ledger)
  if(extend(state,local.today)){
    const data=JSON.stringify(state)
    if(bytes(data).length<1800000){
      const saved=await db.prepare('UPDATE tracker SET ledger=?,rev=rev+1 WHERE id=1 AND rev=?').bind(data,row.rev).run()
      if(!saved.meta.changes)return
      row.rev++
    }
  }
  const pending=notices(state,local)
  if(local.hour===0) await db.prepare('DELETE FROM delivered WHERE until<?').bind(now-370*86400000).run()
  if(!pending.length) return
  const delivered=new Set((await db.prepare('SELECT notice FROM delivered WHERE until>?')
    .bind(now).all()).results.map(r=>r.notice))
  // Bound Telegram traffic and D1 operations per free-plan invocation.
  const outstanding=pending.filter(n=>!delivered.has(n.key)).slice(0,12)
  const claimed=[]
  for(const n of outstanding){
    const result=await db.prepare(`INSERT INTO delivered(notice,until)
      SELECT ?,? WHERE EXISTS(SELECT 1 FROM tracker WHERE id=1 AND rev=?)
      ON CONFLICT(notice) DO UPDATE SET until=excluded.until WHERE until<=?`)
      .bind(n.key,now+180000,row.rev,now).run()
    if(result.meta.changes) claimed.push(n)
  }
  if(!claimed.length) return
  const latest=await db.prepare('SELECT rev FROM tracker WHERE id=1').first()
  if(latest.rev!==row.rev) return
  // A failed send leaves a short lease, so the next cron run can retry.
  await send(env,row,claimed.map(n=>n.text).join('\n\n'))
  await db.batch(claimed.map(n=>db.prepare('UPDATE delivered SET until=? WHERE notice=?')
    .bind(now+368*86400000,n.key)))
}

async function handle(request,env){
  const {origin,pathname}=new URL(request.url)
  if(pathname==='/health') return json({ok:true})
  if(pathname==='/install-plan' && request.method==='POST'){
    check(Number(request.headers.get('content-length'))<=32768,deny,413)
    return json(await install(env,origin,await request.text(),digest))
  }
  if(pathname==='/weather' && request.method==='GET')return weather(origin)
  check(request.method==='POST' && ['/api','/telegram','/connect'].includes(pathname),'Нет такого адреса',404)
  check(env.BOT_TOKEN,'Сначала укажите BOT_TOKEN в Cloudflare',503)
  if(pathname==='/telegram'){
    check(await same(await secret(env.BOT_TOKEN),request.headers.get('X-Telegram-Bot-Api-Secret-Token')),deny,403)
  }
  check(request.headers.get('content-type')?.startsWith('application/json'))
  const raw=await request.text()
  check(raw.length<65536)
  const x=JSON.parse(raw)
  check(x && typeof x==='object')
  if(pathname==='/connect') return setup(env,origin,x)
  if(pathname==='/api') return api(env,request,x)
  await webhook(env,x)
  return json({ok:true})
}
export default {
  async fetch(request,env){
    try {return await handle(request,env)}
    catch(e){
      if(e instanceof BadRequest) return json({detail:e.message},e.status)
      if(e instanceof SyntaxError) return json({detail:'Ошибка формата'},400)
      return json({detail:'Ошибка сервера. Проверьте настройку подключения и повторите позже.'},500)
    }
  },
  scheduled
}
