import {getStudy,getPolicy,replayTerm,describe} from './lib/term.mjs'
import {readArchive,pollInterval} from './lib/live.mjs'
import {pad,format} from './lib/picks.mjs'

const $=id=>document.getElementById(id)
const int=n=>Number(n).toLocaleString('zh-CN')
const money=n=>n==null?'金额未知':(n<0?'−':'')+int(Math.abs(n))+' 元'
const pct=(p,d=4)=>(p*100).toFixed(d)+'%'
const pp=p=>(p*100).toFixed(4)+' 个百分点'
const b=x=>'<b>'+x+'</b>'
const small=x=>'<small>'+x+'</small>'
let study, mode='unique', n=2108, sample=0, runID=0, all, replay, cursor=0, prevHistory
const current=()=>study.terms[n]
const stat=()=>current()[mode]
const label=id=>study.names[id]||id
const bar=(v,p)=>'<i class="bar"><i style="width:'+Math.min(100,v/p*100)+'%"></i></i>'
const table=(head,rows)=>'<table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(([active,...values])=>'<tr'+(active?' class="active"':'')+'>'+values.map((v,i)=>'<td data-label="'+head[i]+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
function csv(filename,rows){
  const content=rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF'+content],{type:'text/csv;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url;link.download=filename+'.csv';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),3000)
}
function rankRows(){
  const ix=mode==='unique'?4:3
  return Object.entries(current().fixed).filter(([,r])=>r[ix]!=null)
    .map(([id,r])=>[id,label(id),r[ix],r[0],r[1],r[2]]).sort((a,b)=>a[2]-b[2])
}
function showRank(){
  const q=$('filterRule').value.toLowerCase().trim()
  const ranked=rankRows().filter(([id,name])=>(id+name).toLowerCase().includes(q))
  $('allRules').innerHTML=ranked.length?table(['搭配与对照','盈利概率','回本概率','亏损概率','净额中位数'],
    ranked.map(([id,name,rank,p,e,med])=>[rank===1,rank+'　'+name+small(id),bar(p,stat().p)+b(pct(p)),pct(e,5),pct(1-p-e,3),money(med)])):'没有匹配的规则'
}
function render(){
  const t=current(),r=stat(),base=t.fixed.uniform[0],fixed=t.fixed[r.best][0],old=t.fixed.adaptive[0]
  $('scope').textContent=study.terms[study.max].from+' 至 '+t.to+' · 共 '+int(study.max)+' 期'
  for(const b of $('modes').children)b.setAttribute('aria-pressed',b.dataset.mode===mode)
  for(const b of $('choices').children)b.setAttribute('aria-pressed',Number(b.dataset.n)===n)
  $('caption').textContent=t.from+' 至 '+t.to+'　·　'+int(n)+' 期'
  $('prob').textContent=pct(r.p)
  $('facts').innerHTML=[['总票款',money(10*n)],['净额中位数',money(r.med)],['亏损概率',pct(r.loss,3)]].map(([k,v])=>'<span>'+k+b(v)+'</span>').join('')
  $('delta').textContent='动态组比普通随机高 '+pp(r.p-base)+'，比最佳固定方案高 '+pp(r.p-fixed)+'。'
  $('bars').innerHTML=[['动态组合',r.p],['最佳固定',fixed],['原单期规则',old],['普通随机',base]].map(([name,p])=>
    '<div class="comparison"><span>'+name+'</span><span class="track"><i style="width:'+p/r.p*100+'%"></i></span><strong>'+pct(p)+'</strong></div>').join('')
  $('champ').textContent='最佳固定搭配为「'+label(r.best)+'」。'+(r.best===r.start?'动态组以它起步，逐期决定是否换搭配。':'动态组从「'+label(r.start)+'」起步。')
  $('risk').textContent='每 1 万次同样长度的模拟，约 '+int(Math.round(10000*r.p))+' 次盈利，约 '+int(Math.round(10000*r.loss))+' 次亏损。中间 90% 的累计净额落在 '+money(r.p05)+' 到 '+money(r.p95)+' 之间。'
  $('simulation').textContent=(mode==='unique'?'真实开奖号码逐注核对 100 万轮，':'奖金分布独立模拟 100 万轮，')+int(r.real??r.mc)+' 轮盈利。'
  $('make').hidden=mode==='repeat'
  $('make').href='./?plan=long&n='+n+'#generate'
  $('lengths').innerHTML=table(['期数与最佳固定搭配','动态盈利率','固定最佳','原单期规则','普通随机','动态净额中位数'],
    Object.entries(study.terms).map(([key,item])=>{
      const row=item[mode]
      return [+key===n,'<button data-n="'+key+'" aria-pressed="'+(+key===n)+'">'+int(key)+' 期</button>'+small(label(row.best)),
        bar(row.p,0.021)+'<b class="measure">'+pct(row.p)+'</b>',pct(item.fixed[row.best][0]),pct(item.fixed.adaptive[0]),pct(item.fixed.uniform[0]),money(row.med)]
    }))
  $('why').textContent='以同一组六红配五个蓝球为例。如果命中五个红球且蓝球也落在这五个号码中，三等奖和四注四等奖合计 3,800 元。对 450 期的 4,500 元票款帮助很大，对 750 期的 7,500 元就有限。多期结果还取决于其他期的奖金。'
  const emp=[...t.replay,['dynamic','动态五注互异',t.unique.real,t.unique.realMed,t.unique.lo,t.unique.hi]]
  const hot=emp.find(r=>r[0]==='hot50')
  $('empirical').innerHTML=table(['回放方式','盈利次数','盈利率','模拟 95% 区间','净额中位数'],
    emp.sort((a,b)=>b[2]-a[2]).map(([id,name,count,med,lo,hi])=>[id==='dynamic',name,int(count),pct(count/1000000),pct(lo)+' – '+pct(hi),money(med)]))
  $('heat').textContent='热号组按前 50 期频次加 1 取号，历史不足时用已有期数。五注共用五个红球和一个蓝球。该组模拟盈利率为 '+pct(hot[2]/1000000)+'，同结构均匀取号的分布计算结果为 '+pct(t.fixed.near5[0])+'。历史差异不能证明下期热号更容易开出。'
  const ranges=study.rolling.filter(row=>row[1]===mode)
  $('stability').innerHTML=table(['窗口','起点数','最低盈利率','中位盈利率','最高盈利率','相对固定最佳的中位差'],
    ranges.map(([range,,cnt,min,med,max,diff])=>[range===n+'期',range,int(cnt),min.toFixed(4)+'%',b(med.toFixed(4)+'%'),max.toFixed(4)+'%',diff.toFixed(4)+' 个百分点']))
  $('overlap').textContent='共 5,586 个固定期数窗口和 41 个自然年窗口，其中 3 个起止区间重复。各窗口高度重叠，无法当作独立历史。相对固定最佳的差值按每一个窗口单独计算。'
  $('caveat').textContent='所选历史期内有 '+t.special+' 期执行福运奖，'+t.low+' 期的二等奖单注金额不高于全程票款。'+t.missing+' 期未开出一等奖，模型仅将假设命中视为已超过总成本，不虚构金额。未计税费、额外派奖、浮动奖金因新增中奖注数而发生的变化或资金时间成本。'
  $('filterRule').value=''
  showRank()
  run()
}
function choose(event){
  const b=event.target.closest('button')
  if(!b)return
  if(b.dataset.mode)mode=b.dataset.mode
  if(b.dataset.n)n=Number(b.dataset.n)
  render()
}
function saveResults(){
  csv('双色球-长期累计-'+mode,[['期数','起始期','结束期','总成本（元）','动态盈利率','回本率','亏损率','净额中位数（元）','固定最佳','固定最佳盈利率','单期规则盈利率','普通随机盈利率'],
  ...Object.entries(study.terms).map(([key,t])=>{
    const s=t[mode]
    return [key,t.first,study.last,10*key,pct(s.p,8),pct(s.e,8),pct(s.loss,8),s.med,label(s.best),pct(t.fixed[s.best][0],8),pct(t.fixed.adaptive[0],8),pct(t.fixed.uniform[0],8)]
  })])
}
function saveRank(){
  csv('双色球-'+n+'期-'+mode,[['规则编号','名称','排名','盈利率','回本率','亏损率','净额中位数（元）'],...rankRows().map(([id,name,i,p,e,m])=>[id,name,i,pct(p,9),pct(e,9),pct(1-p-e,9),m])])
}

async function fullArchive(){
  const [recent,early]=await Promise.all([readArchive(),fetch('./earlier.json?v=2',{cache:'no-cache'}).then(r=>r.json())])
  const joined=recent.concat(early.filter(d=>d.issue<recent.at(-1).issue))
  if(!joined.every((d,i)=>/^20\d{5}$/.test(d.issue)&&/^20\d\d-\d\d-\d\d$/.test(d.date)&&(!i||(
    joined[i-1].date>d.date&&(+joined[i-1].issue===+d.issue+1||joined[i-1].issue===String(+d.issue.slice(0,4)+1)+'001')))))throw Error('期次不连续')
  return joined
}
async function run(recheck=false){
  const id=++runID
  if(!recheck)$('path').hidden=true
  $('exportPath').disabled=true
  $('sampleStatus').textContent='正在逐期核算五注…'
  try{
    const [data,env]=await Promise.all([!all||recheck?fullArchive():all,getPolicy(mode)])
    if(id!==runID)return
    if(!all||data[0].issue>=all[0].issue)all=data
    const list=$('end').value==='report'?all.filter(d=>d.issue<=study.last):all
    const strategy=$('method').value==='champ'?stat().best:$('method').value
    replay=replayTerm(env,list,n,strategy,sample)
    const first=replay.rows[0].d, last=replay.rows.at(-1).d
    $('sampleStatus').textContent='第 '+int(sample+1)+' 组 · 第 '+first.issue+' 至 '+last.issue+' 期 · '+(mode==='unique'?'五注互异':'允许整注重复')+' · '+(strategy==='dynamic'?'动态调整 '+replay.changes+' 次':label(strategy))
    $('totals').innerHTML=[['总票款',money(10*n)],['累计奖金',money(replay.amount)],['最终净额',money(replay.net)],['中奖期数',int(replay.winningDraws)+' / '+int(n)],['中奖注数',int(replay.wins)+' / '+int(n*5)]].map(([k,v])=>'<span>'+k+'<strong>'+v+'</strong></span>').join('')
    $('path').hidden=false
    $('startDate').textContent=first.date
    $('endDate').textContent=last.date
    $('step').max=n
    $('exportPath').disabled=false
    $('restore').disabled=sample===0
    const pos=recheck&&prevHistory===last.issue?Math.min(cursor,n-1):n-1
    prevHistory=last.issue
    inspect(pos)
  }catch(err){
    if(id!==runID)return
    $('path').hidden=true
    $('sampleStatus').textContent='回放暂不可用。'+err.message+'。可点“重读开奖”重试。'
  }
}
function balls(ticket,d){
  return '<span class="numbers">'+[...ticket.reds,ticket.blue].map((num,i)=>
    '<b class="'+(d&&!(i===6?d.blue===num:d.reds.includes(num))?'miss':'')+'">'+pad(num)+'</b>').join('')+'</span>'
}
function inspect(i){
  if(!replay)return
  cursor=Math.max(0,Math.min(replay.rows.length-1,i))
  $('step').value=cursor+1
  $('before').disabled=cursor===0
  $('after').disabled=cursor===replay.rows.length-1
  const {d,layout,group,net}=replay.rows[cursor]
  $('hoverText').textContent=d.date+' · 第 '+d.issue+' 期 · '+money(net)
  $('drawMeta').innerHTML='<div><strong>第 '+d.issue+' 期</strong>'+small(d.date+(d.special?' · 福运奖期':''))+'</div>'+balls(d)+'<div>本期奖金 '+b(money(group.amount))+small('当期净额 '+money(group.amount===null?null:group.amount-10))+'</div>'
  $('numbers').innerHTML=group.tickets.map((ticket,k)=>{
    const result=group.results[k]
    return '<div class="singleRow"><span>'+(k+1)+'</span>'+balls(ticket,d)+'<span>'+result.redHits+' 红 + '+Number(result.blueHit)+' 蓝</span><span>'+result.label+'</span><strong>'+money(result.amount)+'</strong></div>'
  }).join('')
  const shape=study.layouts.find(x=>x.id===layout)
  $('shape').textContent=label(layout)+' · '+(shape?describe(shape):layout==='uniform'?'随机抽五注互不重复的号码。':'按上一期奖池和福运奖状态切换原单期规则。')
  drawCurve()
}
function drawCurve(){
  if(!replay||$('path').hidden)return
  const canvas=$('curve'),ctx=canvas.getContext('2d')
  const w=canvas.clientWidth,h=canvas.clientHeight,scale=Math.min(window.devicePixelRatio||1,3)
  if(!w||!h)return
  canvas.width=Math.round(w*scale); canvas.height=Math.round(h*scale);ctx.scale(scale,scale)
  const values=replay.rows.map(row=>row.net),known=values.filter(Number.isFinite)
  const hi=Math.max(0,...known),lo=Math.min(0,...known)
  const step=Math.max(1,Math.ceil((hi-lo)/4))
  const x=i=>65+(w-75)*i/(values.length-1),y=v=>12+(h-24)*(hi-v)/(4*step)
  ctx.font='12px Arial';ctx.textAlign='right';ctx.textBaseline='middle'
  for(let i=0;i<=4;i++){
    const level=hi-step*i,py=y(level)
    ctx.strokeStyle='#e1e9f5';ctx.lineWidth=1
    ctx.beginPath();ctx.moveTo(65,py);ctx.lineTo(w-10,py);ctx.stroke()
    ctx.fillStyle='#607697';ctx.fillText(int(level),56,py,54)
  }
  if(hi>0&&lo<0){
    ctx.setLineDash([4,4]);ctx.strokeStyle='#92a4c5'
    ctx.beginPath();ctx.moveTo(65,y(0));ctx.lineTo(w-10,y(0));ctx.stroke();ctx.setLineDash([])
  }
  if(!known.length)return
  ctx.beginPath()
  known.forEach((v,i)=>i?ctx.lineTo(x(i),y(v)):ctx.moveTo(x(i),y(v)))
  ctx.strokeStyle='#315fee';ctx.lineWidth=1.9;ctx.lineJoin='round';ctx.stroke()
  ctx.lineTo(x(known.length-1),h-12);ctx.lineTo(x(0),h-12);ctx.closePath()
  const fill=ctx.createLinearGradient(0,0,0,h);fill.addColorStop(0,'#315fee22');fill.addColorStop(1,'#315fee03')
  ctx.fillStyle=fill;ctx.fill()
  ctx.beginPath();ctx.moveTo(x(cursor),8);ctx.lineTo(x(cursor),h-8)
  ctx.strokeStyle='#91a9dd';ctx.lineWidth=1;ctx.stroke()
  if(values[cursor]!=null){
    ctx.beginPath();ctx.arc(x(cursor),y(values[cursor]),4,0,Math.PI*2)
    ctx.fillStyle='#285be4';ctx.fill()
  }
}
function downloadPath(){
  const output=[['期次','日期','开奖号码','方案','序号','模拟号码','红球命中','蓝球命中','奖级','单注奖金','本期五注奖金','截至本期总净额']]
  for(const {d,layout,group,net} of replay.rows)group.tickets.forEach((ticket,i)=>{
    const r=group.results[i]
    output.push([d.issue,d.date,format(d),label(layout),i+1,format(ticket),r.redHits,Number(r.blueHit),r.label,r.amount,i===4?group.amount:'',i===4?net:''])
  })
  csv('双色球-'+n+'期-模拟第'+(sample+1)+'组',output)
}
function bind(){
  $('choices').innerHTML=Object.keys(study.terms).map(k=>'<button data-n="'+k+'">'+int(k)+' 期</button>').join('')
  $('modes').onclick=$('choices').onclick=$('lengths').onclick=choose
  $('filterRule').oninput=showRank
  $('export').onclick=saveResults
  $('downloadRules').onclick=saveRank
  $('exportPath').onclick=downloadPath
  $('reloadSample').onclick=()=>run(true)
  $('method').onchange=()=>run()
  $('end').onchange=()=>run($('end').value==='latest')
  $('newSample').onclick=()=>{sample++;run()}
  $('restore').onclick=()=>{sample=0;run()}
  $('before').onclick=()=>inspect(cursor-1)
  $('after').onclick=()=>inspect(cursor+1)
  $('step').oninput=()=>inspect(+$('step').value-1)
  $('curve').onpointermove=$('curve').onpointerdown=e=>{
    if(!replay)return
    const rect=e.currentTarget.getBoundingClientRect()
    const i=Math.round((e.clientX-rect.left-65)/(rect.width-75)*(replay.rows.length-1))
    if(i!==cursor)inspect(i)
  }
  window.addEventListener('resize',drawCurve)
  const update=()=>{if(!document.hidden&&$('end').value==='latest')run(true)}
  setInterval(update,pollInterval)
  document.addEventListener('visibilitychange',update)
}
try{
  study=await getStudy()
  n=study.max
  bind()
  $('loadState').hidden=true;$('report').hidden=false
  render()
  if(['#lab','#compare','#methods'].includes(location.hash))$(location.hash.slice(1)).scrollIntoView()
}catch{
  $('loadState').hidden=false;$('loadState').textContent='回测数据读取失败，请刷新页面重试。'
}
