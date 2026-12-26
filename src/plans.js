import {nextWake} from './journals.js'
import {check,empty} from './ledger.js'

const monthOf=b=>b.due.slice(0,7)
const norm=name=>name.toLowerCase().replace(/[^a-zа-яё0-9]/gi,'').replace(/\d+$/,'')
const money=n=>Number.isSafeInteger(n)&&n>0&&n<=1e14

// Accept only an unambiguous match. Two loans with the same brand must
// also have distinct monthly amounts, independent of their display order.
function matchPrevious(state,plans){
  const candidates=new Map()
  const matchedIds=new Set(state.loans.map(l=>l.contract).filter(Boolean))
  const remaining=plans.filter(p=>!matchedIds.has(p.contract))
  for(const l of state.loans){
    if(l.currency!=='UZS')continue
    if(l.contract){
      const exact=plans.find(p=>p.contract===l.contract)
      if(exact)candidates.set(exact,l)
      continue
    }
    if(l.closed)continue
    const amount=l.monthly||state.bills.find(b=>b.loan===l.id)?.amount
    const options=remaining.filter(p=>[p.bank,...p.aliases].some(a=>norm(a)===norm(l.bank)))
    const same=options.filter(p=>l.asOf&&p.total===l.total&&p.through===l.through&&p.statement===l.statement)
    const near=same.length===1?same:options.filter(p=>{
      if(l.asOf)return false
      const ref=p.reference
      return ref&&amount&&Math.abs(amount-ref)/ref<=0.16
    })
    if(near.length===1){
      const p=near[0]
      candidates.set(p,candidates.has(p)?null:l)
    }
  }
  return candidates
}

export function replacePlan(old,manifest,merge=false){
  const {asOf,plans}=manifest
  const state={...empty(),seq:old.seq,sorted:true,imported:asOf}
  const matches=matchPrevious(old,plans)
  const ordered=plans.slice().sort((a,b)=>{
    const rank=p=>matches.get(p)?old.loans.indexOf(matches.get(p)):Infinity
    return rank(a)-rank(b)
  })
  const matched=new Set([...matches.values()].filter(Boolean).map(l=>l.id))
  const others=old.loans.filter(l=>!matched.has(l.id)&&(l.closed||merge))
  const retained=new Set(others.map(l=>l.id))
  const keep=new Set(retained)
  for(const p of ordered){
    const prev=matches.get(p)
    const loan={id:prev?.id??++state.seq,bank:p.bank,title:p.title,currency:'UZS',closed:0,
      contract:p.contract,total:p.total,balance:p.balance,asOf,through:p.through,statement:p.statement,
      hour:prev?.hour??10,minute:prev?.minute??0,lead:prev?.lead??-1,
      remindDay:prev?.remindDay??0,previous:prev?.previous??true}
    check(money(loan.total)&&(loan.balance===0||money(loan.balance))&&loan.bank&&loan.title)
    state.loans.push(loan)
    if(prev)keep.add(prev.id)
    const prior=prev?old.bills.filter(b=>b.loan===prev.id):[]
    const schedule=new Map(Object.entries(p.amounts))
    for(const b of prior){
      const key=monthOf(b)
      // Existing payments are facts. A forecast cannot replace them.
      if(b.rest<b.amount || key<manifest.first || (prev.asOf&&!b.forecast)){
        state.bills.push({...b})
        schedule.delete(key)
      }
    }
    for(const [key,value] of schedule){
      check(money(value)&&/^\d{4}-\d\d$/.test(key)&&key>=manifest.first&&key<=p.through)
      const existing=prior.find(b=>monthOf(b)===key)
      const b=existing?{...existing}:{id:++state.seq,loan:loan.id,due:key+'-01',reminder:null}
      if(prev&&prev.remindDay==null&&prev.lead>=0&&existing&&!b.reminder){
        b.reminder=new Date(Date.parse(existing.due)-prev.lead*86400000).toISOString().slice(0,10)
      }
      state.bills.push({...b,amount:value,rest:value,forecast:true})
    }
  }
  state.loans.push(...others)
  if(merge){
    const rank=new Map(old.loans.map((l,i)=>[l.id,i]))
    state.loans.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))
  }
  state.bills.push(...old.bills.filter(b=>retained.has(b.loan)))
  state.bills.sort((a,b)=>a.due.localeCompare(b.due))
  state.payments=old.payments.filter(p=>keep.has(p.loan))
  const billLoans=new Map(state.bills.map(b=>[b.id,b.loan]))
  check(state.payments.every(p=>!p.bill||billLoans.get(p.bill)===p.loan))
  check(Number.isSafeInteger(state.bills.reduce((n,b)=>n+b.amount,0)))
  check(new Set(state.loans.map(l=>l.id)).size===state.loans.length)
  check(new Set(state.bills.map(b=>b.id)).size===state.bills.length)
  return state
}

// Store the previous ledger in D1 in the same transaction as its replacement.
// The unique backup key also prevents applying a migration twice.
export async function swapLedger(db,row,state,reason,ticket){
  const ledger=JSON.stringify(state)
  check(new TextEncoder().encode(ledger).length<1800000,'Недостаточно места для импорта')
  const condition='rev=? AND owner=?'+(ticket?' AND EXISTS (SELECT 1 FROM uploads WHERE owner=journals.owner AND id=? AND expires>?)':'')
  const params=[row.rev,row.owner,...(ticket?[ticket,Date.now()]:[])]
  const results=await db.batch([
    db.prepare('INSERT INTO ledger_backups (owner,reason,rev,ledger) SELECT owner,?,rev,ledger FROM journals WHERE '+condition)
      .bind(reason,...params),
    db.prepare('UPDATE journals SET ledger=?,wake=?,rev=rev+1 WHERE '+condition)
      .bind(ledger,nextWake(state),...params),
    ...(ticket?[db.prepare('DELETE FROM uploads WHERE owner=? AND id=? AND changes()=1').bind(row.owner,ticket)]:[])
  ])
  check(results[1].meta.changes===1,'Данные изменились. Обновите страницу.',409)
}
