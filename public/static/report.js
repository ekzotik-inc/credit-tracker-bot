// Intentionally string-only. This file is also exercised by the Node tests.
;(()=>{
const check=(ok,error)=>{if(!ok)throw Error(error)}
const bad='Не удалось сверить действующие договоры. Отправьте полный HTML-отчёт на русском языке.'
const ensure=ok=>check(ok,bad)
const normalize=s=>s.toLowerCase().replaceAll('ў','у').replaceAll('қ','к').replaceAll('ҳ','х')
  .replaceAll('ғ','г').replace(/[^a-zа-яё0-9]+/g,'')
const catalog=globalThis.creditApps.flatMap(([bank,id,...aliases])=>
  [bank,...aliases].map(a=>({bank,aliases,key:normalize(a)}))).sort((a,b)=>b.key.length-a.key.length)
function identify(name){
  const key=normalize(name)
  const words=name.toLowerCase().split(/[^a-zа-яё0-9]+/i)
  const match=catalog.find(a=>a.key.length<=3?words.includes(a.key):key.includes(a.key))
  if(match)return {bank:match.bank,aliases:match.aliases,review:key.includes('neosolution'),source:name}
  const label=name.match(/["«“]([^"»”]{2,60})["»”]/)?.[1]||name.replace(/\s*\(\d+\)$/,'')
  return {bank:label.slice(0,60),aliases:[],review:true,source:name}
}

// Read only bounded, known report fields. Never render HTML, follow links or execute scripts.
function plain(s){
  ensure(s!=null&&s.length<2048)
  return s.replace(/<[^<>]{0,500}>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&quot;/gi,'"')
    .replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim()
}
function date(s){
  ensure(/^\d{4}-\d\d-\d\d$/.test(s)&&s>='1900-01-01'&&s<='2300-12-31'&&
    Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s))
  return s
}
function amount(str){
  const s=str.replace(/\s/g,'').replace(',','.')
  ensure(/^\d{1,13}(\.\d{1,2})?$/.test(s))
  const n=Math.round(Number(s)*100)
  ensure(n<=1e14)
  return n
}
function cells(row){
  return row.split(/<td\b/i).slice(1).map(cell=>{
    const start=cell.indexOf('>'),end=cell.indexOf('</td>')
    ensure(start>=0&&end>start&&end<2048)
    return cell.slice(start+1,end)
  })
}
function schedule(section,first,through){
  const start=section.indexOf('forecast-table')
  if(start<0)return {}
  const end=section.indexOf('</table>',start)
  ensure(end>start)
  const table=section.slice(start,end)
  const amounts={}
  ensure(table.includes('Январь')&&table.includes('Декабрь'))
  for(const row of table.split('<tr').slice(1)){
    const cols=cells(row)
    if(!cols.length)continue
    const year=plain(cols[0]).match(/^(\d{4})\s*г/)
    ensure(year&&cols.length===14)
    for(let m=1;m<=12;m++){
      const key=year[1]+'-'+String(m).padStart(2,'0')
      if(key<first)continue
      const values=Array.from(cols[m+1].matchAll(/<span\b[^>]*>([^<]*)<\/span>/gi),v=>amount(plain(v[1])))
      ensure(values.length===2)
      const sum=values[0]+values[1]
      if(!sum)continue
      ensure(key<=through&&!amounts[key]&&sum<=1e14)
      amounts[key]=sum
    }
  }
  return amounts
}
function title(kind,bank,opened,through){
  const months=(Number(through.slice(0,4))-Number(opened.slice(0,4)))*12+
    Number(through.slice(5,7))-Number(opened.slice(5,7))
  if(/кредитн\w*.*карт|кредитн.*лини/i.test(kind))return 'Кредитная карта'
  if(bank==='Uzum Nasiya'||/рассроч/i.test(kind))return months>0?'Рассрочка · '+months+' мес.':'Рассрочка'
  if(/микроза/i.test(kind))return 'Микрозайм'
  return kind.slice(0,48)
}
async function readReport(html,salt){
  const index=html.indexOf('ДЕЙСТВУЮЩИЕ ДОГОВОРА')
  const end=html.indexOf('</table>',index)
  ensure(index>0&&end>index&&end-index<350000)
  const asOf=date(html.slice(0,index).match(/Время запроса:[\s\S]{0,130}?(\d{4}-\d\d-\d\d)/)?.[1])
  const first=new Date(Date.UTC(Number(asOf.slice(0,4)),Number(asOf.slice(5,7)),1)).toISOString().slice(0,7)
  const summary=html.slice(index,end)
  ensure(summary.includes('№ договора')&&summary.includes('Итого'))
  const active=new Map()
  const ref=(name,num)=>normalize(name)+'|'+num
  for(const row of summary.split('<tr').slice(1)){
    const c=cells(row).map(plain)
    if(!c.length||c.includes('Итого'))continue
    ensure(c.length>=5&&c[1]&&c[2]&&c[1].length<300&&c[2].length<=150)
    check(c[3]==='UZS','В отчёте есть договоры в другой валюте. Автоимпорт пока поддерживает только сумы.')
    const key=ref(c[1],c[2])
    ensure(!active.has(key))
    active.set(key,amount(c[4]))
  }
  check(active.size,'В отчёте не нашлось действующих договоров.')
  check(active.size<=80,'Слишком много договоров для одного импорта.')
  const plans=[]
  const sections=html.slice(end).split('КРЕДИТОР:',501)
  ensure(sections.length<=500)
  for(const block of sections.slice(1)){
    const details=block.slice(0,12000)
    const field=name=>plain(details.match(new RegExp(name+':\\s*<b>([^<]*)</b>'))?.[1])
    if(field('Статус договора')!=='Открыт')continue
    const name=plain(details.match(/^\s*<span[^>]*>([^<]+)<\/span>/)?.[1])
    const number=field('Номер договора')
    const key=ref(name,number)
    if(!active.has(key))continue // closed, collateral or duplicate section
    ensure(field('Валюта договора').includes('860'))
    const opened=date(field('Дата начала договора'))
    const through=date(field('Дата окончания договора')).slice(0,7)
    const total=amount(field('Сумма договора'))
    const balance=amount(field('Остаток всей задолженности'))
    ensure(total>0&&Math.abs(balance-active.get(key))<=100)
    const app=identify(name)
    const kind=title(field('Вид кредита'),app.bank,opened,through)
    const amounts=kind==='Кредитная карта'?{}:schedule(block,first,through)
    const statement=!Object.keys(amounts).length
    // Scope the stable identifier to this journal. Never persist the contract number.
    const bytes=new TextEncoder().encode(JSON.stringify([salt,name.match(/\((\d{5})\)/)?.[1]||normalize(name),number,opened]))
    const contract=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
    plans.push({...app,contract,title:kind,opened,through,total,balance,amounts,statement,
      reference:amounts[first]||Object.values(amounts)[0]||null})
    active.delete(key)
    if(!active.size)break
  }
  ensure(!active.size&&new Set(plans.map(p=>p.contract)).size===plans.length)
  for(const p of plans){
    if(plans.some(q=>q!==p&&q.bank===p.bank&&q.title.split(' · ')[0]===p.title.split(' · ')[0])){
      p.title=p.title.slice(0,45)+' · '+p.opened.split('-').reverse().join('.')
    }
  }
  return {asOf,first,plans}
}

globalThis.creditReport={identify,readReport}
})()
