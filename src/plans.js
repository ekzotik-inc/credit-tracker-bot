import {check,empty} from './ledger.js'

const monthOf=b=>b.due.slice(0,7)
const norm=name=>name.toLowerCase().replace(/[^a-zа-яё0-9]/gi,'').replace(/\d+$/,'')
const money=n=>Number.isSafeInteger(n)&&n>0&&n<=1e14

// Accept only an unambiguous match. Two loans with the same brand must
// also have distinct monthly amounts, independent of their display order.
function matchPrevious(state,plans){
  const candidates=new Map()
  for(const l of state.loans){
    if(l.closed || l.currency!=='UZS')continue
    const amount=l.monthly||state.bills.find(b=>b.loan===l.id)?.amount
    const options=plans.filter(p=>[p.bank,...p.aliases].some(a=>norm(a)===norm(l.bank)))
    const near=options.filter(p=>{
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

export function replacePlan(old,manifest){
  const {asOf,plans}=manifest
  const state={...empty(),seq:old.seq,sorted:true,imported:asOf}
  const matches=matchPrevious(old,plans)
  const ordered=plans.slice().sort((a,b)=>{
    const rank=p=>matches.get(p)?old.loans.indexOf(matches.get(p)):Infinity
    return rank(a)-rank(b)
  })
  const keep=new Set(old.loans.filter(l=>l.closed).map(l=>l.id))
  for(const p of ordered){
    const prev=matches.get(p)
    const loan={id:prev?.id??++state.seq,bank:p.bank,title:p.title,currency:'UZS',closed:0,
      total:p.total,balance:p.balance,asOf,through:p.through,statement:p.statement,
      hour:prev?.hour??10,minute:prev?.minute??0,lead:prev?.lead??-1,
      remindDay:prev?.remindDay??0,previous:prev?.previous??true}
    check(money(loan.total)&&money(loan.balance)&&loan.bank&&loan.title)
    state.loans.push(loan)
    if(prev)keep.add(prev.id)
    const prior=prev?old.bills.filter(b=>b.loan===prev.id):[]
    const schedule=new Map(Object.entries(p.amounts))
    for(const b of prior){
      const key=monthOf(b)
      // Existing payments are facts. A forecast cannot replace them.
      if(b.rest<b.amount || key<manifest.first){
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
  state.loans.push(...old.loans.filter(l=>l.closed))
  state.bills.push(...old.bills.filter(b=>old.loans.some(l=>l.id===b.loan&&l.closed)))
  state.bills.sort((a,b)=>a.due.localeCompare(b.due))
  state.payments=old.payments.filter(p=>keep.has(p.loan))
  check(state.payments.every(p=>!p.bill||state.bills.some(b=>b.id===p.bill&&b.loan===p.loan)))
  check(new Set(state.loans.map(l=>l.id)).size===state.loans.length)
  check(new Set(state.bills.map(b=>b.id)).size===state.bills.length)
  return state
}

// Store the previous ledger in D1 in the same transaction as its replacement.
// The unique backup key also prevents applying a migration twice.
export async function swapLedger(db,row,state,reason){
  const ledger=JSON.stringify(state)
  check(new TextEncoder().encode(ledger).length<1800000,'Недостаточно места для импорта')
  const condition='id=1 AND rev=? AND owner=?'
  const results=await db.batch([
    db.prepare('INSERT INTO ledger_backups (owner,reason,rev,ledger) SELECT owner,?,rev,ledger FROM tracker WHERE '+condition)
      .bind(reason,row.rev,row.owner),
    db.prepare('UPDATE tracker SET ledger=?,rev=rev+1 WHERE '+condition)
      .bind(ledger,row.rev,row.owner)
  ])
  check(results[1].meta.changes===1,'Данные изменились. Обновите страницу.',409)
}
