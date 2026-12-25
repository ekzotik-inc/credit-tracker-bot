export class BadRequest extends Error {
  constructor(message, status=400) { super(message); this.status=status }
}
export function check(condition, message='Проверьте введённые данные', status=400) {
  if (!condition) throw new BadRequest(message, status)
}

// Asia/Tashkent is UTC+5, with no seasonal clock changes.
export function clock(now=Date.now()) {
  const local = new Date(now + 5 * 3600000)
  return {today: local.toISOString().slice(0,10), hour: local.getUTCHours()}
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
  return {bank:x.bank.trim(),title:x.title.trim(),currency:x.currency,total:amount(x.total),
    lead:number(x.lead,-1,365),hour:number(x.hour,0,23)}
}
function add(state,x) {
  const first=day(x.first)
  check(first<'2250-01-01')
  const count=number(x.count,1,600), target=number(x.day,1,31)
  const loan={id:++state.seq, ...details(x), closed:0}
  state.loans.push(loan)
  const [y,m]=first.split('-').map(Number)
  for(let i=0;i<count;i++){
    const end=new Date(Date.UTC(y,m+i,0))
    end.setUTCDate(Math.min(target,end.getUTCDate()))
    const due=i===0?first:end.toISOString().slice(0,10)
    state.bills.push({id:++state.seq,loan:loan.id,due,amount:amount(x.amount),rest:amount(x.amount),reminder:null})
  }
}
export function change(state,x,today) {
  const loan=state.loans.find(l=>l.id===x.loan)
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
      if(x.action==='edit') {
        check(x.currency===loan.currency)
        Object.assign(loan,details(x))
      } else {
        const id=number(x.bill,0,state.seq)
        const bill=state.bills.find(b=>b.id===id && b.loan===loan.id)
        check(bill || (x.action==='pay' && !id))
        const sum=amount(x.amount)
        if(x.action==='adjust'){
          const due=day(x.due), reminder=x.reminder?day(x.reminder):null
          check(!reminder || reminder<=due,'Напоминание должно быть не позднее срока платежа')
          const paid=bill.amount-bill.rest
          check(sum>=paid,'Уже внесено больше этой суммы')
          check(!state.bills.some(b=>b.loan===loan.id && b.id!==id && b.due===due),
            'На эту дату уже назначен взнос')
          Object.assign(bill,{due,reminder,amount:sum,rest:sum-paid})
        } else if(x.action==='pay'){
          const paid=day(x.paid)
          check(paid<=today,'Будущую дату оплаты указать нельзя')
          if(bill){
            check(sum<=bill.rest,'Сумма больше остатка взноса. Запишите разницу отдельно')
            bill.rest-=sum
          }
          state.payments.push({id:++state.seq,loan:loan.id,bill:id||null,paid,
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

export function notices(state,{today,hour}) {
  const loans=new Map(state.loans.map(l=>[l.id,l]))
  const result=[]
  for(const bill of state.bills){
    const l=loans.get(bill.loan)
    if(l.closed || !bill.rest || hour<l.hour || (l.lead<0 && !bill.reminder)) continue
    const start=bill.reminder || new Date(Date.parse(bill.due)-l.lead*86400000).toISOString().slice(0,10)
    if(start>today) continue
    const label=bill.due<today?'Срок прошёл':bill.due===today?'Сегодня срок оплаты':'Скоро платёж'
    const value=(bill.rest/100).toLocaleString('ru-RU',{maximumFractionDigits:2})
    result.push({
      key:bill.id+'-'+(today<bill.due?start:today),
      text:label+' · '+bill.due.split('-').reverse().join('.')+'\n'+
        [l.bank,l.title].filter(Boolean).join(' · ')+'\nОсталось '+value+' '+(l.currency==='UZS'?'сум':l.currency)
    })
  }
  return result
}
