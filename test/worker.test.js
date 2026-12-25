import { test } from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {Miniflare} from 'miniflare'
import {clock,change,empty,notices} from '../src/ledger.js'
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
  assert.equal(notices(s,{today:'2024-02-29',hour:10}).length,1)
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
  assert.equal((await api({},124)).status,403)
  assert.equal((await api(loan)).status,200)
  const pay={action:'pay',loan:1,bill:'2',rev:1,paid:'2023-12-01',amount:loan.amount}
  const responses=await Promise.all([api(pay),api(pay)])
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409])
  const state=await (await api()).json()
  assert.equal(state.payments.length,1)
  assert.equal(state.bills[0].rest,0)
  const worker=await mf.getWorker()
  await worker.scheduled({cron:'*/10 * * * *'})
  await worker.scheduled({cron:'*/10 * * * *'})
  const sent=calls.filter(c=>c.method==='sendMessage')
  assert.equal(sent.length,2)
  assert.match(sent[1].body.text,/29.02.2024/)
  assert.doesNotMatch(sent[1].body.text,/31.01.2024/)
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
 assert.match(at('2024-01-25')[0].text,/29.02.2024/)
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
  assert.match(at(30)[0].text,/29.02.2024/)
})
