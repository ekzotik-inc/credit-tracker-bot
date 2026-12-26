import { test } from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {Miniflare} from 'miniflare'
import {clock,change,empty,notices,extend,reminderDate} from '../src/ledger.js'
import {userId} from '../src/worker.js'

const token='test-only', setup='only-local-integration-test'
const loan={action:'add',rev:0,bank:'Банк',title:'Авто',currency:'UZS',total:500000000,
  first:'2024-01-31',day:'31',count:'3',lead:'3',hour:'0',amount:25000000}
function signed(id=123,age=0){
  const params=new URLSearchParams({auth_date:Math.floor(Date.now()/1000)-age,user:JSON.stringify({id})})
  const key=createHmac('sha256','WebAppData').update(token).digest()
  const data=[...params].map(([k,v])=>k+'='+v).join('\n')
  params.set('hash',createHmac('sha256',key).update(data).digest('hex'))
  return params.toString()
}
test('Telegram signature and expiry',async()=>{
  assert.equal(await userId(signed(),token),123)
  assert.equal(await userId(signed(123,86500),token),null)
  assert.equal(await userId(signed().replace('123','999'),token),null)
})
test('Tashkent, leap year, early and partial payments, custom reminders',()=>{
  const s=empty()
  const apply=x=>change(s,x,'2024-01-15')
  assert.deepEqual(clock(Date.parse('2024-01-31T19:00Z')),{today:'2024-02-01',hour:0,minute:0})
  apply(loan)
  assert.deepEqual(s.bills.map(b=>b.due),['2024-01-31','2024-02-29','2024-03-31'])
  const pay={action:'pay',bill:3,loan:1,paid:'2024-01-15',amount:10000000}
  apply(pay)
  assert.equal(s.bills[1].rest,15000000)
  assert.throws(()=>apply({...pay,amount:16000000}))
  assert.throws(()=>apply({...pay,paid:'2024-01-16'}))
  apply({...pay,amount:15000000})
  assert.equal(notices(s,{today:'2024-02-29',hour:10}).length,0)
  apply({action:'undo',payment:s.payments[0].id,loan:1})
  assert.equal(s.bills[1].rest,15000000)
  apply({...pay,bill:'0'})
  assert.equal(s.bills[1].rest,15000000)
  apply({action:'adjust',loan:1,bill:2,due:'2024-01-31',amount:100000,reminder:'2024-01-13'})
  assert.equal(notices(s,{today:'2024-01-13',hour:0,minute:0}).length,1)
  apply({action:'archive',loan:1})
  assert.equal(notices(s,{today:'2024-03-31',hour:12}).length,0)
})
test('Worker, D1, single-use link, concurrent payments, cron deduplication',async t=>{
  const calls=[]
  const mf=new Miniflare({modules:true,modulesRules:[{type:'ESModule',include:['**/*.js']}],scriptPath:'src/worker.js',compatibilityDate:'2025-10-01',
    d1Databases:['DB'],bindings:{BOT_TOKEN:token,SETUP_KEY:setup},cf:false,
    outboundService:async request=>{
      const method=request.url.split('/').at(-1)
      calls.push({method,body:await request.json()})
      return Response.json({ok:true,result:method==='getMe'?{username:'test_bot'}:true})
    }})
  t.after(()=>mf.dispose())
  const post=async(path,x,headers={})=>mf.dispatchFetch('https://example.workers.dev/'+path,
    {method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(x)})
  const api=(x={},id=123)=>post('api',x,{'X-Telegram':signed(id)})
  assert.equal((await post('connect',{key:'invalid'})).status,403)
  const r=await post('connect',{key:setup})
  const link=await r.json()
  assert.equal(r.status,200,JSON.stringify(link))
  const code=new URL(link.url).searchParams.get('start')
  const secret=calls.find(c=>c.method==='setWebhook').body.secret_token
  const start=(id,s)=>post('telegram',{message:{text:'/start '+code,chat:{type:'private',id},from:{id}}},
     {'X-Telegram-Bot-Api-Secret-Token':s})
  assert.equal((await start(124,'invalid')).status,403)
  assert.equal((await start(123,secret)).status,200)
  await start(124,secret)
  assert.deepEqual((await (await api({},124)).json()).loans,[])
  const today=clock().today
  const firstMonth=today.slice(0,7)
  const current={...loan,firstMonth,remindDay:Number(today.slice(8)),period:'same'}
  const first=await (await api(current)).json()
  const second=await (await api({...current,bank:'Другой',rev:first.rev})).json()
  const pay={action:'pay',loan:1,bill:'2',rev:second.rev,month:firstMonth,amount:loan.amount}
  const responses=await Promise.all([api(pay),api(pay)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  const state=await (await api()).json()
  assert.equal(state.payments.length,1)
  assert.equal(state.bills[0].rest,0)
  const worker=await mf.getWorker()
  await worker.scheduled({cron:'*/10 * * * *'})
  await worker.scheduled({cron:'*/10 * * * *'})
  const sent=calls.filter(c=>c.method==='sendMessage')
  assert.equal(sent.length,3)
  assert.match(sent[2].body.text,/Другой/)
  assert.doesNotMatch(sent[2].body.text,/Банк/)
})

test('Recurring instalments, February, reminder time and early payment',async()=>{
  const {extend}=await import('../src/ledger.js')
  const s=empty()
  change(s,{...loan,first:'2026-12-31',repeat:true,count:1,minute:30,hour:9,lead:0,total:null},'2026-12-01')
  assert.equal(extend(s,'2026-12-01'),true)
  assert.equal(extend(s,'2026-12-01'),false)
  assert.equal(s.bills[2].due,'2027-02-28')
  assert.equal(s.bills[3].due,'2027-03-31')
  assert.equal(notices(s,{today:'2026-12-31',hour:9,minute:29}).length,0)
  assert.equal(notices(s,{today:'2026-12-31',hour:9,minute:30}).length,1)
  const pay={action:'pay',loan:1,bill:s.bills[1].id,amount:loan.amount,paid:'2026-12-20',time:'12:45'}
  change(s,pay,'2026-12-21')
  assert.equal(s.payments[0].time,pay.time)
  assert.equal(s.bills[1].rest,0)
  assert.equal(s.bills[0].rest,loan.amount)
  change(s,{action:'undo',loan:1,payment:s.payments[0].id},'2026-12-21')
  assert.equal(s.bills[1].rest,loan.amount)
})

test('Custom order, month-end and early next-month reminders',()=>{
 const s=empty()
 const apply=x=>change(s,x,'2024-01-01')
 apply({...loan,remindDay:25,period:'previous'})
 apply({...loan,bank:'Other',remindDay:31,period:'same'})
 const ids=s.loans.map(l=>l.id).reverse()
 apply({action:'reorder',order:ids})
 assert.deepEqual(s.loans.map(l=>l.id),ids)
 assert.throws(()=>apply({action:'reorder',order:[1,1]}))
 const at=today=>notices(s,{today,hour:10})
 assert.match(at('2024-01-25')[0].text,/за февраль 2024/)
 assert.equal(at('2024-01-26').length,0)
 assert.equal(at('2024-02-29').length,1)
 apply({action:'pay',loan:1,bill:3,paid:'2024-01-01',amount:loan.amount})
 assert.equal(at('2024-01-25').length,0)
})

test('Reminder page can change notification time without changing the instalments',()=>{
  const s=empty(), today='2024-01-01'
  change(s,{...loan,repeat:true,remindDay:17,period:'same'},today)
  const bills=structuredClone(s.bills)
  const {id,bank,title,total,currency,monthly,target}=s.loans[0]
  change(s,{action:'edit',loan:id,bank,title,total,currency,remindDay:'25',
    period:'previous',hour:'12',minute:'30',lead:0,resetReminder:false},today)
  assert.deepEqual(s.bills,bills)
  assert.equal(s.loans[0].monthly,monthly)
  assert.equal(s.loans[0].target,target)
  const at=minute=>notices(s,{today:'2024-01-25',hour:12,minute})
  assert.equal(at(29).length,0)
  assert.match(at(30)[0].text,/за февраль 2024/)
})

test('Pay ahead across New Year without submitting a payment date',()=>{
  const s=empty()
  const today='2026-12-20'
  const apply=x=>change(s,x,today)
  apply({action:'add',firstMonth:'2026-12',bank:'Bank',title:'',amount:50000,currency:'UZS',
    remindDay:25,period:'previous',hour:10,minute:0,lead:0})
  extend(s,today)
  const at=()=>notices(s,{today:'2026-12-25',hour:10})
  const mark={action:'pay',loan:1,bill:3,month:'2027-01',amount:20000}
  assert.throws(()=>apply({...mark,month:'2026-12'}))
  apply(mark)
  assert.equal(s.bills[0].rest,50000)
  assert.equal(s.bills[1].rest,30000)
  assert.match(at()[0].text,/за январь 2027/)
  assert.equal(s.payments[0].marked,true)
  apply({...mark,amount:30000})
  assert.equal(at().length,0)
  assert.throws(()=>apply(mark))
  apply({action:'undo',loan:1,payment:s.payments[0].id})
  assert.equal(at().length,1)
})

test('One-off reminders can be set before or after the old due day, muted or reset',()=>{
  const s=empty()
  const apply=x=>change(s,x,'2024-01-01',600)
  apply({...loan,first:'2024-01-01',day:1,remindDay:31,period:'previous'})
  const once={action:'remind',loan:1,bill:3,month:'2024-02',mode:'once',reminder:'2024-02-18',hour:12,minute:30}
  assert.throws(()=>apply({...once,reminder:'2024-01-01',hour:9}))
  apply(once)
  const at=(today,minute=30)=>notices(s,{today,hour:12,minute})
  assert.equal(at('2024-01-31').length,0)
  assert.equal(at('2024-02-18',29).length,0)
  assert.match(at('2024-02-18')[0].text,/за февраль 2024/)
  assert.equal(at('2024-02-19').length,0)
  assert.equal(at('2024-02-29').length,1)
  apply({...once,mode:'off'})
  assert.equal(reminderDate(s.bills[1],s.loans[0]),null)
  apply({...once,mode:'repeat'})
  assert.equal(at('2024-01-31').length,1)
  apply({...once,reminder:'2024-01-15'})
  apply({action:'pay',loan:1,bill:3,month:'2024-02',amount:loan.amount})
  assert.equal(at('2024-01-15').length,0)
})

test('Private document, account isolation, atomic import, reimport and per-user restore',async t=>{
 const out=[]
 const mf=new Miniflare({modules:true,modulesRules:[{type:'ESModule',include:['**/*.js']}],scriptPath:'src/worker.js',compatibilityDate:'2025-10-01',
    d1Databases:['DB'],bindings:{BOT_TOKEN:token},cf:false,
    outboundService:async req=>{
      if(req.url.includes('/file/'))return new Response('demo report')
      const method=req.url.split('/').at(-1)
      const body=await req.json()
      if(method==='sendMessage')out.push(body)
      return Response.json({ok:true,result:method==='getFile'?{file_path:'documents/file_1.html',file_size:11}:true})
    }})
 t.after(()=>mf.dispose())
 const db=await mf.getD1Database('DB')
 const legacy=empty()
 const today=clock().today
 const recurring={...loan,firstMonth:today.slice(0,7),remindDay:Number(today.slice(8)),period:'same'}
 change(legacy,recurring,today)
 extend(legacy,today)
 await db.prepare('CREATE TABLE tracker(id INTEGER PRIMARY KEY,owner INTEGER,url TEXT,rev INTEGER,ledger TEXT)').run()
 await db.prepare('INSERT INTO tracker VALUES(1,123,?,7,?)').bind('https://example.workers.dev',JSON.stringify(legacy)).run()
 const post=(path,data,headers)=>mf.dispatchFetch('https://example.workers.dev/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)})
 const api=(id,data={})=>post('api',data,{'X-Telegram':signed(id)})
 const {createHash}=await import('node:crypto')
 const secret=createHash('sha256').update('credit-tracker-webhook:'+token).digest('hex')
 const upload=(message_id,type='private',file_name='report.html')=>post('telegram',{message:{message_id,
  chat:{id:321,type},from:{id:321},document:{file_name,file_size:11,file_id:'sample'}}},{'X-Telegram-Bot-Api-Secret-Token':secret})
 assert.equal((await (await api(123)).json()).rev,7)
 assert.equal((await api(321)).status,403)
 await upload(1,'group')
 assert.equal(out.length,0)
 await upload(2,'private','foo.pdf')
 assert.match(out.at(-1).text,/html/)
 const issue=async n=>{
  assert.equal((await upload(n)).status,200)
  const ticket=new URL(out.at(-1).reply_markup.inline_keyboard[0][0].web_app.url).searchParams.get('import')
  assert.ok(ticket)
  return ticket
 }
 const ticket=await issue(3)
 const get={action:'downloadReport',ticket}
 assert.equal((await api(123,get)).status,410)
 const raw=await api(321,get)
 if(!raw.ok)assert.fail(await raw.text())
 assert.equal(raw.headers.get('content-type'),'application/octet-stream')
 assert.equal(await raw.text(),'demo report')
 const r=await (await api(321,recurring)).json()
 assert.equal(r.loans.length,1)
 const run=await mf.getWorker()
 await run.scheduled({cron:'*/10 * * * *'})
 await run.scheduled({cron:'*/10 * * * *'})
 assert.deepEqual(out.filter(x=>x.text.startsWith('Напоминание')).map(x=>x.chat_id).sort(),[123,321])
 const report={asOf:'2024-01-01',plans:[{contract:'b'.repeat(64),bank:'OFB',title:'Demo',total:40000,balance:6000,through:'2025-05',amounts:{'2025-01':6000}}]}
 const confirm={action:'importReport',ticket,report,rev:(await (await api(321)).json()).rev}
 assert.equal((await api(123,{...confirm,rev:(await (await api(123)).json()).rev})).status,410)
 const response=await api(321,confirm)
 const added=await response.json()
 assert.equal(response.status,200,added.detail)
 assert.equal(added.loans.length,2)
 assert.equal((await api(321,get)).status,410)
 assert.equal((await api(321,confirm)).status,409)
 const bill=added.bills.find(b=>b.amount===6000)
 const paid=await (await api(321,{action:'pay',rev:added.rev,loan:bill.loan,bill:bill.id,month:'2025-01',amount:6000})).json()
 const again=await (await api(321,{...confirm,ticket:await issue(4),rev:paid.rev})).json()
 assert.equal(again.loans.length,2)
 assert.equal(again.payments.length,1)
 const restore=rev=>api(321,{action:'restorePrevious',rev}).then(r=>r.json())
 const previous=await restore(again.rev)
 assert.equal((await restore(previous.rev)).loans.length,1)
 assert.equal((await (await api(123)).json()).loans.length,1)
 const stale=await issue(5)
 const fresh=await issue(6)
 assert.equal((await api(321,{...get,ticket:stale})).status,410)
 assert.equal((await api(321,{action:'cancelReport',ticket:fresh})).status,200)
 assert.equal((await api(321,{...get,ticket:fresh})).status,410)
})

test('Independent launch signature verifies bot identity and signed fields',async()=>{
 const {telegramProof}=await import('../src/worker.js')
 const {generateKeyPairSync,sign}=await import('node:crypto')
 const pair=generateKeyPairSync('ed25519')
 const pub=pair.publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex')
 const params=new URLSearchParams('user=test&auth_date=1&hash=ignored')
 params.set('signature',sign(null,Buffer.from('42:WebAppData\nauth_date=1\nuser=test'),pair.privateKey).toString('base64url'))
 assert.ok(await telegramProof(params,'42',pub))
 assert.ok(!await telegramProof(params,'41',pub))
 params.set('user','other')
 assert.ok(!await telegramProof(params,'42',pub))
})
