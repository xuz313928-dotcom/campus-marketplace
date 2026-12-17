const $=s=>document.querySelector(s)
const labels={name:'姓名',phone:'手机号码',job:'应聘岗位',city:'期望工作城市',email:'电子邮箱',experience:'工作年限',degree:'最高学历',school:'毕业院校',major:'所学专业',details:'工作或项目经历',skills:'技能与自我介绍'}
const dialog=$('dialog')
let key='', rows=[], visible=[], selected
function date(row){
  return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(row.submitted)
}
async function api(path,body){
  const response=await fetch('/api/'+path,{
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    method:body?'POST':'GET',body:JSON.stringify(body),signal:AbortSignal.timeout(20000)
  })
  const result=await response.json()
  if(!response.ok)throw Error(result.message)
  return result
}
function textElement(tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  return el
}
function render(){
  const query=$('input[type=search]').value.trim().toLowerCase()
  const state=$('#inbox select').value
  visible=rows.filter(r=>(!state || r.state===state) && Object.values(r.profile).some(v=>v.toLowerCase().includes(query)))
  $('#items').replaceChildren()
  $('#count').textContent=!rows.length?'暂时还没有收到简历':('显示 '+visible.length+' 份，共 '+rows.length+' 份')
  $('#export').disabled=visible.length===0
  for(const row of visible){
    const button=document.createElement('button')
    for(const value of [row.profile.name,row.profile.job,row.profile.phone,date(row),row.state])
      button.append(textElement('span',value))
    button.onclick=()=>{
      selected=row
      $('dialog .error').textContent=''
      $('dialog select').value=row.state
      const dl=$('dl')
      dl.replaceChildren(textElement('dt','提交时间'),textElement('dd',date(row)))
      for(const [name,label] of Object.entries(labels))
        if(row.profile[name])dl.append(textElement('dt',label),textElement('dd',row.profile[name]))
      dialog.showModal()
      dialog.scrollTop=0
    }
    $('#items').append(button)
  }
}
async function refresh(){
  $('.error').textContent=''
  $('.login button').disabled=$('#refresh').disabled=true
  const all=[]
  try {
    for(;;){
      const {items}=await api('list'+(all.length?'?before='+all.at(-1).id:''))
      all.push(...items)
      if(items.length<50)break
    }
    rows=all
    $('.login').hidden=true
    $('.login input').value=''
    $('#inbox').hidden=$('#logout').hidden=false
    render()
  } catch(e){$('.error').textContent=e.message || '无法读取，请重试。'}
  finally {$('.login button').disabled=$('#refresh').disabled=false}
}
$('.login').onsubmit=e=>{
  e.preventDefault()
  key=$('.login input').value.trim()
  refresh()
}
$('#logout').onclick=()=>location.replace('/admin')
$('#refresh').onclick=refresh
$('input[type=search]').oninput=$('#inbox select').onchange=render
$('#close').onclick=()=>dialog.close()
$('#print').onclick=()=>window.print()
window.onbeforeprint=()=>{
  if(dialog.open)$('#printout').replaceChildren($('dialog h2').cloneNode(true),$('dialog dl').cloneNode(true))
}
window.onafterprint=()=>$('#printout').replaceChildren()
async function manage(action){
  if(action==='delete' && !confirm('永久删除这份简历？删除后无法恢复。'))return
  const row=selected
  $('#delete').disabled=$('#status').disabled=true
  try {
    await api('manage',{id:row.id,action})
    if(action==='delete')rows=rows.filter(r=>r.id!==row.id)
    else row.state=action
    if(row===selected)dialog.close()
    render()
  }catch(e){$('dialog .error').textContent=e.message}
  finally {$('#delete').disabled=$('#status').disabled=false}
}
$('#status').onclick=()=>manage($('dialog select').value)
$('#delete').onclick=()=>manage('delete')
function cell(value) {
  const text=String(value).replaceAll('"','""')
  return '"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(text)?"'":'')+text+'"'
}
$('#export').onclick=()=>{
  const values=[['提交时间','状态',...Object.values(labels)],...visible.map(r=>[date(r),r.state,...Object.keys(labels).map(k=>r.profile[k])])]
  const csv=values.map(line=>line.map(cell).join(',')).join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}))
  a.download='应聘简历.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
