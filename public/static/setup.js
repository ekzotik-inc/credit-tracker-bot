const form=document.querySelector('form')
form.onsubmit=async event=>{
  event.preventDefault()
  const input=form.querySelector('input')
  const result=document.querySelector('#result')
  const link=result.querySelector('a')
  const status=result.querySelector('p')
  link.hidden=true
  result.hidden=false
  status.textContent='Подключаю…'
  form.querySelector('button').disabled=true
  try {
    const r=await fetch('/connect',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({key:input.value})})
    input.value=''
    const data=await r.json()
    if(!r.ok)throw new Error(data.detail)
    status.textContent=data.linked?'Владелец уже привязан. Откройте бота снова.':
      'Нажмите на ссылку и затем «Старт» в Telegram в течение 10 минут. Не пересылайте ссылку, она даёт доступ владельца.'
    link.href=data.url
    link.hidden=false
  }catch(e){status.textContent=e.message}
  finally{form.querySelector('button').disabled=false}
}
