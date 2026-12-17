const $ = s=>document.querySelector(s)
const form=$('#apply')
const sections = [...form.querySelectorAll('section')]
const labels={name:'姓名',phone:'手机号码',job:'应聘岗位',city:'期望工作城市',email:'电子邮箱',experience:'工作年限',degree:'最高学历',school:'毕业院校',major:'所学专业',details:'工作或项目经历',skills:'技能与自我介绍'}
const draftKey='resume.draft'
let current=0
let ticket=crypto.randomUUID()
try {
  const draft=JSON.parse(sessionStorage.getItem(draftKey))
  if(draft) {
    for(const key in labels) form.elements[key].value=draft[key] || ''
    ticket=draft.ticket
  }
} catch {$('#draft').textContent='刷新后需要重新填写'}
function profile() {
  return Object.fromEntries(new FormData(form))
}
form.oninput=event=>{
  event.target.setCustomValidity('')
  $('.error').textContent=''
  if(event.target.name==='consent')return
  ticket=crypto.randomUUID()
  try { sessionStorage.setItem(draftKey,JSON.stringify({...profile(),ticket})) }
  catch {$('#draft').textContent='刷新后需要重新填写'}
}
function show(step) {
  current=step
  sections.forEach((s,i)=>s.hidden=i!==step)
  document.querySelectorAll('li').forEach((li,i)=>{
    li.setAttribute('aria-current',i===step?'step':'false')
    li.classList.toggle('done',i<step)
    li.firstChild.textContent=i<step?'✓':i+1
  })
  if(step===2){
    const dl=$('dl')
    dl.replaceChildren()
    for(const [key,value] of Object.entries(profile())){
      if(!labels[key] || !value.trim())continue
      const dt=document.createElement('dt'),dd=document.createElement('dd')
      dt.textContent=labels[key]
      dd.textContent=value.trim()
      dl.append(dt,dd)
    }
  } else form.elements.consent.checked=false
  $('#back').hidden=step===0
  $('#draft').hidden=step!==0
  $('#next').textContent=step===2?'确认投递':'下一步'
  $('.error').textContent=''
  sections[step].querySelector('h2').focus({preventScroll:true})
  window.scrollTo(0,0)
}
$('#back').onclick=()=>show(current-1)
form.onsubmit=async event=>{
  event.preventDefault()
  for (const input of sections[current].querySelectorAll('input,select,textarea')){
    if(input.required && !input.value.trim())input.setCustomValidity('请填写此项')
    if(!input.reportValidity())return
  }
  if(current<2)return show(current+1)
  if($('button[type=submit]').disabled)return
  $('button[type=submit]').disabled=$('#back').disabled=true
  $('#next').textContent='提交中…'
  try {
    const res=await fetch('/api/apply',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...profile(),ticket,consent:form.elements.consent.checked}),signal:AbortSignal.timeout(20000)})
    const result=await res.json()
    if(!res.ok || !result.ok){$('.error').textContent=result.message || '未能提交，请重试。';return}
    try { sessionStorage.removeItem(draftKey) } catch {}
    form.reset()
    $('dl').replaceChildren()
    form.hidden=$('.hero').hidden=true
    $('article').hidden=false
    $('article h2').focus()
  } catch { $('.error').textContent='网络异常，未能确认投递结果。请再次点击确认投递。' }
  finally {
    $('button[type=submit]').disabled=$('#back').disabled=false
    $('#next').textContent='确认投递'
  }
}
$('#again').onclick=()=>{
  $('article').hidden=true
  form.hidden=$('.hero').hidden=false
  ticket=crypto.randomUUID()
  show(0)
}
