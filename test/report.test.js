import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../public/static/apps.js'
import '../public/static/report.js'
import {validatedReport} from '../src/import.js'
import {empty} from '../src/ledger.js'
import {replacePlan} from '../src/plans.js'

const {identify,readReport}=globalThis.creditReport
const html='<html>Время запроса: </span><span>2024-12-05, 12:00</span>ДЕЙСТВУЮЩИЕ ДОГОВОРА'+
 '<table><tr><th>№ договора</th></tr><tr><td>1</td><td>Agrobank</td><td>demo-id</td><td>UZS</td><td>101</td></tr>'+
 '<tr><td>Итого</td></tr></table>КРЕДИТОР: <span>Agrobank</span>'+
 'Статус договора:<b>Открыт</b>Номер договора:<b>demo-id</b>Валюта договора:<b>Узбекский сум (860)</b>'+
 'Дата начала договора:<b>2024-05-01</b>Дата окончания договора:<b>2025-05-01</b>Сумма договора:<b>200</b>'+
 'Остаток всей задолженности:<b>101.00</b>Вид кредита:<b>Микрозаем</b>'+
 '<table class="forecast-table"><tr><th>Январь</th><th>Декабрь</th></tr><tr><td>2025 г.</td><td>ОД %</td>'+
 '<td><span>100</span><span>5</span></td>'+'<td><span>0</span><span>0</span></td>'.repeat(11)+
 '</tr></table>КРЕДИТОР: <span>Agrobank</span>Статус договора:<b>Закрыт</b></html>'

test('Report reader reconciles the active list, sums principal and interest and excludes identifiers',async()=>{
 const doc=validatedReport(await readReport(html,'one'))
 assert.equal(doc.plans.length,1)
 assert.equal(doc.plans[0].bank,'Agrobank Mobile')
 assert.deepEqual(doc.plans[0].amounts,{'2025-01':10500})
 assert.doesNotMatch(JSON.stringify(doc),/demo-id/)
 assert.notEqual(doc.plans[0].contract,(await readReport(html,'two')).plans[0].contract)
 const card=await readReport(html.replace('Микрозаем','Кредитная карта'),'one')
 assert.deepEqual(card.plans[0].amounts,{})
 for(const text of ['bad',html.replace('UZS','USD'),html.replace('101.00','510.00'),html.replace('Открыт','Закрыт'),html.replace('100</span>','bad</span>')]){
   await assert.rejects(readReport(text,'one'))
 }
 assert.throws(()=>validatedReport({...doc,plans:doc.plans.concat(doc.plans)}))
 assert.throws(()=>validatedReport({...doc,plans:[{...doc.plans[0],amounts:{'2025-03':-1}}]}))
})
test('Import preserves variable bills, closed history and separate loans, even with repeated same-day updates',async()=>{
 const doc=validatedReport(await readReport(html.replace('Микрозаем','Кредитная карта'),'one'))
 const s=replacePlan(empty(),doc,true)
 s.bills.push({id:++s.seq,loan:s.loans[0].id,due:'2025-03-01',amount:400,rest:400})
 s.loans.push({id:++s.seq,bank:'Manual',currency:'UZS'})
 const result=replacePlan(s,doc,true)
 assert.equal(result.loans.length,2)
 assert.equal(result.bills[0].amount,400)
 assert.equal(result.loans[0].id,s.loans[0].id)
})
test('35 banks, distinct bundled icons and local fallback',()=>{
 const list='Миллий банк|ХАЛК БАНКИ|Асакабанк|Узсаноаткурилишбанки|Агробанк|Банк развития бизнеса|Турон банк|Микрокредитбанк|Алокабанк|AVO BANK|ABB Давр Банк|Мадад Инвест Банк|Ориент Финанс|Octobank|Пойтахт банк|Таянч микромолия банки|Invest Finance Bank|Ипак Йули|Универсал банк|APEX BANK|ASIA ALLIANCE BANK|Трастбанк|Капиталбанк|Open bank|Гарант банк|Hamkorbank|TBC Bank|ANOR BANK|UZUM BANK|HAYOT BANK|КДБ Банк Узбекистан|Ziraat Bank Uzbekistan|Содерот|Tenge Bank|Ипотека-банк'.split('|')
 const ids=new Set(list.map(name=>appIcons.get(identify(name).bank.toLowerCase())))
 assert.equal(ids.size,35)
 assert.ok(!ids.has(undefined))
 for(const id of new Set(appIcons.values())){
   const buf=readFileSync('public/static/apps/'+id+(id==='saderat'?'.png':'.jpg'))
   assert.ok(buf.length>200&&[0xff,0x89].includes(buf[0]))
 }
 assert.equal(identify('МФО «Demo»').review,true)
 assert.equal(identify('TEZCOIN').bank,'Uzum Nasiya')
 assert.equal(identify('SHAFFOF-MOLIYA').bank,'Uzum Nasiya')
})
