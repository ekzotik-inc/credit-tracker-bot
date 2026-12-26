import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Miniflare} from 'miniflare'

test('Tashkent weather uses a fixed location, validates the response and shares a city cache',async t=>{
  const calls=[]
  const mf=new Miniflare({
    modules:true,modulesRules:[{type:'ESModule',include:['**/*.js']}],
    scriptPath:'src/worker.js',compatibilityDate:'2025-10-01',cf:false,
    outboundService:async request=>{
      calls.push(request)
      if(calls.length===1)return new Response('Busy',{status:503})
      const current={time:'2026-12-26T09:45',temperature_2m:calls.length===2?null:-4.3,
        apparent_temperature:-8,relative_humidity_2m:64,weather_code:2,is_day:1,wind_speed_10m:.78}
      return Response.json({current,daily:{temperature_2m_min:[-7],temperature_2m_max:[-1]}})
    }
  })
  t.after(()=>mf.dispose())
  const get=()=>mf.dispatchFetch('https://example.workers.dev/weather?latitude=0',{headers:{'X-Telegram':'test-only'}})
  assert.equal((await get()).status,503)
  assert.equal((await get()).status,503)
  const result=await get()
  assert.equal(result.status,200)
  assert.equal((await result.json()).temp,-4.3)
  const cached=await mf.dispatchFetch('https://example.workers.dev/weather')
  assert.equal((await cached.json()).low,-7)
  assert.equal(calls.length,3)
  const source=new URL(calls[0].url)
  assert.equal(source.hostname,'api.open-meteo.com')
  assert.equal(source.searchParams.get('latitude'),'41.31')
  assert.equal(source.searchParams.get('longitude'),'69.28')
  assert.equal(calls[0].headers.has('X-Telegram'),false)
})
