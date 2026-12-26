import {reminderDate} from './ledger.js'

let initialized
export async function init(db){
  if(initialized===db)return
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS tracker (id INTEGER PRIMARY KEY CHECK(id=1),owner INTEGER,url TEXT NOT NULL,pairing TEXT,expires INTEGER,rev INTEGER NOT NULL DEFAULT 0,ledger TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS delivered (notice TEXT PRIMARY KEY,until INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ledger_backups(owner INTEGER NOT NULL,reason TEXT NOT NULL,rev INTEGER NOT NULL,ledger TEXT NOT NULL,PRIMARY KEY(owner,reason))'),
    db.prepare('CREATE TABLE IF NOT EXISTS journals(owner INTEGER PRIMARY KEY,rev INTEGER NOT NULL DEFAULT 0,ledger TEXT NOT NULL,wake INTEGER,salt TEXT DEFAULT (hex(randomblob(24))))'),
    db.prepare('CREATE INDEX IF NOT EXISTS due ON journals(wake)'),
    db.prepare('CREATE TABLE IF NOT EXISTS uploads(owner INTEGER PRIMARY KEY,id TEXT NOT NULL,file TEXT NOT NULL,message INTEGER NOT NULL,expires INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS expiring ON uploads(expires)'),
    // Preserve the old owner's id, revision, marks and backup chain, even on cold starts.
    db.prepare('INSERT OR IGNORE INTO journals(owner,rev,ledger,wake) SELECT owner,rev,ledger,0 FROM tracker WHERE id=1 AND owner IS NOT NULL AND NOT EXISTS(SELECT 1 FROM journals j WHERE j.owner=tracker.owner)')
  ])
  initialized=db
}

export function nextWake(state,after=0){
  const loans=new Map(state.loans.map(l=>[l.id,l]))
  let next=Infinity
  for(const b of state.bills){
    const l=loans.get(b.loan)
    if(l.closed||!b.rest)continue
    const date=reminderDate(b,l)
    if(!date)continue
    const start=Date.parse(date+'T00:00:00+05:00')
    const at=start+(b.reminderMinutes??(l.hour*60+(l.minute||0)))*60000
    if(at>after&&start+86400000>Date.now())next=Math.min(next,at)
  }
  return Number.isFinite(next)?next:null
}
