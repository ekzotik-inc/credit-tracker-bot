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
$('#logo').innerHTML=icon('wallet')
$('#add').innerHTML=icon('plus')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=d=>d.split('-').reverse().join('.')
const money=(n,c=currency)=>c==='UZS'?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n/100)+' сум':new Intl.NumberFormat('ru-RU',{style:'currency',currency:c,minimumFractionDigits:0,maximumFractionDigits:2}).format(n/100)
const sum=(a,key='amount')=>a.reduce((s,i)=>s+i[key],0)
const decimal=n=>n?String(n/100).replace('.',','):''
const currencies=['UZS','RUB','KZT','USD','EUR','BYN','KGS','UAH']
let db,month,currency,tab=0,timer,busy=false
function loan(id){return db.loans.find(l=>l.id===id)}
function nameOf(l){return esc(l.bank)+(l.title?' · '+esc(l.title):'')}
const badge=l=>`<span class="badge c${(l.id-1)%4}">${icon('bank')}</span>`
async function api(data={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram':tg?.initData||''},body:JSON.stringify({...data,rev:db?.rev})})
 if(!r.ok)throw Error((await r.json()).detail||'Ошибка подключения')
 db=await r.json()
 month??=db.today.slice(0,7)
}
function go(t){tab=t;render();scrollTo(0,0)}
function move(n){
 const d=new Date(month+'-01T00:00Z')
 d.setUTCMonth(d.getUTCMonth()+n)
 month=n?d.toISOString().slice(0,7):db.today.slice(0,7)
 render()
}
function billCard(b){
 const l=loan(b.loan), late=b.due<db.today, paid=b.amount-b.rest
 const status=!b.rest?'Оплачено':late?'Просрочено':b.due===db.today?'Сегодня':paid?'Частично':'В плане'
 return `<article class="card"><div class="item">${badge(l)}<div class="grow"><b>${nameOf(l)}</b><small>До ${fmt(b.due)}</small></div>
 <div class="money"><b>${money(b.rest||b.amount)}</b><small><span class="pill ${!b.rest?'good':late?'warn':''}">${status}</span></small></div></div>
 ${paid&&b.rest?`<progress value="${paid}" max="${b.amount}"></progress><small>Внесено ${money(paid)} из ${money(b.amount)}</small>`:''}
 ${b.reminder&&b.rest?`<small class="detail">Напомнить ${fmt(b.reminder)}</small>`:''}
 <div class="actions"><button class="secondary" onclick="adjust(${b.id})">Детали</button>
 ${b.rest?`<button class="primary" onclick="pay(${l.id},${b.id})">Внести платёж</button>`:''}</div></article>`
}
function loanCard(l){
 const bills=db.bills.filter(b=>b.loan===l.id), open=bills.filter(b=>b.rest), paid=db.payments.filter(p=>p.loan===l.id)
 return `<article class="card"><div class="item">${badge(l)}<div class="grow"><b>${nameOf(l)}</b><small>${l.closed?'В архиве':'Закрыто взносов · '+(bills.length-open.length)+' из '+bills.length}</small></div><div class="money"><b>${money(l.total)}</b><small>Сумма кредита</small></div></div>
 <progress max="${bills.length}" value="${bills.length-open.length}"></progress>
 <p class="detail">Внесено всего · ${money(sum(paid))}<br>Осталось по графику · ${money(sum(open,'rest'))}</p>
 ${l.closed?'':`<p class="detail">${open.length?'Ближайший взнос · '+fmt(open[0].due):'Все взносы оплачены'}<br>${l.lead<0?'Общие напоминания выключены':(l.lead?'Напомнить за '+l.lead+' дн.':'Напомнить в день оплаты')+' в '+l.hour+':00'}</p>
 <div class="actions"><button class="secondary" onclick="edit(${l.id})">Настройки</button><button class="primary" onclick="pay(${l.id},${open[0]?.id||0})">Внести платёж</button></div>`}
 <div class="row detail"><button class="link" onclick="archive(${l.id})">${l.closed?'Восстановить':'Закрыть кредит'}</button>
 ${!l.closed&&open.length?`<button class="link" onclick="month='${open[0].due.slice(0,7)}';go(0)">К взносу →</button>`:''}</div></article>`
}
function paymentCard(p){
 const l=loan(p.loan),b=db.bills.find(b=>b.id===p.bill)
 return `<article class="card"><div class="item">${badge(l)}<div class="grow"><b>${nameOf(l)}</b><small>${fmt(p.paid)}</small></div><div class="money"><b>${money(p.amount)}</b></div></div>
 <div class="row detail"><small>${b?'За взнос '+fmt(b.due):'Досрочно в основной долг'}</small><button class="link danger" onclick="undo(${p.id})">Отменить</button></div>
 <p style="overflow-wrap:anywhere">${esc(p.note)}</p></article>`
}
function render(){
 const cs=[...new Set(db.loans.map(l=>l.currency))]
 if(!cs.includes(currency))currency=cs[0]||'UZS'
 $('#tabs').innerHTML=['График','Кредиты','История'].map((t,i)=>`<button class="${tab===i?'active':''}" onclick="go(${i})">${icon(['calendar','bank','history'][i])}${t}</button>`).join('')
 let html=cs.length>1?`<div class="chips">${cs.map(c=>`<button class="${currency===c?'active':''}" onclick="currency='${c}';render()">${c}</button>`).join('')}</div>`:''
 const loans=db.loans.filter(l=>l.currency===currency).sort((a,b)=>a.closed-b.closed)
 if(!loans.length){
 view.innerHTML=`<div class="hero"><small>Платежи по кредитам</small><h2 class="big">Начните с графика</h2><small>Выберите первый неоплаченный взнос. Его можно отметить даже за несколько месяцев до срока.</small></div><div class="empty"><span class="badge">${icon('calendar')}</span><h2>Добавьте первый кредит</h2><p>Понадобятся название банка, сумма и даты. Реквизиты карты вводить не нужно.</p><button class="primary full" onclick="edit()">Добавить кредит</button></div>`;return
 }
 if(tab===1){
 view.innerHTML=html+'<h2>Кредиты</h2>'+loans.map(loanCard).join('')+'<button class="primary full" onclick="edit()">Добавить кредит</button><p class="detail">Сумма по графику включает проценты и не равна остатку основного долга. Сверяйте график с банком.</p>';return
 }
 const label=new Date(month+'-01T00:00Z').toLocaleString('ru',{month:'long',year:'numeric',timeZone:'UTC'})
 html+=`<div class="month"><button class="icon" aria-label="Назад" onclick="move(-1)">${icon('prev')}</button><button onclick="move(0)">${label[0].toUpperCase()+label.slice(1)}</button><button aria-label="Вперёд" class="icon" onclick="move(1)">${icon('next')}</button></div>`
 const payments=db.payments.filter(p=>loan(p.loan).currency===currency&&p.paid.startsWith(month))
 const all=db.bills.filter(b=>!loan(b.loan).closed&&loan(b.loan).currency===currency)
 const bills=all.filter(b=>b.due.startsWith(month)), overdue=all.filter(b=>b.due<db.today&&b.rest&&!b.due.startsWith(month))
 const plan=sum(bills),rest=sum(bills,'rest'),pct=plan?Math.floor(100*(plan-rest)/plan):0
 if(tab===2){
 const extra=sum(payments.filter(p=>!p.bill))
 view.innerHTML=html+`<div class="hero"><small>Расходы по дате оплаты</small><div class="big">${money(sum(payments))}</div><div class="stats"><div><small>За взносы</small><b>${money(sum(payments)-extra)}</b></div><div><small>В основной долг</small><b>${money(extra)}</b></div></div></div><h2 class="heading">Операции</h2>`+(payments.map(paymentCard).join('')||'<p>Нет оплат в этом месяце.</p>');return
 }
 view.innerHTML=html+`<div class="hero"><div class="row"><div><small>Осталось на месяц</small><div class="big">${money(rest)}</div><small>По графику · ${money(plan)}</small></div><div class="ring" style="--pct:${pct}%"><b>${pct}%</b></div></div>
 <div class="stats"><div><small>За взносы месяца</small><b>${money(plan-rest)}</b></div><div><small>Потрачено за месяц</small><b>${money(sum(payments))}</b></div></div></div>
 <div class="row heading"><h2>Платежи месяца</h2><button class="link" onclick="quick()">+ Отметить</button></div>`+
 (bills.map(billCard).join('')||'<div class="empty">Нет платежей по графику</div>')+
 (overdue.length?`<h3 class="heading danger">Просрочено за другие месяцы · ${money(sum(overdue,'rest'))}</h3>`+overdue.map(billCard).join(''):'')+
 '<p class="detail">Расходы учитываются по дате оплаты, взносы — по сроку в графике. Нажмите на месяц, чтобы вернуться к текущему.</p>'
}
const field=(label,key,val='',type='text',attrs='required')=>`<label>${label}<input name="${key}" type="${type}" value="${esc(val)}" ${attrs}></label>`
const amount=(label,key,val)=>field(label,key,decimal(val),'text','required inputmode="decimal" maxlength="17"')
const select=(label,key,options)=>`<label>${label}<select name="${key}">${options}</select></label>`
const opt=(val,text,on)=>`<option value="${val}" ${on?'selected':''}>${text}</option>`
function sheet(title,content,button,action,params={},message='Сохранено'){
 form.innerHTML=`<div class="row"><h2>${title}</h2><button type="button" aria-label="Закрыть" class="icon" onclick="modal.close()">${icon('close')}</button></div>${content}<p class="danger" role="alert"></p>${button?`<button class="primary full" type="submit">${button}</button>`:''}`
 form.onsubmit=async ev=>{
 ev.preventDefault()
 if(busy||!action)return
 busy=true
 const submit=form.querySelector('[type=submit]')
 submit.disabled=true
 try{
 const data=Object.fromEntries(new FormData(form))
 for(const key of ['amount','total'])if(data[key]!=null){
 const value=data[key].replace(/\s/g,'').replace(',','.')
 if(!/^\d+([.]\d{1,2})?$/.test(value)||Number(value)<=0)throw Error('Укажите положительную сумму, например 1200,50')
 data[key]=Math.round(Number(value)*100)
 }
 await api({action,...params,...data})
 if(action==='add'){currency=data.currency;month=data.first.slice(0,7);tab=0}
 if(action==='adjust')month=data.due.slice(0,7)
 if(action==='pay'&&Number(data.bill)){month=db.bills.find(b=>b.id===Number(data.bill)).due.slice(0,7)}
 modal.close();render()
 if(tg?.isVersionAtLeast?.('6.1'))tg.HapticFeedback.notificationOccurred('success')
 clearTimeout(timer);$('#toast').textContent=message;timer=setTimeout(()=>$('#toast').textContent='',2500)
 }catch(e){form.querySelector('[role=alert]').textContent=e.message}
 finally{busy=false;submit.disabled=false}
 }
 modal.showModal();modal.scrollTop=0
}
function edit(id){
 if(!db)return
 const l=loan(id)||{}
 sheet(id?'Настройки кредита':'Новый кредит',
 field('Банк','bank',l.bank,'text','required maxlength="60" placeholder="Название банка"')+
 field('Название кредита · необязательно','title',l.title,'text','maxlength="60" placeholder="Например, автомобиль"')+
 (id?'':select('Валюта','currency',currencies.map(c=>opt(c,c,c===currency)).join('')))+
 amount('Исходная сумма кредита','total',l.total)+
 (id?'':amount('Ежемесячный взнос','amount')+
 field('Дата первого взноса для учёта','first',db.today,'date','required onchange="this.form.elements.day.value=Number(this.value.slice(-2))"')+
 field('Обычное число платежа','day',Number(db.today.slice(-2)),'number','required min="1" max="31"')+
 field('Сколько взносов осталось, включая первый','count',12,'number','required min="1" max="600"')+
 '<p>Создадим ежемесячный график. В коротком месяце возьмём последний день. Сумму и дату каждого взноса можно изменить в деталях.</p>')+
 field('За сколько дней напомнить','lead',l.lead??3,'number','required min="-1" max="365"')+
 '<p>0 — в день оплаты, −1 — выключить. Открытые взносы напомню также в день срока и ежедневно после него.</p>'+
 field('Час напоминания · '+esc(db.zone),'hour',l.hour??10,'number','required min="0" max="23"'),
 id?'Сохранить':'Создать график',id?'edit':'add',id?{loan:id,currency:l.currency}:{})
}
function quick(){
 const active=db.loans.filter(l=>!l.closed&&l.currency===currency)
 if(!active.length)return edit()
 function first(l){return db.bills.find(b=>b.loan===l.id&&b.rest)?.id||0}
 if(active.length===1)return pay(active[0].id,first(active[0]))
 sheet('Выберите кредит',active.map(l=>`<button type="button" class="secondary full detail" onclick="pay(${l.id},${first(l)})">${nameOf(l)}</button>`).join(''))
}
function pay(id,bid){
 const l=loan(id),bills=db.bills.filter(b=>b.loan===id&&b.rest)
 sheet('Отметить оплату',`<h3>${nameOf(l)}</h3>`+
 select('За какой взнос','bill',bills.map(b=>opt(b.id,fmt(b.due)+' · '+money(b.rest),b.id===bid)).join('')+opt(0,'Досрочно в основной долг',!bid))+
 '<p id="hint"></p>'+amount('Внесено · '+currency,'amount')+
 field('Фактическая дата оплаты','paid',db.today,'date',`required max="${db.today}"`)+
 field('Заметка · необязательно','note','','text','maxlength="160"')+
 '<p>Запись для учёта. Деньги со счёта не списываются.</p>','Отметить оплату','pay',{loan:id},'Оплата записана')
 const pick=form.elements.bill
 pick.onchange=()=>{
 const b=bills.find(b=>b.id===Number(pick.value))
 form.elements.amount.value=decimal(b?.rest)
 $('#hint').textContent=b?'Можно внести часть суммы. Напоминание сохранится до полной оплаты.':'Не закрывает плановый взнос. Если банк пересчитал график, обновите его в деталях или закройте кредит.'
 }
 pick.onchange()
}
function adjust(id){
 const b=db.bills.find(b=>b.id===id),l=loan(b.loan)
 sheet('Детали взноса',`<h3>${nameOf(l)}</h3>`+
 db.payments.filter(p=>p.bill===id).map(p=>`<p>Внесено ${fmt(p.paid)} · ${money(p.amount)}</p>`).join('')+
 amount('Полная сумма взноса · '+currency,'amount',b.amount)+field('Срок платежа','due',b.due,'date')+
 field('Особая дата напоминания','reminder',b.reminder,'date','')+
 `<p>Пустая дата — по настройкам кредита. Особая дата включает уведомления для этого взноса в ${l.hour}:00 (${esc(db.zone)}). После полной оплаты напоминания прекращаются.</p>`,
 'Сохранить','adjust',{loan:l.id,bill:id})
}
function archive(id){
 const l=loan(id)
 sheet(l.closed?'Восстановить кредит?':'Закрыть кредит?',`<h3>${nameOf(l)}</h3><p>${l.closed?'График и напоминания снова станут активны.':'Кредит уйдёт в архив. Все его взносы исчезнут из графика и напоминаний, история расходов сохранится. Оплату нужно записать отдельно.'}</p>`,l.closed?'Восстановить':'В архив','archive',{loan:id})
}
function undo(id){
 const p=db.payments.find(p=>p.id===id)
 sheet('Отменить запись?',`<p>${nameOf(loan(p.loan))} · ${fmt(p.paid)} · ${money(p.amount)}. Сумма будет удалена из истории, остаток взноса пересчитается.</p>`,'Удалить запись','undo',{loan:p.loan,payment:id},'Запись отменена')
}
api().then(render).catch(e=>{
 $('#add').hidden=true
 view.innerHTML=`<div class="empty"><h2>Вход через Telegram</h2><p>${esc(e.message)}</p><button class="secondary" onclick="location.reload()">Повторить</button></div>`
})
