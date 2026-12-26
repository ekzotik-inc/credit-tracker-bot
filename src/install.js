// Temporary, write-only data migration. Only the exact deployment-approved
// document can run. The random nonce and all report fields stay out of git.
import {check} from './ledger.js'
import {replacePlan,swapLedger} from './plans.js'
export async function install(env,origin,raw,digest){
  check(Date.now()<1798303767000 && await digest(raw)==='4b4f8f1e02e604952f4f6ee5662700bdb3c74da6607c597cc82df630c25cd046','Недоступно',403)
  const doc=JSON.parse(raw)
  const db=env.DB
  const row=await db.prepare('SELECT owner,url,rev,ledger FROM tracker WHERE id=1').first()
  check(row?.owner && new URL(row.url).origin===origin,'Нет подключённого владельца',409)
  const before=JSON.parse(row.ledger)
  const state=replacePlan(before,doc)
  await db.prepare('CREATE TABLE IF NOT EXISTS ledger_backups(owner INTEGER NOT NULL,reason TEXT NOT NULL,rev INTEGER NOT NULL,ledger TEXT NOT NULL,PRIMARY KEY(owner,reason))').run()
  const reason='before-'+doc.asOf
  check(!await db.prepare('SELECT 1 FROM ledger_backups WHERE owner=? AND reason=?').bind(row.owner,reason).first(),'Уже применено',409)
  await swapLedger(db,row,state,reason)
  const current=await db.prepare('SELECT ledger FROM tracker WHERE id=1 AND owner=?').bind(row.owner).first()
  const backup=await db.prepare('SELECT ledger FROM ledger_backups WHERE owner=? AND reason=?').bind(row.owner,reason).first()
  check(current.ledger===JSON.stringify(state)&&backup.ledger===row.ledger,'Не удалось сверить запись',409)
  const active=state.loans.filter(l=>!l.closed)
  const first=state.bills.filter(b=>b.due.startsWith(doc.first)&&active.some(l=>l.id===b.loan))
  return {verified:true,contracts:active.length,statements:active.filter(l=>l.statement).length,
    matched:active.filter(l=>l.id<=before.seq).length,marks:state.payments.length,
    first:first.length,settled:first.filter(b=>!b.rest).length,backup:true}
}
