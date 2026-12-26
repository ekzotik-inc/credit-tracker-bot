import {init,nextWake} from './journals.js'
import {queueReport,getUpload,download,validatedReport} from './import.js'
import {replacePlan,swapLedger} from './plans.js'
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
// Telegram signs Mini App launches independently of the bot token.
// https://core.telegram.org/bots/webapps#validating-data-for-third-party-use
const telegramPublicKey='e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d'
export async function telegramProof(data,botId,publicKey=telegramPublicKey){
  const signature=data.get('signature')
  if(!signature||!/^[A-Za-z0-9_-]{86}(==)?$/.test(signature))return false
  const fields=new URLSearchParams(data)
  fields.delete('signature')
  fields.delete('hash')
  fields.sort()
  const message=botId+':WebAppData\n'+Array.from(fields,([k,v])=>k+'='+v).join('\n')
  const raw=Uint8Array.from(publicKey.match(/../g),s=>parseInt(s,16))
  const pk=await crypto.subtle.importKey('raw',raw,{name:'Ed25519'},false,['verify'])
  const sig=Uint8Array.from(atob(signature.slice(0,86).replaceAll('-','+').replaceAll('_','/')+'=='),c=>c.charCodeAt(0))
  return crypto.subtle.verify('Ed25519',pk,sig,bytes(message))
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
  // Real Bot API credentials always start with a numeric bot ID.
  const botId=token.match(/^(\d+):/)?.[1]
  if(botId&&!await telegramProof(data,botId))return null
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
  if(!Number.isSafeInteger(id)||id<=0||msg.chat.type!=='private'||msg.from?.id!==id||msg.from.is_bot)return
  const start=/^\/start(?:@\w+)?(?: |$)/.test(msg.text||'')
  if(!start&&!msg.document&&!['/help','/import'].includes(msg.text))return
  const db=env.DB
  await init(db)
  const code=msg.text?.split(' ')[1]
  if(start&&code?.length===48){
    await db.prepare('UPDATE tracker SET owner=?,pairing=NULL,expires=NULL WHERE id=1 AND owner IS NULL AND pairing=? AND expires>?')
      .bind(id,await digest(code),Date.now()).run()
  }
  const config=await db.prepare('SELECT url FROM tracker WHERE id=1 AND owner IS NOT NULL').first()
  if(!config)return
  const row={owner:id,url:config.url}
  await db.prepare('INSERT OR IGNORE INTO journals(owner,ledger) VALUES(?,?)').bind(id,JSON.stringify(empty())).run()
  if(msg.document){
    const ticket=random()
    try{
      if(!await queueReport(db,id,msg,ticket))return
    }catch(e){
      if(e instanceof BadRequest)return send(env,row,e.message)
      throw e
    }
    return telegram(env.BOT_TOKEN,'sendMessage',{chat_id:id,
      text:'Отчёт получен. Откройте его в течение 15 минут и проверьте договоры. Кредиты появятся после подтверждения. Сам файл бот в базе не сохраняет.',
      reply_markup:{inline_keyboard:[[{text:'Проверить и добавить',web_app:{url:row.url+'/?import='+ticket}}]]}})
  }
  if(start)await telegram(env.BOT_TOKEN,'setChatMenuButton',{
    chat_id:id,menu_button:{type:'web_app',...button(row.url)}
  })
  await send(env,row,'Здесь можно отмечать платежи по месяцам и получать напоминания по времени Ташкента.\n\nДля импорта отправьте свой кредитный отчёт на русском языке как файл .html до 4 МБ. Поддерживаются договоры в сумах.\n\nОтправляйте только свой отчёт. Telegram хранит документ в чате. После подтверждения данные кредитов сохраняются в базе бота, к которой имеет доступ администратор. Для удаления файла из чата удалите сообщение в Telegram.')
}

async function api(env,request,x) {
  const owner=await userId(request.headers.get('X-Telegram')||'',env.BOT_TOKEN)
  check(Number.isSafeInteger(owner)&&owner>0,deny,403)
  await init(env.DB)
  if(x.action==='downloadReport')return download(env,telegram,owner,x.ticket)
  if(x.action==='cancelReport'){
    check(typeof x.ticket==='string')
    await env.DB.prepare('DELETE FROM uploads WHERE owner=? AND id=?').bind(owner,x.ticket).run()
    return json({ok:true})
  }
  const row=await env.DB.prepare('SELECT owner,rev,ledger,salt FROM journals WHERE owner=?').bind(owner).first()
  check(row,deny,403)
  let state=JSON.parse(row.ledger)
  const {today,hour,minute}=clock()
  if(x.action==='importReport'){
    check(x.rev===row.rev,conflict,409)
    await getUpload(env.DB,owner,x.ticket)
    const doc=validatedReport(x.report)
    check(!state.imported||state.imported<=doc.asOf,'Уже загружен более свежий отчёт.')
    state=replacePlan(state,doc,true)
    state.backup='import-'+row.rev
    await swapLedger(env.DB,row,state,state.backup,x.ticket)
    row.rev++
  }else if(x.action==='restorePrevious'){
    check(x.rev===row.rev,conflict,409)
    check(state.imported,'Нет сохранённой копии')
    const copy=await env.DB.prepare('SELECT ledger FROM ledger_backups WHERE owner=? AND reason=?')
      .bind(owner,state.backup||'before-'+state.imported).first()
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
    const saved=await env.DB.prepare('UPDATE journals SET ledger=?,wake=?,rev=rev+1 WHERE owner=? AND rev=?')
      .bind(ledger,nextWake(state),owner,row.rev).run()
    check(saved.meta.changes===1,conflict,409)
    row.rev++
  }
  const loans=new Map(state.loans.map(l=>[l.id,l]))
  for(const b of state.bills)b.notify=reminderDate(b,loans.get(b.loan))
  return json({...state,salt:row.salt,rev:row.rev,today,zone:'Asia/Tashkent'})
}

async function remind(env,row,now,local){
  const db=env.DB
  const state=JSON.parse(row.ledger)
  const expanded=extend(state,local.today)
  const pending=notices(state,local).map(n=>({...n,key:(row.legacy?'':row.owner+':')+n.key}))
  const next=nextWake(state,now)
  // One claim per journal. A failed Telegram call leaves a short retry lease.
  const claim=await db.prepare('UPDATE journals SET wake=? WHERE owner=? AND rev=? AND wake<=?')
    .bind(now+180000,row.owner,row.rev,now).run()
  if(!claim.meta.changes)return
  if(pending.length){
    const known=new Set()
    for(let i=0;i<pending.length;i+=90){
      const keys=pending.slice(i,i+90).map(n=>n.key)
      const q='SELECT notice FROM delivered WHERE notice IN ('+keys.map(()=>'?').join(',')+') AND until>?'
      for(const r of (await db.prepare(q).bind(...keys,now).all()).results)known.add(r.notice)
    }
    const waiting=pending.filter(n=>!known.has(n.key))
    for(let i=0;i<waiting.length;i+=10){
      const batch=waiting.slice(i,i+10)
      const latest=await db.prepare('SELECT rev FROM journals WHERE owner=?').bind(row.owner).first()
      if(latest.rev!==row.rev)return
      await send(env,row,batch.map(n=>n.text).join('\n\n'))
      const values=batch.map(()=>'(?,?)').join(',')
      await db.prepare('INSERT OR REPLACE INTO delivered(notice,until) VALUES '+values)
        .bind(...batch.flatMap(n=>[n.key,now+368*86400000])).run()
    }
  }
  if(expanded&&bytes(JSON.stringify(state)).length<1800000){
    await db.prepare('UPDATE journals SET ledger=?,rev=rev+1,wake=? WHERE owner=? AND rev=?')
      .bind(JSON.stringify(state),next,row.owner,row.rev).run()
  }else await db.prepare('UPDATE journals SET wake=? WHERE owner=? AND rev=?').bind(next,row.owner,row.rev).run()
}

export async function scheduled(event,env){
  if(!env.BOT_TOKEN)return
  const now=Date.now(),local=clock(now),db=env.DB
  await init(db)
  await db.prepare('DELETE FROM uploads WHERE expires<=?').bind(now).run()
  if(local.hour===0&&local.minute<10)await db.prepare('DELETE FROM delivered WHERE until<?').bind(now).run()
  const due=await db.prepare('SELECT j.*,t.url,(t.owner=j.owner) AS legacy FROM journals j CROSS JOIN tracker t WHERE j.wake<=? AND t.id=1 ORDER BY j.wake LIMIT 8').bind(now).all()
  for(const row of due.results){
    try{await remind(env,row,now,local)}
    catch(e){
      // A blocked chat must not stop reminders in other accounts.
      if(e instanceof BadRequest&&e.status===502)
        await db.prepare('UPDATE journals SET wake=? WHERE owner=? AND rev=?').bind(now+3600000,row.owner,row.rev).run()
    }
  }
}

async function handle(request,env){
  const {origin,pathname}=new URL(request.url)
  if(pathname==='/health') return json({ok:true})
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
