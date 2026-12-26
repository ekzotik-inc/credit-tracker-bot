import {test} from 'node:test'
import assert from 'node:assert/strict'
import {change,empty,extend,notices} from '../src/ledger.js'
import {replacePlan} from '../src/plans.js'

const today='2025-04-10'
const input={action:'add',bank:'Demo',title:'A',firstMonth:'2025-05',currency:'UZS',hour:8,minute:20,remindDay:18,lead:0,period:'previous',amount:10000}
const plan={bank:'Demo app',title:'A',aliases:['demo'],total:50000,balance:20000,through:'2025-06',
  statement:false,reference:10200,amounts:{'2025-05':10200,'2025-06':9800}}
const manifest={asOf:today,first:'2025-05',plans:[plan,{...plan,title:'B',reference:6000,amounts:{'2025-05':6000}}]}
test('Match a payment by lender and amount, never by list position',()=>{
 const old=empty()
 change(old,{...input,amount:6000},today)
 change(old,input,today)
 extend(old,today)
 change(old,{action:'pay',loan:3,bill:4,month:'2025-05',amount:10000},today)
 const copy=structuredClone(old)
 const s=replacePlan(old,manifest)
 assert.deepEqual(old,copy)
 assert.equal(s.loans.find(l=>l.id===3).title,'A')
 assert.equal(s.bills.find(b=>b.id===4).rest,0)
 assert.equal(s.payments[0].amount,10000)
 assert.equal(s.bills.length,3)
 assert.equal(extend(s,'2028-04-01'),false)
 assert.equal(notices(s,{today:'2025-04-18',hour:9}).length,1)
 assert.equal(s.bills.find(b=>b.due==='2025-06-01').rest,9800)
})
test('Ambiguous matches stay in the backup, never transfer their paid status',()=>{
 const old=empty()
 change(old,input,today)
 change(old,{action:'pay',loan:1,bill:2,month:'2025-05',amount:10000},today)
 const s=replacePlan(old,{...manifest,plans:[plan,plan]})
 assert.equal(s.payments.length,0)
 assert.ok(s.bills.every(b=>b.amount===b.rest))
 assert.equal(s.loans.length,2)
})
test('A statement card does not turn the limit into monthly debt',()=>{
 const s=replacePlan(empty(),{...manifest,plans:[{...plan,statement:true,amounts:{},reference:null}]})
 assert.equal(s.bills.length,0)
 const add={action:'statement',month:'2025-05',loan:1,amount:3000}
 change(s,add,today)
 assert.throws(()=>change(s,add,today))
 assert.equal(s.bills[0].rest,3000)
 assert.equal(s.bills.length,1)
})
