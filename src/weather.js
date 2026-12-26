// One fixed forecast for the whole city. Do not forward client headers or query strings.
const forecast='https://api.open-meteo.com/v1/forecast?latitude=41.31&longitude=69.28'+
  '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m'+
  '&daily=temperature_2m_min,temperature_2m_max&wind_speed_unit=ms&timezone=Asia%2FTashkent&forecast_days=1'

export async function weather(origin){
  const cache=caches.default
  const key=new Request(origin+'/weather')
  const hit=await cache.match(key)
  if(hit)return hit
  try{
    const response=await fetch(forecast,{signal:AbortSignal.timeout(5000)})
    if(!response.ok)throw Error()
    const {current:c,daily}=await response.json()
    const data={temp:c.temperature_2m,feels:c.apparent_temperature,humidity:c.relative_humidity_2m,
      wind:c.wind_speed_10m,code:c.weather_code,day:c.is_day,
      low:daily.temperature_2m_min[0],high:daily.temperature_2m_max[0]}
    if(!Object.values(data).every(Number.isFinite)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.time))throw Error()
    const result=Response.json({...data,time:c.time},{headers:{'Cache-Control':'public, max-age=600'}})
    await cache.put(key,result.clone()).catch(()=>{})
    return result
  }catch{
    return Response.json({detail:'Погода временно недоступна'},{status:503,headers:{'Cache-Control':'no-store'}})
  }
}
