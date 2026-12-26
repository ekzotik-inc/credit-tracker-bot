import {check,clock} from './ledger.js'
import '../public/static/apps.js'

const limit=4*1024*1024
const expired='Ссылка устарела. Отправьте файл в личный чат ещё раз.'
const tooBig='Размер HTML-отчёта должен быть не больше 4 МБ.'
const validMonth=s=>typeof s==='string'&&/^(19|20|21|22)\d\d-(0[1-9]|1[012])$/.test(s)
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1e14
const label=v=>typeof v==='string'&&v.trim()&&v.length<=60&&!/[<>\u0000-\u001f\u202a-\u202e]/.test(v)

// Only a short-lived Telegram reference is queued. No raw HTML in D1.
export async function queueReport(db,owner,msg,id){
  const doc=msg.document
  check(/\.html?$/i.test(doc.file_name||''),'Прикрепите исходный файл .html или .htm как документ.')
  check(Number.isSafeInteger(doc.file_size)&&doc.file_size>0&&doc.file_size<=limit,tooBig)
  check(typeof doc.file_id==='string'&&doc.file_id.length<=512&&Number.isSafeInteger(msg.message_id))
  const r=await db.prepare('INSERT INTO uploads(owner,id,file,message,expires) VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET id=excluded.id,file=excluded.file,message=excluded.message,expires=excluded.expires WHERE uploads.message<excluded.message')
    .bind(owner,id,doc.file_id,msg.message_id,Date.now()+15*60000).run()
  return r.meta.changes===1
}
export async function getUpload(db,owner,id){
  check(typeof id==='string'&&/^[0-9a-f]{48}$/.test(id),expired,410)
  const pending=await db.prepare('SELECT file FROM uploads WHERE owner=? AND id=? AND expires>?')
    .bind(owner,id,Date.now()).first()
  check(pending,expired,410)
  return pending.file
}
export async function download(env,telegram,owner,id){
  const file=await getUpload(env.DB,owner,id)
  const info=await telegram(env.BOT_TOKEN,'getFile',{file_id:file})
  check(info.file_size>0&&info.file_size<=limit,tooBig)
  check(/^documents\/[a-zA-Z0-9_.-]+$/.test(info.file_path)&&!info.file_path.includes('..'),expired)
  const response=await fetch('https://api.telegram.org/file/bot'+env.BOT_TOKEN+'/'+info.file_path,
    {redirect:'manual',signal:AbortSignal.timeout(15000)})
  check(response.ok&&response.body,expired,410)
  check(Number(response.headers.get('content-length'))<=limit,tooBig)
  return new Response(response.body,{headers:{'Content-Type':'application/octet-stream',
    'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store','Content-Disposition':'attachment',
    'Content-Security-Policy':"default-src 'none'; sandbox"}})
}

// Treat the client as untrusted. Only accept a small set of validated ledger fields.
export function validatedReport(input){
  check(input&&Array.isArray(input.plans)&&input.plans.length>0&&input.plans.length<=80)
  const {asOf}=input
  check(typeof asOf==='string'&&/^\d{4}-\d\d-\d\d$/.test(asOf)&&validMonth(asOf.slice(0,7))&&
    Number.isFinite(Date.parse(asOf))&&new Date(asOf).toISOString().startsWith(asOf)&&asOf<=clock().today,
    'Проверьте дату отчёта.')
  const first=new Date(Date.UTC(Number(asOf.slice(0,4)),Number(asOf.slice(5,7)),1)).toISOString().slice(0,7)
  const ids=new Set()
  let sum=0
  const plans=input.plans.map(p=>{
    check(p&&label(p.bank)&&label(p.title)&&validMonth(p.through)&&money(p.balance)&&money(p.total)&&p.total>0)
    check(typeof p.contract==='string'&&/^[a-f0-9]{64}$/.test(p.contract)&&!ids.has(p.contract))
    ids.add(p.contract)
    const amounts={}
    check(p.amounts&&typeof p.amounts==='object'&&!Array.isArray(p.amounts))
    for(const [month,value] of Object.entries(p.amounts)){
      check(validMonth(month)&&month>=first&&month<=p.through&&money(value)&&value>0)
      sum+=value
      check(Number.isSafeInteger(sum))
      amounts[month]=value
    }
    const app=globalThis.creditApps.find(([bank])=>p.bank===bank)
    return {bank:p.bank,title:p.title,contract:p.contract,through:p.through,total:p.total,balance:p.balance,
      aliases:app?.slice(2)||[],statement:!Object.keys(amounts).length,amounts,reference:amounts[first]||null}
  })
  return {first,asOf,plans}
}
