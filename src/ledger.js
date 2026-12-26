export class BadRequest extends Error {
  constructor(message, status=400) { super(message); this.status=status }
}
export function check(condition, message='Проверьте введённые данные', status=400) {
  if (!condition) throw new BadRequest(message, status)
}

// Asia/Tashkent is UTC+5, with no seasonal clock changes.
export function clock(now=Date.now()) {
  const local = new Date(now + 5 * 3600000)
  return {today: local.toISOString().slice(0,10), hour: local.getUTCHours(), minute:local.getUTCMinutes()}
}
export function empty() {
  return {loans:[], bills:[], payments:[], seq:0}
}
function day(value) {
  check(typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    value >= '1900-01-01' && value <= '2300-12-31' &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value,
    'Проверьте дату')
  return value
}
function number(value,min,max) {
  check(typeof value==='number' || (typeof value==='string' && /^-?\d+$/.test(value)))
  const num=Number(value)
  check(Number.isSafeInteger(num) && num>=min && num<=max)
  return num
}
const amount=value=>number(value,1,1e14)
function details(x) {
  check(typeof x.bank==='string' && x.bank.trim() && x.bank.length<=60)
  check(typeof x.title==='string' && x.title.length<=60)
  check(['UZS','RUB','USD','KZT','KGS','EUR','BYN','UAH'].includes(x.currency))
  const rule=x.remindDay==null?{}:{
    remindDay:number(x.remindDay,0,31),previous:x.period==='previous'
  }
  return {...rule,bank:x.bank.trim(),title:x.title.trim(),currency:x.currency,total:x.total?amount(x.total):null,
    minute:number(x.minute??0,0,59),lead:number(x.lead,-1,365),hour:number(x.hour,0,23)}
}
function add(state,x) {
  // Keep old bills readable. For new loans the day is just a storage anchor.
  const monthly=x.firstMonth!=null
  const first=day(monthly?x.firstMonth+'-01':x.first)
  if(monthly)check(x.remindDay!=null)
  check(first<'2250-01-01')
  const count=monthly?1:number(x.count,1,600), target=monthly?1:number(x.day,1,31)
  const loan={id:++state.seq, ...details(x), closed:0}
  if(monthly||x.repeat) Object.assign(loan,{target,monthly:amount(x.amount)})
  state.loans.push(loan)
  const [y,m]=first.split('-').map(Number)
  for(let i=0;i<count;i++){
    const end=new Date(Date.UTC(y,m+i,0))
    end.setUTCDate(Math.min(target,end.getUTCDate()))
    const due=i===0?first:end.toISOString().slice(0,10)
    state.bills.push({id:++state.seq,loan:loan.id,due,amount:amount(x.amount),rest:amount(x.amount),reminder:null})
  }
}
function withDay(month,target){
  const [y,m]=month.split('-').map(Number)
  const end=new Date(Date.UTC(y,m,0))
  end.setUTCDate(Math.min(target,end.getUTCDate()))
  return end.toISOString().slice(0,10)
}
export function extend(state,today){
  const horizon=Number(today.slice(0,4))*12+Number(today.slice(5,7))+12
  const before=state.seq
  for(const l of state.loans){
    if(l.closed || !l.monthly) continue
    const last=state.bills.filter(b=>b.loan===l.id).at(-1)
    const [y,m]=last.due.split('-').map(Number)
    for(let i=y*12+m;i<horizon;i++){
      const due=withDay(new Date(Date.UTC(Math.floor(i/12),i%12,1)).toISOString().slice(0,7),l.target)
      state.bills.push({id:++state.seq,loan:l.id,due,amount:l.monthly,rest:l.monthly,reminder:null})
    }
  }
  if(before===state.seq)return false
  state.bills.sort((a,b)=>a.due.localeCompare(b.due))
  return true
}
export function change(state,x,today,localTime) {
  const loan=state.loans.find(l=>l.id===x.loan)
  if(x.action==='reorder'){
    const ids=x.order
    check(Array.isArray(ids) && ids.length===state.loans.length && new Set(ids).size===ids.length &&
      state.loans.every(l=>ids.includes(l.id)),'Обновите список кредитов')
    const loans=new Map(state.loans.map(l=>[l.id,l]))
    state.loans=ids.map(id=>loans.get(id))
    state.sorted=true
    return
  }
  if(x.action==='add') add(state,x)
  else {
    check(loan,'Кредит не найден')
    if(x.action==='archive') loan.closed=1-loan.closed
    else if(x.action==='undo'){
      const i=state.payments.findIndex(p=>p.loan===loan.id && p.id===x.payment)
      check(i>=0,'Запись не найдена')
      const [p]=state.payments.splice(i,1)
      if(p.bill) state.bills.find(b=>b.id===p.bill).rest+=p.amount
    } else {
      check(!loan.closed,'Кредит в архиве')
      if(x.action==='statement'){
        check(loan.statement&&/^\d{4}-\d{2}$/.test(x.month)&&x.month<=loan.through)
        const due=day(x.month+'-01')
        check(!state.bills.some(b=>b.loan===loan.id&&b.due.startsWith(x.month)),'Взнос за этот месяц уже есть')
        const value=amount(x.amount)
        state.bills.push({id:++state.seq,loan:loan.id,due,amount:value,rest:value,reminder:null})
      }else if(x.action==='edit') {
        check(x.currency===loan.currency)
        Object.assign(loan,details(x))
        if(x.monthly&&!loan.asOf){
          const target=number(x.day??loan.target??1,1,31), monthly=amount(x.monthly)
          if(loan.monthly) Object.assign(loan,{target,monthly})
          for(const b of state.bills){
            if(b.loan!==loan.id || b.due.slice(0,7)<today.slice(0,7) || b.rest!==b.amount) continue
            if(x.resetDay) b.due=withDay(b.due.slice(0,7),target)
            if(x.resetAmount) b.rest=b.amount=monthly
            if(x.resetDay || x.resetReminder) b.reminder=null
          }
        }
      } else {
        const id=number(x.bill,0,state.seq)
        const bill=state.bills.find(b=>b.id===id && b.loan===loan.id)
        check(bill || (x.action==='pay' && !id))
        if(x.month!=null)check(bill&&bill.due.slice(0,7)===x.month,'Выберите месяц заново')
        if(x.action==='remind'){
          check(bill&&bill.rest,'Этот месяц уже оплачен')
          check(['once','off','repeat'].includes(x.mode))
          if(x.mode==='once'){
            const date=day(x.reminder)
            const minutes=number(x.hour,0,23)*60+number(x.minute,0,59)
            check(date>today || (date===today && (localTime==null || minutes>localTime)),
              'Выберите будущее время по Ташкенту')
            Object.assign(bill,{reminder:date,reminderMinutes:minutes})
          }else{
            bill.reminder=null
            delete bill.reminderMinutes
          }
          bill.muted=x.mode==='off'
          return
        }
        const sum=amount(x.amount)
        if(x.action==='adjust'){
          const due=day(x.due??bill.due), reminder=x.reminder?day(x.reminder):null
          check(due.slice(0,7)===bill.due.slice(0,7),'Месяц взноса нельзя изменить')
          const paid=bill.amount-bill.rest
          check(sum>=paid,'Уже внесено больше этой суммы')
          check(!state.bills.some(b=>b.loan===loan.id && b.id!==id && b.due===due),
            'На эту дату уже назначен взнос')
          if(x.reminder!==undefined && reminder!==bill.reminder){
            bill.reminder=reminder
            delete bill.reminderMinutes
            delete bill.muted
          }
          if(sum!==bill.amount)delete bill.forecast
          Object.assign(bill,{due,amount:sum,rest:sum-paid})
        } else if(x.action==='pay'){
          const marked=x.month!=null
          const paid=marked?today:day(x.paid)
          check(paid<=today,'Будущую дату оплаты указать нельзя')
          if(bill){
            check(sum<=bill.rest,'Сумма больше остатка взноса. Запишите разницу отдельно')
            bill.rest-=sum
          }
          const time=x.time||''
          check(!time || /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
          state.payments.push({time,...(marked?{marked:true}:{}),id:++state.seq,loan:loan.id,bill:id||null,paid,
            amount:sum,note:String(x.note||'').slice(0,160)})
          state.payments.sort((a,b)=>b.paid.localeCompare(a.paid)||b.id-a.id)
        } else check(false)
      }
    }
  }
  state.bills.sort((a,b)=>a.due.localeCompare(b.due))
  for(const rows of [state.bills,state.payments]){
    check(Number.isSafeInteger(rows.reduce((s,b)=>s+b.amount,0)),'Превышен диапазон сумм')
  }
}

export function reminderDate(b,l){
  if(b.muted)return null
  if(b.reminder)return b.reminder
  if(l.remindDay===0)return null
  if(l.remindDay){
    const [y,m]=b.due.split('-').map(Number)
    const period=new Date(Date.UTC(y,m-(l.previous?2:1),1)).toISOString().slice(0,7)
    return withDay(period,l.remindDay)
  }
  return l.lead<0?null:new Date(Date.parse(b.due)-l.lead*86400000).toISOString().slice(0,10)
}

export function notices(state,{today,hour,minute=0}) {
  const loans=new Map(state.loans.map(l=>[l.id,l]))
  const result=[]
  for(const bill of state.bills){
    const l=loans.get(bill.loan)
    const at=bill.reminderMinutes??(l.hour*60+(l.minute||0))
    if(l.closed || !bill.rest || hour*60+minute<at) continue
    const start=reminderDate(bill,l)
    if(start!==today)continue
    const month=new Date(bill.due).toLocaleDateString('ru-RU',{month:'long',timeZone:'UTC'})
    const value=(bill.rest/100).toLocaleString('ru-RU',{maximumFractionDigits:2})
    result.push({
      key:bill.id+'-'+start,
      text:'Напоминание за '+month+' '+bill.due.slice(0,4)+'\n'+
        [l.bank,l.title].filter(Boolean).join(' · ')+'\nОсталось '+value+' '+(l.currency==='UZS'?'сум':l.currency)
    })
  }
  return result
}
