'use strict'
const tg=window.Telegram?.WebApp
tg?.ready()
tg?.expand()
const $=q=>document.querySelector(q), view=$('#view'), modal=$('dialog'), form=$('form')
const paths={
 bank:'M2 9l10-6 10 6H2m3 3v6m5-6v6m4-6v6m5-6v6M2 21h20',
 wallet:'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6m18 6h-5a2 2 0 0 0 0 4h5',
 calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-12 5 3 3 5-5',
 history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
 plus:'M5 12h14M12 5v14',close:'M6 6l12 12M6 18 18 6',prev:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6'
}
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[k]}"/></svg>`
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=d=>d.split('-').reverse().join('.')
const money=(n,c=currency)=>c==='UZS'?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n/100)+' сум':new Intl.NumberFormat('ru-RU',{style:'currency',currency:c,minimumFractionDigits:0,maximumFractionDigits:2}).format(n/100)
const sum=(a,key='amount')=>a.reduce((s,i)=>s+i[key],0)
const decimal=n=>n?String(n/100).replace('.',','):''
const currencies=['UZS','RUB','KZT','USD','EUR','BYN','KGS','UAH']
let db,month,currency,tab=0,timer,busy=false
function loan(id){return db.loans.find(l=>l.id===id)}
function nameOf(l){return esc(l.bank)+(l.title?' · '+esc(l.title):'')}
async function api(data={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram':tg?.initData||''},body:JSON.stringify({...data,rev:db?.rev})})
 if(!r.ok)throw Error((await r.json()).detail||'Ошибка подключения')
 db=await r.json()
 month??=db.today.slice(0,7)
}
function move(n){
 const d=new Date(month+'-01T00:00Z')
 d.setUTCMonth(d.getUTCMonth()+n)
 month=n?d.toISOString().slice(0,7):db.today.slice(0,7)
 render()
}
const field=(label,key,val='',type='text',attrs='required')=>`<label>${label}<input name="${key}" type="${type}" value="${esc(val)}" ${attrs}></label>`
const amount=(label,key,val)=>field(label,key,decimal(val),'text','required inputmode="decimal" maxlength="17"')
const select=(label,key,options)=>`<label>${label}<select name="${key}">${options}</select></label>`
const opt=(val,text,on)=>`<option value="${val}" ${on?'selected':''}>${text}</option>`
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const easing='cubic-bezier(.2,.78,.22,1)'
function animate(el,frames,duration=280,delay=0){
 if(!el?.animate || reduced.matches)return
 return el.animate(frames,{duration,delay,easing,fill:'backwards'})
}
function enter(el,y,delay=0){
 animate(el,[{opacity:0,transform:'translateY('+y+'px)'},{opacity:1,transform:'none'}],310,delay)
}
let previousMonth,closing=false
function transition(action,id){
 const first=!previousMonth
 const direction=previousMonth<month?1:-1
 const switched=previousMonth!==month
 previousMonth=month
 if(reduced.matches)return
 if(first)enter($('.hero'),12)
 else if(switched)enter($('.switch button:nth-child(2)'),direction*9)
 enter($('.big'),direction*12)
 enter($('.sub'),direction*8,35)
 enter($('.empty'),14,60)
 if(first||switched||!action){
   const cards=view.querySelectorAll('article')
   for(let i=0;i<Math.min(8,cards.length);i++){
     enter(cards[i],first?20:direction*12,(first?85:15)+i*36)
   }
 }else{
   const card=view.querySelector('[data-loan="'+id+'"]')
   if(!card)return
   enter(card,8)
   if(action==='pay'){
     animate(card.querySelector('.info span'),[
       {opacity:0,transform:'scale(.75)'},{opacity:1,transform:'scale(1.08)'},{transform:'scale(1)'}
     ],390,90)
     card.classList.add('confirmed')
   }
 }
}
async function dismiss(){
 if(closing||!modal.open)return
 closing=true
 modal.classList.add('leaving')
 const out=animate(modal,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(32px)'}],165)
 if(out)await out.finished.catch(()=>{})
 modal.close()
 modal.classList.remove('leaving')
 closing=false
}
modal.addEventListener('cancel',event=>{
 event.preventDefault()
 if(!busy)dismiss()
})

function sheet(title,content,button,action,params={},message='Сохранено'){
 if(busy||closing)return
 const nested=modal.open
 form.innerHTML=`<div class="row"><h2>${title}</h2><button type="button" aria-label="Закрыть" class="icon" onclick="if(!busy)dismiss()">${icon('close')}</button></div>${content}<p class="danger" role="alert"></p>${button?`<button class="primary full" type="submit">${button}</button>`:''}`
 form.onsubmit=async ev=>{
 ev.preventDefault()
 if(busy||closing||!action)return
 busy=true
 const submit=form.querySelector('[type=submit]')
 submit.disabled=true
 try{
 const data=Object.fromEntries(new FormData(form))
 for(const key of ['amount','total'])if(data[key]!=null){
 if(key==="total"&&!data.total){data.total=null;continue}
 const value=data[key].replace(/\s/g,'').replace(',','.')
 if(!/^\d+([.]\d{1,2})?$/.test(value)||Number(value)<=0)throw Error('Укажите положительную сумму, например 1200,50')
 data[key]=Math.round(Number(value)*100)
 }
 if(data.clock){[data.hour,data.minute]=data.clock.split(":")}
 if(action==="add"){data.day=Number(data.first.slice(-2));data.repeat=true;data.count=1}
 if(action==="edit"){data.monthly=data.amount;data.resetDay=Number(data.day)!==params.oldDay;data.resetAmount=data.amount!==params.oldAmount}
 if(action==='add'||action==='edit'){
   if(data.remindDay==='legacy'){delete data.remindDay;data.lead=loan(params.loan).lead}
   else data.lead=Number(data.remindDay)?0:-1
   data.resetReminder=false
 }
 if(action==='reorder')data.order=Array.from(form.querySelectorAll('[data-sort]'),el=>Number(el.dataset.sort))
 await api({action,...params,...data})
 if(action==='add'){currency=data.currency;month=data.first.slice(0,7);tab=0}
 if(action==='adjust')month=data.due.slice(0,7)
 if(action==='pay'&&Number(data.bill)){month=db.bills.find(b=>b.id===Number(data.bill)).due.slice(0,7)}
 await dismiss()
 render(action,action==='add'?db.loans.at(-1).id:params.loan)
 if(tg?.isVersionAtLeast?.('6.1'))tg.HapticFeedback.notificationOccurred('success')
 clearTimeout(timer);$('#toast').textContent=message;timer=setTimeout(()=>$('#toast').textContent='',2500)
 }catch(e){form.querySelector('[role=alert]').textContent=e.message}
 finally{busy=false;submit.disabled=false}
 }
 if(!nested)modal.showModal()
 modal.scrollTop=0
 if(nested)enter(form,10)
 else animate(modal,[{opacity:0,transform:'translateY(45px)'},{opacity:1,transform:'none'}],290)
}
paths.sort='M7 20V4m-4 4 4-4 4 4M17 4v16m-4-4 4 4 4-4'
paths.bell='M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM10 20q2 2 4 0'
paths.tick='M4 12l5 5L20 6'
paths.more='M4 12h.1M12 12h.1M20 12h.1'
const pad=n=>String(n).padStart(2,'0')
const dateLabel=d=>new Date(d).toLocaleDateString('ru',{day:'numeric',month:'long',timeZone:'UTC'})
const monthLabel=m=>new Date(m+'-01').toLocaleDateString('ru',{month:'long',timeZone:'UTC'}).replace(/^./,c=>c.toUpperCase())
const billsFor=id=>db.bills.filter(b=>b.loan===id)
const bill=id=>db.bills.find(b=>b.id===id)
const payDate=p=>fmt(p.paid)+(p.time?' · '+p.time:'')
const nextMonth=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5),1)).toISOString().slice(0,7)
function reminder(b,l){
 if(l.remindDay!=null)return b.notify?dateLabel(b.notify)+' · '+pad(l.hour)+':'+pad(l.minute||0):'Выключено'
 if(!b.reminder && l.lead<0)return 'Выключено'
 const start=b.reminder||new Date(Date.parse(b.due)-l.lead*86400000).toISOString().slice(0,10)
 return dateLabel(start<db.today && b.due>=db.today?b.due:start)+' · '+pad(l.hour)+':'+pad(l.minute||0)
}
function card(l,b){
 const p=b&&db.payments.find(p=>p.bill===b.id)
 const done=b&&!b.rest, late=b&&b.rest&&b.due<db.today
 const next=billsFor(l.id).find(i=>i.due.startsWith(nextMonth(month)))
 const status=!b?'Нет взноса':done?'Оплачено':late?'Просрочено':p?'Частично':'Не оплачено'
 return `<article data-loan="${l.id}" class="c${l.id%4}">
 <button class="top" onclick="details(${l.id},${b?.id||0})">
 <span class="badge">${icon('bank')}</span>
 <span class="grow"><strong>${esc(l.bank)}</strong><small>${esc(l.title)||'Кредит'}${l.total?' · '+money(l.total):''}</small></span>
 <span class="dots">${icon('more')}</span></button>
 ${b?`<div class="row info"><b>${money(b.amount)}</b><span class="${done?'green':late?'red':'peach'}">${done?'✓ ':''}${status}</span></div>
 <div class="row bottom"><button class="when" onclick="adjust(${b.id})">
 <span>${icon('calendar')}${dateLabel(b.due)}</span>
 <span>${icon(done?'tick':'bell')}${done&&p?payDate(p):reminder(b,l)}</span></button>
 ${done?next?`<button class="future ${next.rest?'':'paid'}" onclick="move(1)">${monthLabel(nextMonth(month))} ${next.rest?'· Не оплачено':'✓ Оплачено'}</button>`:'':`<button class="pay" onclick="pay(${b.id})">${p?'Осталось '+money(b.rest):'Я оплатил'}</button>`}</div>`:`<small>${status} за этот месяц</small>`}
 </article>`
}
function sortLoans(){
 const visible=new Set([...view.querySelectorAll('article[data-loan]')].map(el=>Number(el.dataset.loan)))
 const all=[...Array.from(visible,loan),...db.loans.filter(l=>!l.closed&&!visible.has(l.id)),...db.loans.filter(l=>l.closed)]
 sheet('Порядок кредитов', '<div class="sortlist">'+all.map(l=>`<div class="sortrow" data-sort="${l.id}" ${l.closed?'hidden':''}>
 <div class="grow"><strong>${nameOf(l)}</strong><small>${l.currency}</small></div>
 <button type="button" aria-label="Вверх" onclick="shiftLoan(this,-1)">${icon('prev')}</button>
 <button type="button" aria-label="Вниз" onclick="shiftLoan(this,1)">${icon('next')}</button></div>`).join('')+'</div>',
 'Сохранить порядок','reorder',{},'Порядок сохранён')
 sortButtons()
}
function sortButtons(){
 const rows=form.querySelectorAll('.sortrow:not([hidden])')
 rows.forEach((r,i)=>{
   r.children[1].disabled=i===0
   r.children[2].disabled=i===rows.length-1
 })
}
function shiftLoan(button,dir){
 if(busy)return
 const row=button.closest('.sortrow')
 const other=dir<0?row.previousElementSibling:row.nextElementSibling
 if(!other||other.hidden)return
 const old=row.offsetTop,adjacent=other.offsetTop
 if(dir<0)other.before(row)
 else other.after(row)
 sortButtons()
 enter(row,old-row.offsetTop)
 enter(other,adjacent-other.offsetTop)
 row.scrollIntoView({block:'nearest'})
}
function render(action,id){
 const active=db.loans.filter(l=>!l.closed)
 const cs=[...new Set(active.map(l=>l.currency))]
 if(!cs.includes(currency))currency=cs[0]||'UZS'
 const list=active.filter(l=>l.currency===currency)
 const due=db.bills.filter(b=>b.due.startsWith(month)&&list.includes(loan(b.loan)))
 const other=list.filter(l=>!due.some(b=>b.loan===l.id))
 const left=sum(due,'rest')
 const prev=db.bills.find(b=>b.due<db.today&&b.rest&&list.includes(loan(b.loan))&&b.due.slice(0,7)<month)
 view.innerHTML=`<header><button aria-label="История и архив" onclick="historySheet()">${icon('history')}</button>МОИ КРЕДИТЫ<button aria-label="Добавить кредит" onclick="edit()">${icon('plus')}</button></header>
 <section class="hero">
 <div class="switch"><button aria-label="Предыдущий месяц" onclick="move(-1)">${icon('prev')}</button><button onclick="move(0)">${monthLabel(month)} ${month.slice(0,4)}</button><button aria-label="Следующий месяц" onclick="move(1)">${icon('next')}</button></div>
 <div class="caption">Осталось внести</div><div class="big">${money(left)}</div>
 <div class="sub">Всего за месяц · ${money(sum(due))}</div></section>
 ${cs.length>1?cs.map(c=>`<button class="chip ${currency===c?'on':''}" onclick="currency='${c}';render()">${c}</button>`).join(''):''}
 <div class="row heading"><h2>Кредиты <em>${list.length}</em></h2><div class="tools">${active.length>1?'<button class="link" onclick="sortLoans()">'+icon('sort')+' Порядок</button>':''}<button class="link" onclick="edit()">${icon('plus')} Добавить</button></div></div>
 ${prev?`<button class="red" onclick="month='${prev.due.slice(0,7)}';render()">Просрочено · ${fmt(prev.due)} →</button>`:''}
 ${(db.sorted?list.map(l=>{const rows=due.filter(b=>b.loan===l.id);return rows.length?rows.map(b=>card(l,b)).join(''):card(l)}).join(''):due.map(b=>card(loan(b.loan),b)).join('')+other.map(l=>card(l)).join(''))||'<div class="empty">'+icon('wallet')+'<h2>Пока нет кредитов</h2><button class="primary" onclick="edit()">Добавить первый кредит</button></div>'}
 ${db.payments.length||db.loans.some(l=>l.closed)?'<button class="history" onclick="historySheet()">История оплат и архив →</button>':''}`
 transition(action,id)
}
function edit(id){
 const l=loan(id)||{}, b=billsFor(id).find(i=>i.rest)||billsFor(id).at(-1)
 const day=l.target||Number(b?.due.slice(-2)), monthly=l.monthly||b?.amount
 sheet(id?'Изменить кредит':'Новый кредит',
 field('Банк','bank',l.bank,'text','required maxlength="60" placeholder="Например, Kapitalbank"')+
 field('Название · необязательно','title',l.title,'text','maxlength="60" placeholder="Например, автомобиль"')+
 `<div class="pair">${amount('Платёж в месяц','amount',monthly)}${id?'<b>'+l.currency+'</b>':select('Валюта','currency',currencies.map(c=>opt(c,c,c===currency)).join(''))}</div>`+
 field('Сумма кредита · необязательно','total',decimal(l.total),'text','inputmode="decimal"')+
 (id?field('Число платежа каждый месяц','day',day,'number','required min="1" max="31"'):field('Дата первого платежа','first',db.today,'date',`required min="${db.today.slice(0,7)}-01"`))+
 `<div class="pair">${select('Каждый месяц','remindDay',
 (id&&l.remindDay==null?opt('legacy',l.lead<0?'Выключено':l.lead?'Как раньше · за '+l.lead+' дн.':'В день оплаты',true):'')+
 Array.from({length:31},(_,i)=>opt(i+1,(i+1)+' числа',i+1===(l.remindDay??Number(db.today.slice(-2)))&&!id||l.remindDay===i+1)).join('')+opt(0,'Выключить',l.remindDay===0))}${field('Ташкент','clock',pad(l.hour??10)+':'+pad(l.minute||0),'time','required step="600"')}</div>`+
 select('За какой месяц напомнить','period',opt('same','За текущий месяц',!l.previous)+opt('previous','За следующий месяц',l.previous))+
 '<p>Одно уведомление в выбранное число. Если такого дня нет — в последний день месяца. Время с шагом 10 минут.</p>',
 'Сохранить',id?'edit':'add',id?{loan:id,currency:l.currency,oldDay:day,oldAmount:monthly}:{})
 const pick=form.elements.remindDay,period=form.elements.period
 let chosen=false;const sync=()=>{period.parentElement.hidden=['legacy','0'].includes(pick.value)}
 pick.onchange=()=>{chosen=true;sync()}
 if(!id)form.elements.first.onchange=e=>{if(!chosen&&e.target.value)pick.value=String(Number(e.target.value.slice(-2)));sync()}
 sync()
}
function pay(id){
 const b=bill(id),l=loan(b.loan)
 const time=new Date(Date.now()+5*3600000).toISOString().slice(11,16)
 sheet('Оплата за '+monthLabel(b.due.slice(0,7)).toLowerCase()+' '+b.due.slice(0,4),`<p>${nameOf(l)} · ${fmt(b.due)}</p>`+
 amount('Сумма · '+currency,'amount',b.rest)+field('Когда внесли деньги','paid',db.today,'date',`required max="${db.today}"`)+field('Время · Ташкент','time',time,'time'),
 'Отметить оплату','pay',{loan:l.id,bill:id},'Оплата записана')
}
function adjust(id){
 const b=bill(id),l=loan(b.loan)
 if(!b.rest)return details(l.id,id)
 sheet('Платёж за '+monthLabel(b.due.slice(0,7)),amount('Сумма','amount',b.amount)+field('Дата платежа','due',b.due,'date')+
 field('Напомнить в другую дату','reminder',b.reminder,'date','')+
 `<p>По умолчанию — как в настройках кредита.</p><button type="button" class="link" onclick="edit(${l.id})">Настроить время →</button>`,
 'Сохранить','adjust',{loan:l.id,bill:id})
}
function line(p){
 const b=bill(p.bill),l=loan(p.loan)
 return `<div class="entry"><b>${money(p.amount,l.currency)} · ${nameOf(l)}</b><small>${payDate(p)} · ${b?'за '+fmt(b.due):'В основной долг'} ${esc(p.note)}</small><button class="link" type="button" onclick="undo(${p.id})">Отменить запись</button></div>`
}
function details(id,bid){
 const l=loan(id)
 sheet('Кредит',`<h3>${nameOf(l)}</h3><button type="button" class="primary full" onclick="edit(${id})">Изменить кредит</button>
 ${bid&&bill(bid).rest?`<button type="button" class="secondary full" onclick="adjust(${bid})">Дата и напоминание</button>`:''}
 ${db.payments.filter(p=>p.loan===id).map(line).join('')}
 <button type="button" class="red" onclick="archive(${id})">Закрыть кредит</button>`)
}
function historySheet(){
 sheet('История оплат',db.loans.filter(l=>l.closed).map(l=>`<button type="button" class="link" onclick="archive(${l.id})">Из архива · ${nameOf(l)} ↗</button>`).join('')+(db.payments.map(line).join('')||'<p>Платежей пока нет</p>'))
}
function archive(id){
 const l=loan(id)
 sheet(l.closed?'Восстановить кредит?':'Закрыть кредит?',`<h3>${nameOf(l)}</h3><p>${l.closed?'Платежи и напоминания снова станут активны.':'Кредит уйдёт в архив. Напоминания отключатся, история расходов сохранится. Оплату нужно записать отдельно.'}</p>`,l.closed?'Восстановить':'В архив','archive',{loan:id})
}
function undo(id){
 const p=db.payments.find(p=>p.id===id)
 sheet('Отменить запись?',`<p>${nameOf(loan(p.loan))} · ${fmt(p.paid)} · ${money(p.amount,loan(p.loan).currency)}. Сумма будет удалена из истории, остаток взноса пересчитается.</p>`,'Удалить запись','undo',{loan:p.loan,payment:id},'Запись отменена')
}
api().then(render).catch(e=>{
 view.innerHTML=`<div class="empty"><h2>Вход через Telegram</h2><p>${esc(e.message)}</p><button class="secondary" onclick="location.reload()">Повторить</button></div>`
})
