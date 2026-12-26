'use strict'
const tg=window.Telegram?.WebApp
const supported=v=>tg?.isVersionAtLeast?.(v)
const lowPower=/Telegram-Android.*\bLOW\b/i.test(navigator.userAgent)
if(lowPower)document.documentElement.classList.add('low')
let theme
try{theme=localStorage.getItem('mycash-theme')}catch{}
function syncChrome(){
 const night=theme?theme==='night':tg?.colorScheme==='dark'
 document.documentElement.dataset.theme=night?'night':'dawn'
 const toggle=document.getElementById('theme')
 toggle?.setAttribute('aria-checked',String(night))
 const bar=night?'#265078':'#b1e7f6'
 document.querySelector('meta[name=theme-color]').content=bar
 if(supported('6.9'))tg.setHeaderColor?.(bar)
 if(supported('6.1'))tg.setBackgroundColor?.('#122944')
 if(supported('7.10'))tg.setBottomBarColor?.('#0b2038')
}
function toggleTheme(){
 theme=document.documentElement.dataset.theme==='night'?'dawn':'night'
 try{localStorage.setItem('mycash-theme',theme)}catch{}
 syncChrome()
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
 calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M8 3v4m8-4v4M3 10h18m-13 5h1m3 0h1m3 0h1',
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
 month??=nextMonth(db.today.slice(0,7))
}
function move(n){
 month=n?shiftMonth(month,n):db.today.slice(0,7)
 if(!n)stripStart=null
 render()
}
const field=(label,key,val='',type='text',attrs='required')=>`<label>${label}<input name="${key}" type="${type}" value="${esc(val)}" ${attrs}></label>`
const amount=(label,key,val)=>field(label,key,decimal(val),'text','required inputmode="decimal" maxlength="17"')
const select=(label,key,options)=>`<label>${label}<select name="${key}">${options}</select></label>`
const opt=(val,text,on)=>`<option value="${val}" ${on?'selected':''}>${text}</option>`
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
reduced.addEventListener?.('change',()=>{
 if(reduced.matches)for(const animation of document.getAnimations?.()||[])animation.cancel()
})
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
 enter($('.big'),direction*10)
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
     animate(card.querySelector('.info .check'),[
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

const screenNames={loans:'Мои кредиты',reminders:'Напоминания',history:'История оплат'}
const pages=Object.keys(screenNames), nav=$('.quick'), main=$('main')
function pageFromURL(){
 const key=new URL(location.href).searchParams.get('page')
 return pages.includes(key)?key:'loans'
}
let page=pageFromURL()
const scrollPositions=new Map()
function syncBack(){
 if(!supported('6.1')||!tg.BackButton)return
 if(modal.open||page!=='loans')tg.BackButton.show()
 else tg.BackButton.hide()
}
if(supported('6.1')&&tg.BackButton){
 tg.BackButton.onClick(()=>{
   if(!busy&&!closing){
     if(modal.open)dismiss()
     else navigate('loans')
   }
 })
 modal.addEventListener('close',syncBack)
}

// Keep Telegram's launch fragment intact. Only one secondary entry sits above home.
let pendingBack=null
function navigate(next){
 if(!db||modal.open||busy||closing)return
 if(pendingBack!==null){pendingBack=next;return}
 if(next===page){
   main.scrollTop=0
   if(page==='loans')move(0)
   return
 }
 if(next==='loans'&&history.state?.fromLoans){
   pendingBack=next
   history.back()
   return
 }
 const url=new URL(location.href)
 if(next==='loans')url.searchParams.delete('page')
 else url.searchParams.set('page',next)
 if(page==='loans')history.pushState({fromLoans:true},'',url)
 else history.replaceState(history.state,'',url)
 changePage(next)
}
window.addEventListener('popstate',()=>{
 if(modal.open&&!busy)modal.close()
 const requested=pendingBack
 pendingBack=null
 changePage(pageFromURL())
 if(requested&&requested!==page)navigate(requested)
})
function changePage(next){
 if(next===page)return
 scrollPositions.set(page,main.scrollTop)
 const direction=Math.sign(pages.indexOf(next)-pages.indexOf(page))
 page=next
 if(!db)return
 render('navigate')
 main.scrollTop=scrollPositions.get(page)||0
 for(const part of view.querySelectorAll('.sky,.loans')){
   animate(part,[{opacity:.35,transform:'translateX('+direction*14+'px)'},{opacity:1,transform:'none'}],265)
 }
 if(!lowPower&&!reduced.matches&&supported('6.1'))tg.HapticFeedback?.selectionChanged?.()
}

let flowAnimation
function highlightPage(){
 const target=nav.querySelector('[data-page="'+page+'"]')
 const active=nav.querySelector('[aria-current]')
 if(active===target)return
 const water=nav.querySelector('.flow')
 const start=water.getBoundingClientRect()
 active?.removeAttribute('aria-current')
 target.setAttribute('aria-current','page')
 nav.hidden=false
 flowAnimation?.cancel()
 water.style.left=pages.indexOf(page)*100/3+'%'
 if(!active||lowPower||reduced.matches||!water.animate)return

 // Stretch the same surface along the waterline, even when a tap interrupts a glide.
 const end=water.getBoundingClientRect()
 const dx=start.x+start.width/2-end.x-end.width/2
 const side=Math.sign(dx)
 const frame=(offset,remaining,width,depth,lean=0)=>({
   offset,transform:`translateX(${dx*remaining}px) skewX(${lean*side}deg) scale(${width},${depth})`
 })
 flowAnimation=water.animate([
   frame(0,1,start.width/end.width,start.height/end.height),
   frame(.12,.94,1.16,.88,5),
   frame(.30,.60,1.47,.62,12),
   frame(.48,.19,1.31,.81,7),
   frame(.63,-.024,.91,1.15,-3),
   frame(.79,.01,1.04,.94,1),
   frame(1,0,1,1)
 ],{id:'water',duration:500,easing:'linear'})
}

function initNav(){
 const edge='M-400 12H-8C26 12 31 4 60 4S94 12 128 12H520'
 nav.innerHTML=`<svg class="flow" aria-hidden="true" viewBox="0 0 120 76" preserveAspectRatio="none">
 <defs>
  <radialGradient id="tide" gradientUnits="userSpaceOnUse" cx="60" cy="2" r="68">
   <stop stop-color="#2aa8c8" stop-opacity=".54"/>
   <stop offset=".62" stop-color="#167aa9" stop-opacity=".23"/>
   <stop offset="1" stop-color="#0a2139" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="glint" gradientUnits="userSpaceOnUse" x1="0" x2="120">
   <stop stop-color="#2f506c"/><stop offset=".22" stop-color="#38b7d2"/>
   <stop offset=".5" stop-color="#a8ffff"/><stop offset=".78" stop-color="#38b7d2"/>
   <stop offset="1" stop-color="#2f506c"/>
  </linearGradient>
 </defs>
 <path fill="#0a2139" d="${edge}V260H-400Z"/>
 <path fill="url(#tide)" d="${edge}V260H-400Z"/>
 <path stroke="url(#glint)" stroke-width="1.5" d="${edge}"/>
 <path fill="#a2ffff" d="M25 9Q60 2 95 9Q60 -4 25 9" opacity=".62"/>
 </svg>`+pages.map((key,i)=>`
   <button data-page="${key}" aria-label="${screenNames[key]}" onclick="navigate('${key}')">
    <span class="tab-icon">${icon(['home','bell','history'][i])}</span>
    ${['Кредиты','Напоминания','История'][i]}
   </button>`).join('')
}

Object.assign(paths,{
 cloud:'M6 18a4 4 0 0 1-.45-8A6.5 6.5 0 0 1 18 9a4.5 4.5 0 1 1 0 9Z',
 partly:'M12 18a4 4 0 1 1 .3-8 5 5 0 0 1 9 3 3 3 0 0 1-1.8 5ZM5 13a5 5 0 1 1 9-5M9 1v1M2 4l1 1M1 10h1M15 4l1-1',
 rain:'M5 15a4 4 0 0 1 1-8 6 6 0 0 1 12 0 4 4 0 0 1 1 8M9 14l-2 5m7-5-3 8m7-6-2 5',
 snow:'M12 2v20M8 4l4 3 4-3M8 20l4-3 4 3M3 7l18 10M3 17 21 7M3 11l4-2-1-4m12 14-1-4 4-2M3 13l4 2-1 4M18 5l-1 4 4 2',
 fog:'M3 7h13M6 12h15M2 17h16',
 storm:'M6 16a4 4 0 0 1-1-8 6.5 6.5 0 0 1 13-1 4.5 4.5 0 0 1 1 9M14 10l-5 6h5l-4 6'
})
function condition({code,day}){
 if(code===0)return [day?'sun':'moon','Ясно']
 if(code<=2)return [day?'partly':'cloud',code===1?'Малооблачно':'Переменная облачность']
 if(code===3)return ['cloud','Пасмурно']
 if(code===45||code===48)return ['fog','Туман']
 if(code>=95)return ['storm','Гроза']
 if((code>=71&&code<=77)||code===85||code===86)return ['snow','Снег']
 return ['rain',code<60?'Морось':code>=80?'Ливень':'Дождь']
}
let forecast,weatherPending=false,lastWeather=0
const degrees=t=>Math.round(t).toString().replace('-','−')+'°'
function weatherLabel(){
 if(!forecast)return icon('cloud')+'<span>Ташкент</span>'+(weatherPending?'…':'—')
 return icon(condition(forecast)[0])+'<span>Ташкент</span><b>'+degrees(forecast.temp)+'</b>'
}
function paintWeather(){
 const button=$('.weather')
 if(!button)return
 button.innerHTML=weatherLabel()
 button.setAttribute('aria-label',forecast?'Ташкент, '+degrees(forecast.temp)+', '+condition(forecast)[1]:'Погода в Ташкенте')
}
async function updateWeather(){
 if(!db||weatherPending||document.hidden||Date.now()-lastWeather<600000)return
 weatherPending=true
 paintWeather()
 try{
   const response=await fetch('/weather',{signal:window.AbortSignal?.timeout?.(9000),credentials:'omit',referrerPolicy:'no-referrer'})
   if(!response.ok)throw Error()
   const data=await response.json()
   if(!Number.isFinite(data.temp))throw Error()
   forecast=data
   lastWeather=Date.now()
 }catch{
   if(Date.now()-lastWeather>1800000)forecast=null
 }finally{
   weatherPending=false
   paintWeather()
   if(modal.open&&$('#loading-weather'))showWeather()
 }
}
function showWeather(){
 const w=forecast
 if(!w){
   sheet('Погода в Ташкенте',weatherPending?'<p id="loading-weather">Загружаю погоду…</p>':
    '<p>Погода временно недоступна.</p><button type="button" class="secondary full" onclick="retryWeather()">Повторить</button>')
   return
 }
 const [symbol,description]=condition(w)
 const wind=w.wind.toLocaleString('ru',{maximumFractionDigits:1})
 sheet('Ташкент',`<div class="conditions">
  <div class="current">${icon(symbol)} ${degrees(w.temp)}C</div>
  <h3>${description}</h3>
  <p>Ощущается как ${degrees(w.feels)}C</p></div>
  <div class="climate"><span>Минимум и максимум</span><b>${degrees(w.low)} / ${degrees(w.high)}</b></div>
  <div class="climate"><span>Ветер</span><b>${wind} м/с</b></div>
  <div class="climate"><span>Влажность</span><b>${w.humidity}%</b></div>
  <div class="climate"><small>${dayText(w.time.slice(0,10))} · ${esc(w.time.slice(11,16))}</small>
  <a class="link" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo ↗</a></div>`)
}
async function retryWeather(){
 const retry=form.querySelector('.secondary')
 retry.disabled=true
 await updateWeather()
 if(modal.open&&retry.isConnected)showWeather()
}

function pageHeader(controls,summary,extra=''){
 return `<header>
 <div class="sky">
 <div class="row title"><h1 id="page-title" aria-live="polite">${screenNames[page]}</h1>
 <button id="theme" role="switch" aria-label="Ночная тема" aria-checked="${document.documentElement.dataset.theme==='night'}" onclick="toggleTheme()">
  <span class="toggle">${icon('moon')}${icon('sun')}<i></i></span>
 </button></div>
 <div class="head-tools">${controls}<button class="weather" onclick="showWeather()" aria-label="Погода в Ташкенте"></button></div>
 ${extra}
 <section class="hero" aria-label="Сводка" aria-live="polite">${summary}</section>
 </div>
 <div class="scene" aria-hidden="true"></div>
 </header>`
}

function render(action,id){
 const oldFill=$('.amount-track i')
 const startRate=oldFill?oldFill.getBoundingClientRect().width/oldFill.parentElement.getBoundingClientRect().width:0
 const focused=view.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null
 document.title=screenNames[page]
 view.dataset.page=page
 view.innerHTML=page==='loans'?loansPage():page==='reminders'?remindersPage():historyPage()
 if(focused)Array.from(view.querySelectorAll('button[aria-label]')).find(b=>b.getAttribute('aria-label')===focused)?.focus({preventScroll:true})
 paintWeather()
 highlightPage()
 syncBack()
 if(action==='navigate')return
 if(page==='loans'){
   const fill=$('.amount-track i')
   if(fill && Number.isFinite(startRate)){
     animate(fill,[{transform:'scaleX('+startRate+')'},{transform:fill.style.transform}],420)
   }
   if(action==='pay'||action==='undo'||action==='adjust'){
     animate($('.period-cell[aria-pressed=true] .month-ring'),[
       {transform:'scale(.9)'},{transform:'scale(1.1)'},{transform:'none'}
     ],360)
   }
   transition(action,id)
 }
 else enter($('.hero'),9)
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
 if(action==="edit"&&data.amount){data.monthly=data.amount;data.resetAmount=data.amount!==params.oldAmount}
 if(action==='add'||action==='edit'){
   if(data.remindDay==='legacy'){delete data.remindDay;data.lead=loan(params.loan).lead}
   else data.lead=Number(data.remindDay)?0:-1
   data.resetReminder=false
 }
 if(action==='reorder')data.order=Array.from(form.querySelectorAll('[data-sort]'),el=>Number(el.dataset.sort))
 await api({action,...params,...data})
 if(action==='importReport'){currency='UZS';month=nextMonth(db.today.slice(0,7));stripStart=null}
 if(action==='add'){currency=data.currency;month=data.firstMonth}
 if(action==='restorePrevious'){showArchive=false;historyMonth=''}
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
paths.archive='M3 4h18v5H3zM5 9v11h14V9m-9 4h4'
paths.clock='M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2'
paths.sort='M7 20V4m-4 4 4-4 4 4M17 4v16m-4-4 4 4 4-4'
paths.bell='M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM10 20q2 2 4 0'
paths.tick='M4 12l5 5L20 6'
const pad=n=>String(n).padStart(2,'0')
const dateLabel=d=>new Date(d).toLocaleDateString('ru',{day:'numeric',month:'long',timeZone:'UTC'})
const monthLabel=m=>new Date(m+'-01').toLocaleDateString('ru',{month:'long',timeZone:'UTC'}).replace(/^./,c=>c.toUpperCase())
const billsFor=id=>db.bills.filter(b=>b.loan===id)
const bill=id=>db.bills.find(b=>b.id===id)
const payDate=p=>fmt(p.paid)+(p.time?' · '+p.time:'')
const nextMonth=m=>shiftMonth(m,1)
function reminder(b,l){
 return b.notify&&b.notify>=db.today?dayText(b.notify)+' · '+clockText(l,b):'Назначить напоминание'
}
Object.assign(paths,{
 check:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7.5 12l3 3 6-6',
 home:'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 moon:'M20.8 14.2A9.25 9.25 0 0 1 9.8 3.1 9.3 9.3 0 1 0 20.8 14.2Z',
 sun:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 car:'M3 11l2-5h14l2 5v7H3ZM3 11h18M7 14H6m12 0h-1M5 18v2m14-2v2',
 phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M11 18h2'
})
function loanIcon(l){
 if(/авто|машин/i.test(l.title))return 'car'
 if(/дом|ипотек|квартир|ремонт/i.test(l.title))return 'home'
 if(/телефон|смартфон|iphone/i.test(l.title))return 'phone'
 return 'bank'
}
function brandBadge(l){
 const id=appIcons.get(l.bank.trim().toLowerCase())
 return id?`<img class="badge app-logo ${id==='saderat'?'wide-logo':''}" width="37" height="37" src="/static/apps/${id}.${id==='saderat'?'png':'jpg'}" alt="">`:
   `<span class="badge">${icon(loanIcon(l))}</span>`
}
const importTicket=new URLSearchParams(location.search).get('import')
function reportRequest(action){
 return fetch('/api',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-Telegram':tg?.initData||''},
   body:JSON.stringify({action,ticket:importTicket})})
}
async function openReport(){
 sheet('Импорт кредитов','<p role="status">Сверяю договоры и суммы…</p>')
 try{
   const r=await reportRequest('downloadReport')
   if(!r.ok)throw Error((await r.json()).detail)
   const file=await r.arrayBuffer()
   if(file.byteLength>4194304)throw Error('Файл больше 4 МБ.')
   const html=new TextDecoder().decode(file)
   const parsed=await creditReport.readReport(html,db.salt)
   if(!modal.open||closing)return
   if(db.imported&&db.imported>parsed.asOf)throw Error('У вас уже есть более свежий отчёт.')
   previewReport(parsed)
 }catch(e){
   if(modal.open)sheet('Импорт не выполнен','<p>'+esc(e.message)+'</p><p>Ваши кредиты остались без изменений.</p>')
 }
}
function previewReport({asOf,plans,first}){
 const period=nextMonth(db.today.slice(0,7))
 const title=fullMonth(period)
 const forecast=plans.reduce((n,p)=>n+(p.amounts[period]||0),0)
 const variable=plans.filter(p=>p.statement).length
 const options=creditApps.map(([name])=>'<option>'+esc(name)+'</option>').join('')
 const rows=plans.map((p,i)=>{
   const amount=p.amounts[period]
   const label=amount?money(amount,'UZS'):p.statement?'По выписке':'Нет взноса'
   const prior=db.loans.find(l=>l.contract===p.contract)
   if(prior)p.bank=prior.bank
   return `<div class="import-item">
    <div class="row"><span class="report-logo">${brandBadge(p)}</span>
     <div class="grow"><b>${esc(p.bank)}</b><small>${esc(p.title)}</small></div>
     <span class="report-value">${label}</span>
    </div>
    <details ${p.review&&!prior?'open':''}><summary>${p.review&&!prior?'Проверьте приложение':'Детали и приложение'}</summary>
     <small>${esc(p.source)}</small>
     <small>Остаток · ${money(p.balance,'UZS')}</small>
     <select aria-label="Приложение для договора ${i+1}" data-app="${i}">
      <option value="">${esc(p.bank)}</option>${options}
     </select>
    </details>
   </div>`
 }).join('')
 const report={asOf,first,plans:plans.map(({bank,title,contract,through,total,balance,amounts})=>
    ({bank,title,contract,through,total,balance,amounts}))}
 sheet('Импорт кредитов',`
   <div class="report-summary"><small>Отчёт от ${fmt(asOf)} · Договоров ${plans.length}</small>
    <strong>${money(forecast,'UZS')}</strong>
    <small>Прогноз на ${title.toLowerCase()}${variable?' · Без суммы — '+variable:''}</small>
   </div>
   <p>Проверьте суммы за ${title.toLowerCase()}. Нажмите на детали, чтобы выбрать другое приложение.</p>
   <div class="report-list">${rows}</div>
   <p>Совпавшие договоры обновятся, остальные останутся в списке. Оплаты и напоминания сохранятся. Для новых кредитов напоминания можно включить позже.</p>
   <p>В базу бота сохранятся данные кредитов и платежей. Администратор имеет доступ к базе. Исходный файл останется в чате Telegram.</p>
   <button class="link full cancel-report" type="button">Отменить импорт</button>`,
   'Сохранить кредиты','importReport',{ticket:importTicket,report},'Кредиты сохранены')
 for(const el of form.querySelectorAll('[data-app]')){
   el.onchange=()=>{
     const i=Number(el.dataset.app),p=report.plans[i]
     p.bank=el.value||plans[i].bank
     const row=el.closest('.import-item')
     row.querySelector('.report-logo').innerHTML=brandBadge(p)
     row.querySelector('b').textContent=p.bank
   }
 }
 form.querySelector('.cancel-report').onclick=async()=>{
   if(busy)return
   busy=true
   try{
     const r=await reportRequest('cancelReport')
     if(!r.ok)throw Error()
     await dismiss()
   }catch{form.querySelector('[role=alert]').textContent='Не удалось закрыть ссылку. Попробуйте ещё раз.'}
   finally{busy=false}
 }
}

function statement(id){
 const l=loan(id)
 sheet('За '+fullMonth(month).toLowerCase(),`<h3>${nameOf(l)}</h3>`+
   amount('Платёж по выписке · '+l.currency,'amount',null)+
   '<p>Сумма добавится только за выбранный месяц. После внесения отметьте оплату.</p>',
   'Добавить платёж','statement',{loan:id,month})
}
function restorePrevious(){
 sheet('Вернуть прежний список?', '<p>Кредиты, оплаты и напоминания вернутся к состоянию до импорта. Изменения после импорта останутся только в резервной копии.</p>',
   'Вернуть прежние записи','restorePrevious',{},'Прежние записи восстановлены')
}
function card(l,b){
 const p=b&&db.payments.find(p=>p.bill===b.id)
 const done=b&&!b.rest
 const next=billsFor(l.id).find(i=>i.due.startsWith(nextMonth(month)))
 const status=done?'Оплачено':p?'Частично · '+esc(progress(b.amount,b.rest).label):'Не оплачено'
 const tone=done?'green':'peach'
 const period='За '+fullMonth(month).toLowerCase()
 const label=l.title?esc(l.title):'Кредит'
 const unscheduled=l.statement&&month<=l.through?
   `<button class="link statement" onclick="statement(${l.id})">Указать платёж ${icon('plus')}</button>`:
   '<small class="no-bill">В этом месяце платежа нет</small>'
 return `<article data-loan="${l.id}">
 <button class="top" onclick="details(${l.id},${b?.id||0})">
   ${brandBadge(l)}
   <span class="grow"><strong>${esc(l.bank)}</strong><small>${label}</small>${l.total&&!l.asOf?`<small class="principal">${money(l.total)}</small>`:''}</span>
   <span class="sr">Изменить кредит</span>
 </button>
 ${b?`<button class="info ${done?'settled':'pay'}" role="checkbox" aria-checked="${done?'true':p?'mixed':'false'}"
  aria-label="${done?'Посмотреть оплату':'Отметить оплату'} · ${period} · ${nameOf(l)} · ${money(b.amount)}"
  onclick="${done?'reviewPayment('+b.id+')':'pay('+b.id+')'}">
  <span class="value"><b>${money(b.amount)}</b><span class="${tone}">${status}</span></span>
  <span class="check">${done?icon('tick'):p?'−':''}</span>
 </button>
 <div class="bottom">
   <button class="when" onclick="${done?'reviewPayment':'remind'}(${b.id})">
     <span>${icon(done?'check':'calendar')}${period}</span>
     ${done?'':`<span>${icon('bell')}<span class="sr">Напоминание</span>${reminder(b,l)}</span>`}
   </button>
   ${done&&next?`<button class="future ${next.rest?'':'paid'}" onclick="move(1)"><span>${monthLabel(nextMonth(month))} ${icon('next')}</span>${!next.rest?'Оплачено':next.rest===next.amount?'Не оплачено':'Частично'}</button>`:!done?`<button class="record" onclick="pay(${b.id})">${p?'Доплатить '+money(b.rest):'Я оплатил'}</button>`:''}
 </div>`:unscheduled}
 </article>`
}
function reviewPayment(id){
 const b=bill(id), l=loan(b.loan)
 sheet('Оплачено',`<h3>${nameOf(l)}</h3>${db.payments.filter(p=>p.bill===id).map(line).join('')}`)
}
const fullMonth=m=>monthLabel(m)+' '+m.slice(0,4)
const clockText=(l,b)=>b?.reminderMinutes!=null?pad(Math.floor(b.reminderMinutes/60))+':'+pad(b.reminderMinutes%60):pad(l.hour)+':'+pad(l.minute||0)
function dayText(d){
 return dateLabel(d)+(d.slice(0,4)!==db.today.slice(0,4)?' '+d.slice(0,4):'')
}
function timeline(items,key,row){
 const groups=new Map()
 for(const item of items){
   const date=item[key]
   if(!groups.has(date))groups.set(date,[])
   groups.get(date).push(item)
 }
 return Array.from(groups,([date,list])=>`
 <section class="day">
  <h3><time datetime="${date}">${key==='period'?fullMonth(date):dayText(date)}</time>${date===db.today?'<span>Сегодня</span>':''}</h3>
  <div class="events">${list.map(row).join('')}</div>
 </section>`).join('')
}
function eventRow(l,action,value,detail,sub,kind=''){
 return `<button class="event ${kind}" onclick="${action}">
   ${brandBadge(l)}
   <span class="grow"><strong>${esc(l.bank)}</strong><small>${esc(l.title||'Кредит')}</small></span>
   <span class="event-value"><strong>${value}</strong><small>${detail}</small></span>
   ${icon('next')}
   ${sub?`<span class="event-sub">${sub}</span>`:''}
 </button>`
}
function remindersPage(){
 const active=db.loans.filter(l=>!l.closed)
 const loans=new Map(active.map(l=>[l.id,l]))
 const now=new Date(Date.now()+5*3600000).toISOString()
 const time=now.slice(0,10)===db.today?now.slice(11,16):'00:00'
 const seen=new Set()
 const events=db.bills.filter(b=>b.rest&&b.notify&&loans.has(b.loan)&&
   (b.notify>db.today||b.notify===db.today&&clockText(loans.get(b.loan),b)>=time))
   .sort((a,b)=>a.notify.localeCompare(b.notify)||clockText(loans.get(a.loan),a).localeCompare(clockText(loans.get(b.loan),b)))
   .filter(b=>!seen.has(b.loan)&&seen.add(b.loan))
 const first=events[0], l=first&&loans.get(first.loan)
 const others=active.filter(l=>!seen.has(l.id))
 const simultaneous=first?events.filter(b=>b.notify===first.notify&&clockText(loans.get(b.loan),b)===clockText(l,first)).length-1:0
 const header=pageHeader(`<div class="byline">${icon('clock')} Время Ташкента</div>`,`
 <div class="summary">
  <div><div class="caption">${first?'Ближайшее напоминание':'Расписание'}</div>
  <div class="big">${first?dayText(first.notify)+' · '+clockText(l,first):'Нет напоминаний'}</div>
  <div class="sub">${first?esc(l.bank)+(simultaneous?' и ещё '+simultaneous:' · '+money(first.rest,l.currency)):'Время можно задать для каждого кредита'}</div></div>
  <img src="/static/chime.svg" alt="">
 </div>`)
 return header+`<section class="loans journal">
 <div class="row heading"><h2>Расписание <em>${events.length}</em></h2></div>
 ${timeline(events,'notify',b=>{
   const l=loans.get(b.loan)
   const period=b.due.slice(0,7)
   return eventRow(l,`remind(${b.id})`,clockText(l,b),money(b.rest,l.currency),
     'За '+(period.slice(0,4)===b.notify.slice(0,4)?monthLabel(period):fullMonth(period)).toLowerCase(),'notice')
 })}
 ${others.length?`<section class="day"><h3>Без предстоящих уведомлений</h3><div class="events">${others.map(l=>
   eventRow(l,`editReminder(${l.id})`,l.remindDay===0||l.remindDay==null&&l.lead<0?'Выключено':'Нет дат','Настроить','','notice')).join('')}</div></section>`:''}
 ${!active.length?`<div class="empty">${icon('bell')}<h2>Нет активных кредитов</h2><button class="primary" onclick="navigate('loans')">Мои кредиты</button></div>`:''}
 </section>`
}

let historyMonth='',showArchive=false
function setArchive(value){
 showArchive=value
 render()
 main.scrollTop=0
}
function paymentDetails(id){
 const p=db.payments.find(p=>p.id===id)
 sheet('Детали оплаты',line(p))
}
function historyPage(){
 const loans=new Map(db.loans.map(l=>[l.id,l]))
 const bills=new Map(db.bills.map(b=>[b.id,b]))
 const closed=db.loans.filter(l=>l.closed)
 const records=db.payments.map(p=>({...p,period:(bills.get(p.bill)?.due||p.paid).slice(0,7)}))
 const months=[...new Set(records.map(p=>p.period))].sort().reverse()
 if(!months.includes(historyMonth))historyMonth=''
 const payments=records.filter(p=>!historyMonth||p.period===historyMonth)
   .sort((a,b)=>b.period.localeCompare(a.period)||b.id-a.id)
 const totals=new Map()
 for(const p of payments){
   const c=loans.get(p.loan).currency
   totals.set(c,(totals.get(c)||0)+p.amount)
 }
 const filter=`<div class="byline"><label class="period">
   ${icon('calendar')} ${historyMonth?fullMonth(historyMonth):'За всё время'} ${icon('next')}
   <select aria-label="За какой месяц" onchange="historyMonth=this.value;render();$('.period select').focus({preventScroll:true})">
    ${opt('','За всё время',!historyMonth)}${months.map(m=>opt(m,fullMonth(m),m===historyMonth)).join('')}
   </select>
 </label></div>`
 const header=pageHeader(showArchive?'<div class="byline">Архив кредитов</div>':filter,`
 <div class="summary">
 <div><div class="caption">${showArchive?'Закрытые кредиты':'Всего внесено'}</div>
 <div class="big">${showArchive?closed.length:Array.from(totals,([c,n])=>money(n,c)).join('<br>')||'0'}</div>
 <div class="sub">${showArchive?'Напоминания выключены':'Платежей · '+payments.length}</div></div>
 <img src="/static/receipt.svg" alt="">
 </div>`)
 const archiveList=`<div class="events">${closed.map(l=>eventRow(l,`archive(${l.id})`,'Восстановить',l.currency,'','restore')).join('')}</div>`
 const rows=timeline(payments,'period',p=>{
   const b=bills.get(p.bill)
   const l=loans.get(p.loan)
   return eventRow(l,`paymentDetails(${p.id})`,money(p.amount,l.currency),b?'Внесено':'В основной долг','','receipt')
 })
 return header+`<section class="loans journal">
 <div class="row heading"><h2>${showArchive?'Архив':'Платежи'}</h2>
 <button class="link" onclick="setArchive(${!showArchive})">${icon(showArchive?'prev':'archive')}${showArchive?'К платежам':'Архив · '+closed.length}</button></div>
 ${showArchive&&db.imported?`<button class="link restore-previous" onclick="restorePrevious()">${icon('history')} Вернуть список до импорта</button>`:''}
 ${showArchive&&closed.length?archiveList:!showArchive&&rows?rows:
 `<div class="empty">${icon(showArchive?'archive':'history')}<h2>${showArchive?'Архив пуст':'Платежей пока нет'}</h2><p>${showArchive?'Здесь появятся закрытые кредиты.':'Здесь появятся отметки за каждый месяц.'}</p></div>`}
 </section>`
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
const shortMonths=['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек']
function shiftMonth(key,delta){
 const d=new Date(key+'-01T00:00Z')
 d.setUTCMonth(d.getUTCMonth()+delta)
 return d.toISOString().slice(0,7)
}
function progress(total,left){
 const paid=total-left
 const rate=total?paid/total*100:0
 // Never show 0 or 100 for a partially paid month, even after rounding.
 const amounts={total,paid,left,rate}
 if(!total)return {...amounts,label:'—',state:'empty-month',status:'Нет платежей'}
 if(!left)return {...amounts,label:'100%',state:'complete',status:'Оплачено'}
 if(!paid)return {...amounts,label:'0%',state:'unpaid',status:'Не оплачено'}
 const label=rate<1?'<1%':rate>99?'>99%':Math.round(rate)+'%'
 return {...amounts,label,state:'part',status:'Частично'}
}
let stripStart
function paymentWindow(activeIds){
 // Keep the month buttons stationary on tap. Shift the window only at the ends.
 if(!stripStart||month<stripStart||month>shiftMonth(stripStart,6)){
   stripStart=shiftMonth(month,-3)
 }
 const months=new Map()
 for(let i=0;i<7;i++)months.set(shiftMonth(stripStart,i),[])
 for(const b of db.bills){
   if(activeIds.has(b.loan))months.get(b.due.slice(0,7))?.push(b)
 }
 return Array.from(months,([key,bills])=>({
   key,bills,...progress(sum(bills),sum(bills,'rest'))
 }))
}
function monthStrip(months){
 return `<div class="month-strip" role="group" aria-label="Оплата по месяцам">
 ${months.map(({key,state,status,label,rate})=>{
   const title=fullMonth(key)+' · '+status+(state==='empty-month'?'':' · '+label)
   const content=state==='complete'?icon('tick'):state==='unpaid'?'':esc(label)
   return `<button class="period-cell ${state}" data-month="${key}" aria-pressed="${key===month}"
     title="${esc(title)}" aria-label="${esc(title)}" onclick="selectMonth('${key}')">
     <span class="month-ring" style="--paid:${rate}%">${content}</span>
     <span>${shortMonths[+key.slice(5)-1]}</span>
   </button>`
 }).join('')}
 </div>`
}
function selectMonth(key){
 if(key===month)return
 month=key
 render()
}

function loansPage(){
 const active=db.loans.filter(l=>!l.closed)
 const cs=[...new Set(active.map(l=>l.currency))]
 if(!cs.includes(currency))currency=cs[0]||'UZS'
 const list=active.filter(l=>l.currency===currency)
 const activeIds=new Set(list.map(l=>l.id))
 const months=paymentWindow(activeIds)
 const {bills:due,total,paid,left,rate,label,status}=months.find(m=>m.key===month)
 const rows=list.flatMap(l=>{
   const matches=due.filter(b=>b.loan===l.id)
   return matches.length?matches.map(b=>card(l,b)):[card(l)]
 })
 const count=due.filter(b=>!b.rest).length
 const openCards=list.filter(l=>l.statement&&month<=l.through&&!due.some(b=>b.loan===l.id)).length
 const paidAmount=(paid/100).toLocaleString('ru-RU',{maximumFractionDigits:2})
 const currenciesBar=cs.length>1?`<div class="currencies">${cs.map(c=>`<button class="chip" aria-pressed="${currency===c}" onclick="currency='${c}';render()">${c}</button>`).join('')}</div>`:''
 return pageHeader(`
 <div class="switch" role="group" aria-label="Месяц платежа">
  <button aria-label="Предыдущий месяц" onclick="move(-1)">${icon('prev')}</button>
  <button title="Перейти к текущему месяцу" onclick="move(0)">${monthLabel(month)} ${month.slice(0,4)}</button>
  <button aria-label="Следующий месяц" onclick="move(1)">${icon('next')}</button>
 </div>
 `,`
  <div class="row caption"><span>${icon('wallet')}Осталось внести</span><span class="deadline">${count?'Оплачено '+count+' из '+due.length:status}</span></div>
  <div class="big">${money(left)}</div>
  ${monthStrip(months)}
  <div class="row payment-progress sub">
   <span>${total?'Внесено '+paidAmount+' из '+money(total).replace(' сум',' сум'):'За этот месяц платежей нет'}</span>
   <b>${esc(label)}</b>
  </div>
  <div class="amount-track" role="progressbar" aria-label="Оплачено за ${fullMonth(month).toLowerCase()}" aria-valuenow="${rate}" aria-valuetext="${esc(status+' '+label)}"><i style="transform:scaleX(${rate/100})"></i></div>
 `,currenciesBar)+`
 <section aria-label="Список кредитов" class="loans">
 <div class="row heading"><h2>Кредиты <em>${list.length}</em></h2>
 <div class="tools">${active.length>1?'<button class="link" onclick="sortLoans()">'+icon('sort')+' Порядок</button>':''}
 <button class="add primary" aria-label="Добавить кредит" onclick="edit()">${icon('plus')}</button></div></div>
 ${db.imported?`<p class="plan-hint">Прогноз от ${fmt(db.imported)}${openCards?' · Без суммы — '+openCards:''}</p>`:''}
 <div class="cards">${rows.join('')||`<div class="empty">${icon('wallet')}<h2>Пока нет кредитов</h2><button class="primary" onclick="edit()">Добавить первый кредит</button><p>Или отправьте боту в личный чат кредитный отчёт в формате HTML.</p></div>`}</div>
 </section>
`
}
function monthOptions(){
 const months=new Set([month])
 const d=new Date(db.today.slice(0,7)+'-01T00:00Z')
 d.setUTCMonth(d.getUTCMonth()-12)
 for(let i=0;i<=24;i++){
   months.add(d.toISOString().slice(0,7))
   d.setUTCMonth(d.getUTCMonth()+1)
 }
 return [...months].sort().map(m=>opt(m,fullMonth(m),m===month)).join('')
}
function edit(id){
 const l=loan(id)||{}, b=billsFor(id).find(i=>i.rest)||billsFor(id).at(-1)
 const monthly=l.monthly||b?.amount
 sheet(id?'Изменить кредит':'Новый кредит',
 field('Банк','bank',l.bank,'text','required maxlength="60" placeholder="Например, Kapitalbank"')+
 field('Название · необязательно','title',l.title,'text','maxlength="60" placeholder="Например, автомобиль"')+
 (l.asOf?'':`<div class="pair">${amount('Платёж в месяц','amount',monthly)}${id?'<b>'+l.currency+'</b>':select('Валюта','currency',currencies.map(c=>opt(c,c,c===currency)).join(''))}</div>`)+
 field(l.statement&&/карт/i.test(l.title)?'Лимит карты':'Сумма кредита · необязательно','total',decimal(l.total),'text','inputmode="decimal"')+
 (id?'':select('Первый месяц учёта','firstMonth',monthOptions()))+
 reminderFields(l),
 'Сохранить',id?'edit':'add',id?{loan:id,currency:l.currency,oldAmount:monthly}:{})
 bindReminderFields()
}
function editReminder(id){
 const l=loan(id)
 const {bank,title,total,currency}=l
 sheet('Напоминание',`<h3>${nameOf(l)}</h3>`+reminderFields(l),'Сохранить','edit',
   {loan:id,bank,title,total,currency},'Напоминание сохранено')
 bindReminderFields()
}
function reminderFields(l){
 const id=l.id
 const tomorrow=new Date(Date.parse(db.today)+86400000).toISOString().slice(0,10)
 const previous=id?l.previous:month>tomorrow.slice(0,7)
 const pick=id?l.remindDay:Number(tomorrow.slice(-2))
 return `<div class="pair">${select('Напоминать','remindDay',
 (id&&l.remindDay==null?opt('legacy',l.lead<0?'Выключено':'Как раньше',true):'')+
 Array.from({length:31},(_,i)=>opt(i+1,(i+1)+' числа',i+1===pick)).join('')+opt(0,'Выключить',l.remindDay===0))}${field('Ташкент','clock',pad(l.hour??10)+':'+pad(l.minute||0),'time','required step="600"')}</div>`+
 select('За какой месяц напомнить','period',opt('previous','За следующий месяц',previous)+opt('same','За текущий месяц',!previous))+
 '<p class="example"></p>'
}
function bindReminderFields(){
 const {remindDay:pick,period,firstMonth,clock}=form.elements
 const sync=()=>{
   const disabled=['legacy','0'].includes(pick.value)
   period.parentElement.hidden=disabled
   if(disabled){$('.example').textContent='';return}
   const now=new Date(Date.now()+5*3600000).toISOString()
   const time=now.startsWith(db.today)?now.slice(11,16):'00:00'
   let m=firstMonth?.value||month
   if(m<db.today.slice(0,7))m=db.today.slice(0,7)
   let date
   for(let i=0;i<3;i++){
     const [y,n]=m.split('-').map(Number)
     const d=new Date(Date.UTC(y,n-(period.value==='previous'?1:0),0))
     d.setUTCDate(Math.min(d.getUTCDate(),Number(pick.value)))
     date=d.toISOString().slice(0,10)
     if(date>db.today||date===db.today&&clock.value>time)break
     m=nextMonth(m)
   }
   $('.example').textContent=dayText(date)+' — за '+fullMonth(m).toLowerCase()+'. Только если не оплачено.'
 }
 pick.onchange=period.onchange=clock.onchange=sync
 if(firstMonth)firstMonth.onchange=sync
 sync()
}
function pay(id){
 const b=bill(id),l=loan(b.loan),period=b.due.slice(0,7)
 sheet('За '+fullMonth(period).toLowerCase(),`<h3>${nameOf(l)}</h3>
 <div class="mark-amount">${money(b.rest,l.currency)}</div>
 <details class="partial"><summary>Внести часть суммы</summary>
 ${amount('Сумма · '+l.currency,'amount',b.rest)}</details>`,
 'Отметить оплату','pay',{loan:l.id,bill:id,month:period},'Оплата записана')
 const partial=$('.partial'), input=form.elements.amount
 partial.ontoggle=()=>{
   if(!partial.open)input.value=decimal(b.rest)
 }
}
function remind(id){
 const b=bill(id),l=loan(b.loan),period=b.due.slice(0,7)
 const value=b.notify>=db.today?b.notify:''
 sheet('За '+fullMonth(period).toLowerCase(),`<h3>${nameOf(l)}</h3>`+
 select('Напоминание','mode',opt('once','Выбрать дату и время',true)+opt('repeat','По настройкам кредита')+opt('off','Отключить за этот месяц'))+
 `<div class="pair custom">
 ${field('Дата напоминания','reminder',value,'date',`required min="${db.today}"`)}
 ${field('Ташкент','clock',clockText(l,b),'time','required step="600"')}
 </div><p class="remind-info"></p>
 <button type="button" class="link" onclick="editReminder(${l.id})">Настроить каждый месяц ${icon('next')}</button>`,
 'Сохранить','remind',{loan:l.id,bill:id,month:period},'Настройки сохранены')
 const sync=()=>{
   const mode=form.elements.mode.value
   $('.custom').hidden=mode!=='once'
   for(const input of form.querySelectorAll('.custom input'))input.disabled=mode!=='once'
   $('.remind-info').textContent=mode==='once'?'После полной оплаты напоминание не придёт. Время с шагом 10 минут.':mode==='repeat'?'Использовать общее правило этого кредита.':'Остальные месяцы останутся без изменений.'
 }
 form.elements.mode.onchange=sync
 sync()
}
function adjust(id){
 const b=bill(id),l=loan(b.loan)
 if(!b.rest)return details(l.id,id)
 sheet('За '+fullMonth(b.due.slice(0,7)).toLowerCase(),amount('Сумма за месяц · '+l.currency,'amount',b.amount),
 'Сохранить','adjust',{loan:l.id,bill:id,month:b.due.slice(0,7)})
}
function paymentLabel(p){
 const b=bill(p.bill)
 return b?'За '+fullMonth(b.due.slice(0,7)).toLowerCase():'В основной долг'
}
function line(p){
 const l=loan(p.loan)
 return `<div class="entry"><b>${money(p.amount,l.currency)} · ${nameOf(l)}</b>
 <small>${paymentLabel(p)}${p.marked?'':' · '+payDate(p)} ${esc(p.note)}</small>
 <button class="link" type="button" onclick="undo(${p.id})">Отменить запись</button></div>`
}

function details(id,bid){
 const l=loan(id)
 const report=l.asOf?`<div class="entry">
  <small>Остаток по отчёту на ${fmt(l.asOf)}</small>
  <b>${money(l.balance,l.currency)}</b>
  <small>${l.statement&&/карт/i.test(l.title)?'Лимит карты':'Сумма договора'} · ${money(l.total,l.currency)}</small>
  <small>До ${fullMonth(l.through).toLowerCase()}</small>
 </div><p>${l.statement?'Сумму платежа укажите по выписке за каждый месяц.':'Взносы рассчитаны по прогнозу из отчёта. Точную сумму проверьте в приложении.'}</p>`:''
 sheet('Кредит',`<h3>${nameOf(l)}</h3>${report}<button type="button" class="primary full" onclick="edit(${id})">Изменить кредит</button>
 ${bid&&bill(bid).rest?`<button type="button" class="secondary full" onclick="adjust(${bid})">Изменить сумму за месяц</button>`:''}
 ${db.payments.filter(p=>p.loan===id).map(line).join('')}
 <button type="button" class="red" onclick="archive(${id})">Закрыть кредит</button>`)
}
function archive(id){
 const l=loan(id)
 sheet(l.closed?'Восстановить кредит?':'Закрыть кредит?',`<h3>${nameOf(l)}</h3><p>${l.closed?'Платежи и напоминания снова станут активны.':'Кредит уйдёт в архив. Напоминания отключатся, история расходов сохранится. Оплату нужно записать отдельно.'}</p>`,l.closed?'Восстановить':'В архив','archive',{loan:id})
}
function undo(id){
 const p=db.payments.find(p=>p.id===id)
 sheet('Отменить запись?',`<p>${nameOf(loan(p.loan))} · ${paymentLabel(p)} · ${money(p.amount,loan(p.loan).currency)}. Сумма будет удалена из истории, остаток взноса пересчитается.</p>`,'Удалить запись','undo',{loan:p.loan,payment:id},'Запись отменена')
}
initNav()
api().then(()=>{
 render()
 if(importTicket)openReport()
 updateWeather()
 setInterval(updateWeather,600000)
 document.addEventListener('visibilitychange',updateWeather)
}).catch(e=>{
 view.innerHTML=`<div class="empty"><h2>Вход через Telegram</h2><p>${esc(e.message)}</p><button class="secondary" onclick="location.reload()">Повторить</button></div>`
})
