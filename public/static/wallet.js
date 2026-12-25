'use strict'
const tg=window.Telegram?.WebApp
const supported=v=>tg?.isVersionAtLeast?.(v)
const lowPower=/Telegram-Android.*\bLOW\b/i.test(navigator.userAgent)
if(lowPower)document.documentElement.classList.add('low')
function syncChrome(){
 // Keep the requested dark dashboard while matching the Telegram chrome.
 const bar=tg?.colorScheme==='light'?'#28324d':'#242d46'
 document.documentElement.style.setProperty('--bar',bar)
 if(supported('6.9'))tg.setHeaderColor?.(bar)
 if(supported('6.1'))tg.setBackgroundColor?.('#161c2d')
 if(supported('7.10'))tg.setBottomBarColor?.('#161c2d')
}
syncChrome()
tg?.onEvent?.('themeChanged',syncChrome)
tg?.ready()
tg?.expand()
const $=q=>document.querySelector(q), view=$('#view'), modal=$('dialog'), form=$('form')
// In some WebViews the keyboard reduces only the visual viewport.
const viewport=window.visualViewport
function syncKeyboard(){
 const root=document.documentElement
 if(!modal.open || !viewport || viewport.scale!==1){
   root.style.removeProperty('--keyboard-edge')
   return
 }
 root.style.setProperty('--keyboard-edge',Math.round(viewport.height+viewport.offsetTop)+'px')
}
viewport?.addEventListener('resize',syncKeyboard)
viewport?.addEventListener('scroll',syncKeyboard)
modal.addEventListener('close',syncKeyboard)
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
let db,month,currency,timer,busy=false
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
 if(!el?.animate || lowPower||reduced.matches)return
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
 if(lowPower||reduced.matches)return
 if(first)enter($('.hero'),12)
 else if(switched)enter($('.switch button:nth-child(2)'),direction*9)
 enter($('.coral b'),direction*10)
 enter($('.amber b'),direction*8,35)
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

if(supported('6.1')&&tg.BackButton){
 tg.BackButton.onClick(()=>{if(modal.open&&!busy)dismiss()})
 modal.addEventListener('close',()=>tg.BackButton.hide())
}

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
 if(action==='add'){currency=data.currency;month=data.first.slice(0,7)}
 if(action==='adjust')month=data.due.slice(0,7)
 if(action==='pay'&&Number(data.bill)){month=db.bills.find(b=>b.id===Number(data.bill)).due.slice(0,7)}
 await dismiss()
 render(action,action==='add'?db.loans.at(-1).id:params.loan)
 if(tg?.isVersionAtLeast?.('6.1'))tg.HapticFeedback?.notificationOccurred?.('success')
 clearTimeout(timer);$('#toast').textContent=message;timer=setTimeout(()=>$('#toast').textContent='',2500)
 }catch(e){form.querySelector('[role=alert]').textContent=e.message}
 finally{busy=false;submit.disabled=false}
 }
 modal.setAttribute('aria-label',title)
 if(!nested){
   modal.showModal()
   syncKeyboard()
   if(supported('6.1'))tg.BackButton?.show()
 }else form.querySelector('.icon').focus({preventScroll:true})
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
Object.assign(paths,{
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 archive:'M3 4h18v5H3zM5 9v11h14V9m-9 4h4',
 cards:'M3 9h15v11H3zM6 6h15v11M3 13h15m-12 4h3',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
 check:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7.5 12l3 3 6-6',
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18m-13 5h1m3 0h1m3 0h1',
 more:'M4 12h.1M12 12h.1M20 12h.1'
})
const mark=`<svg viewBox="0 0 32 32" aria-hidden="true" class="mark"><path fill="#6988fb" d="M2 19l14 7 14-7v5l-14 7-14-7z"/><path fill="#5cb5ed" d="M2 11l14 7 14-7v5l-14 7-14-7z"/><path fill="#48d6de" d="M2 8l14-7 14 7-14 7z"/></svg>`
function card(l,b){
 const p=b&&db.payments.find(p=>p.bill===b.id)
 const done=b&&!b.rest,late=b&&b.rest&&b.due<db.today
 const next=billsFor(l.id).find(i=>i.due.startsWith(nextMonth(month)))
 const status=done?'Оплачено':late?'Просрочено':p?'Частично':'Не оплачено'
 const tone=done?'green':late?'red':'peach'
 const extra=done&&p?payDate(p):b?reminder(b,l):''
 const label=[l.title?esc(l.title):'Кредит',l.total?money(l.total):''].filter(Boolean).join(' · ')
 return `<article data-loan="${l.id}" class="c${listColor(l.id)}">
 <button class="top" onclick="details(${l.id},${b?.id||0})">
   <span class="badge">${icon('bank')}</span>
   <span class="grow"><strong>${esc(l.bank)}</strong><small>${label}</small></span>
   <span class="sr"> · Изменить кредит</span>
 </button>
 ${b?`<div class="info"><b>${money(b.amount)}</b><span class="${tone}">${status}</span></div>
 <div class="bottom">
   <button class="when" onclick="adjust(${b.id})">
     <span>${icon('calendar')}<span class="sr">Срок</span>${dateLabel(b.due)}</span>
     <span>${icon(done?'check':'bell')}<span class="sr">${done?'Внесено':'Напоминание'}</span>${extra}</span>
   </button>
   ${done?next?`<button class="future ${next.rest?'':'paid'}" onclick="move(1)">${monthLabel(nextMonth(month))} · ${next.rest?'Не оплачено':'Оплачено'} ${icon('next')}</button>`:'':`<button class="pay" onclick="pay(${b.id})">${p?'Доплатить '+money(b.rest):icon('tick')+' Я оплатил'}</button>`}
 </div>`:'<small class="no-bill">В этом месяце платежа нет</small>'}
 </article>`
}
function listColor(id){return db.loans.findIndex(l=>l.id===id)%4}
function metric(kind,k,title,value){
 return `<div class="metric ${kind}${value.length>14?' long':''}"><div class="watermark">${icon(k)}</div>
 <span>${title}</span><b>${value}</b><i aria-hidden="true"></i></div>`
}
function noticeRows(){
 const upcoming=db.bills.filter(b=>b.rest&&!loan(b.loan).closed&&b.notify&&b.notify>=db.today)
   .sort((a,b)=>a.notify.localeCompare(b.notify)||loan(a.loan).hour-loan(b.loan).hour||(loan(a.loan).minute||0)-(loan(b.loan).minute||0))
 const seen=new Set()
 return upcoming.filter(b=>!seen.has(b.loan)&&seen.add(b.loan)).map(b=>{
   const l=loan(b.loan)
   return `<button class="notice" onclick="edit(${l.id})"><span class="grow">
    <strong>${nameOf(l)}</strong><small>${reminder(b,l)}</small>
    <small>За ${monthLabel(b.due.slice(0,7)).toLowerCase()} · ${money(b.rest,l.currency)}</small></span>${icon('next')}</button>`
 }).join('')||'<p>Нет предстоящих напоминаний</p>'
}
function showNotices(){
 sheet('Напоминания', '<p>Ближайшие по каждому кредиту · Ташкент</p>'+noticeRows())
}
function showArchive(){
 sheet('Архив',db.loans.filter(l=>l.closed).map(l=>`<button type="button" class="notice" onclick="archive(${l.id})">${nameOf(l)} ${icon('next')}</button>`).join('')||'<p>Закрытых кредитов пока нет.</p>')
}
function toolbar(){
 return `<header><div class="brand">${mark}MyCash</div>
 <div class="quick">
 <button aria-label="История и архив" onclick="historySheet()">${icon('history')}</button>
 <button aria-label="Напоминания" onclick="showNotices()">${icon('bell')}</button></div>
 <button aria-label="Добавить кредит" class="primary add" onclick="edit()">${icon('plus')} Добавить</button>
 </header>
 <nav aria-label="Разделы">
 <small>Меню</small>
 <button class="current" aria-current="page" onclick="$('main').scrollTop=0;move(0)">${icon('grid')}Мои кредиты</button>
 <button onclick="historySheet()">${icon('history')}История оплат</button>
 <button onclick="showNotices()">${icon('bell')}Напоминания</button>
 <button onclick="showArchive()">${icon('archive')}Архив</button>
 </nav>`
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
 const focused=view.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null
 const active=db.loans.filter(l=>!l.closed)
 const cs=[...new Set(active.map(l=>l.currency))]
 if(!cs.includes(currency))currency=cs[0]||'UZS'
 const list=active.filter(l=>l.currency===currency)
 const activeIds=new Set(list.map(l=>l.id))
 const due=db.bills.filter(b=>b.due.startsWith(month)&&activeIds.has(b.loan))
 const other=list.filter(l=>!due.some(b=>b.loan===l.id))
 const left=sum(due,'rest')
 const prev=db.bills.find(b=>b.due<db.today&&b.rest&&activeIds.has(b.loan)&&b.due.slice(0,7)<month)
 const total=sum(due), paid=total-left
 const percent=total?Math.min(left?99:100,Math.round(100*paid/total)):0
 const nearest=due.find(b=>b.rest)
 const dateTitle=nearest&&nearest.due<db.today?'Просрочен платёж':'Ближайший платёж'
 const rows=db.sorted?list.flatMap(l=>{
   const matches=due.filter(b=>b.loan===l.id)
   return matches.length?matches.map(b=>card(l,b)):[card(l)]
 }):[...due.map(b=>card(loan(b.loan),b)),...other.map(l=>card(l))]
 const count=due.filter(b=>!b.rest).length
 const currenciesBar=cs.length>1?`<div class="currencies">${cs.map(c=>`<button class="chip" aria-pressed="${currency===c}" onclick="currency='${c}';render()">${c}</button>`).join('')}</div>`:''
 view.innerHTML=`${toolbar()}
 <div class="dashboard">
 <div class="row month">
 <h1>Мои кредиты</h1>
 <div class="switch" role="group" aria-label="Месяц платежа">
  <button aria-label="Предыдущий месяц" onclick="move(-1)">${icon('prev')}</button>
  <button title="Перейти к текущему месяцу" onclick="move(0)">${monthLabel(month)} ${month.slice(0,4)}</button>
  <button aria-label="Следующий месяц" onclick="move(1)">${icon('next')}</button>
 </div></div>
 ${currenciesBar}
 <section class="hero" aria-label="Сводка за выбранный месяц" aria-live="polite">
  ${metric('cyan','wallet','За месяц',money(total))}
  ${metric('coral','clock','Осталось',money(left))}
  ${metric('amber','check','Внесено',money(paid))}
  ${metric('violet','calendar',dateTitle,nearest?dateLabel(nearest.due):due.length?'Всё оплачено':'Нет платежей')}
 </section>
 <div class="progress"><div class="track"><i style="width:${percent}%"></i></div><span>Оплачено ${percent}%</span></div>
 ${prev?`<button class="warning" onclick="month='${prev.due.slice(0,7)}';render()">Просрочено · ${fmt(prev.due)} ${icon('next')}</button>`:''}
 <section aria-label="Список кредитов" class="loans">
 <div class="row heading"><h2>Кредиты <em>${list.length}</em></h2>
 <div class="tools">${active.length>1?'<button class="link" onclick="sortLoans()">'+icon('sort')+' Порядок</button>':''}</div></div>
 <div class="cards">${rows.join('')||`<div class="empty">${icon('wallet')}<h2>Пока нет кредитов</h2><button class="primary" onclick="edit()">Добавить первый кредит</button></div>`}</div>
 </section>
 <button class="history" onclick="historySheet()">${icon('history')} История оплат и архив ${icon('next')}</button>
 </div>
 <aside><div class="panel summary">
  <h2>Оплата за месяц</h2>
  <div class="ring" style="--pct:${percent}%"><b>${percent}%</b></div>
  <span>Платежей закрыто · ${count} из ${due.length}</span>
 </div>
 <div class="panel"><h2>Напоминания</h2><small>Время Ташкента</small>${noticeRows()}</div></aside>`
 if(focused)Array.from(view.querySelectorAll('button[aria-label]')).find(b=>b.getAttribute('aria-label')===focused)?.focus({preventScroll:true})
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
