import {checkPrize} from './lib/prize.mjs'
import {pad,format,parseTickets,sequence,stats,generate} from './lib/picks.mjs'

const $=id=>document.getElementById(id)
const shapes={
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  ticket:'M4 4h16q2 0 2 2v4a2 2 0 0 0 0 4v4q0 2-2 2H4q-2 0-2-2v-4a2 2 0 0 0 0-4V6q0-2 2-2ZM8 8v1m0 3v1m0 3v.2M12 12l2 2 4-4',
  shuffle:'M3 6h3c6 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14m-9 4v7m4-7v7',
  dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 7h.6m9 0h.6M12 12h.5M7 17h.6m9 0h.6',
  scan:'M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4M3 15v4q0 2 2 2h4m6 0h4q2 0 2-2v-4M8 12l3 3 5-6',
  down:'M6 9l6 6 6-6',right:'m9 6 6 6-6 6',out:'M6 18 18 6M7 6h11v11',
  x:'M6 6l12 12M18 6 6 18',copy:'M10 9h9q2 0 2 2v8q0 2-2 2h-9q-2 0-2-2v-8q0-2 2-2ZM15 5V4q0-2-2-2H5Q3 2 3 4v9q0 2 2 2'
}
const icon=(n,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[n]}"/></svg>`
document.querySelectorAll('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i,i.dataset.i==='out'?13:18))
let data=[],draw,checkDraw, ticket={reds:[],blue:null},batch=false,generated=[],blueStats=false,sort='count',timer
const ball=(n,color='',extra='')=>`<span class="ball ${color} ${extra}">${n?pad(n):'–'}</span>`
const balls=(t,kind='',compare=null)=> {
  const cls=hit=>kind+(compare&&!hit?' miss':'')
  return t.reds.map(n=>ball(n,'',cls(compare?.reds.includes(n)))).join('')+
    '<span class="sep">+</span>'+ball(t.blue,'blue',cls(t.blue===compare?.blue))
}
const money=n=>n.toLocaleString('zh-CN')+' 元'
const notice=str=>{
  clearTimeout(timer);$('toast').textContent=str;$('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,2200)
}
function openDialog(title,html) {
  $('title').textContent=title
  $('body').innerHTML=html
  $('modal').showModal()
  $('modal').scrollTop=0
}
$('close').onclick=()=>$('modal').close()
$('modal').onclick=e=>{if(e.target===$('modal')){
 const b=e.target.getBoundingClientRect()
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()
}}
function record(d) {
  return `<button class="rec" data-issue="${d.issue}" aria-pressed="${draw===d}"><span><strong>第 ${d.issue} 期</strong><small>${d.date}</small></span><span class="balls">${balls(d)}</span></button>`
}
function showDraw(d) {
  draw=d
  if (location.hash!=='#generate') checkDraw=d
  $('issue').innerHTML='第 '+d.issue+' 期 '+icon('down',15)
  $('issue').setAttribute('aria-label','切换期号，当前为第 '+d.issue+' 期')
  $('which').textContent=d===data[0]?'最新开奖':'历史开奖'
  $('date').textContent=d.date+'　周'+'日一二三四五六'[new Date(d.date+'T12:00:00').getDay()]
  $('winning').innerHTML=balls(d,'big')
  $('pool').innerHTML='<b>'+(d.pool/1e8).toFixed(2)+'</b>亿元'
  $('detail').href=d.link
  $('recent').innerHTML=data.slice(0,8).filter(x=>x!==d).slice(0,7).map(record).join('')
  $('error').textContent=''
}
function archive(){
 openDialog('选择开奖期号','<input type="search" id="search" placeholder="输入期号或开奖日期" aria-label="按期号或日期查询"><p id="matches"></p><div id="list"></div>')
 const filter=()=>{
   const key=$('search').value.replace(/[-.\s/]/g,'')
   const arr=data.filter(d=>d.issue.includes(key)||d.date.replaceAll('-','').includes(key))
   $('matches').textContent=arr.length?'共 '+arr.length+' 期 · 点击选择':'未找到该期，请检查期号或等待数据更新'
   $('list').innerHTML=arr.map(record).join('')
   $('list').scrollTop=0
 }
 $('search').oninput=filter
 filter()
 $('search').focus()
}
$('issue').onclick=$('archive').onclick=archive
function choose(e){
 const rec=e.target.closest('[data-issue]')
 if(!rec)return
 checkDraw=data.find(d=>d.issue===rec.dataset.issue)
 showDraw(checkDraw)
 if($('modal').open)$('modal').close()
 if(!$('generate').hidden)location.hash='check'
 $('which').scrollIntoView({block:'nearest'})
 notice('已切换到第 '+draw.issue+' 期')
}
$('recent').onclick=choose
$('body').onclick=choose
function toggle(id,on){
 Array.from($(id).children).forEach((el,i)=>el.setAttribute('aria-pressed',String(!!i===on)))
}
function displayTicket(){
 $('error').textContent=''
 document.querySelectorAll('.num').forEach(el=>{
   const n=Number(el.dataset.n)
   el.setAttribute('aria-pressed',el.parentElement.id==='reds'?ticket.reds.includes(n):ticket.blue===n)
 })
 $('redCount').textContent=ticket.reds.length+' / 6'
 $('blueCount').textContent=(ticket.blue?1:0)+' / 1'
 $('selected').innerHTML=sequence(6).map(i=>ball(ticket.reds[i-1],'','slot'+(ticket.reds[i-1]?' full':''))).join('')+
 '<span class="sep">+</span>'+ball(ticket.blue,'blue','slot'+(ticket.blue?' full':''))
}
for(const isBlue of [false,true]){
 const root=$(isBlue?'blues':'reds')
 root.innerHTML=sequence(isBlue?16:33).map(n=>`<button class="num" data-n="${n}" aria-label="${isBlue?'蓝球':'红球'}${pad(n)}">${pad(n)}</button>`).join('')
 root.onclick=e=>{
   if(!e.target.dataset.n)return
   const n=+e.target.dataset.n
   if(isBlue) ticket.blue=ticket.blue===n?null:n
   else if(ticket.reds.includes(n))ticket.reds=ticket.reds.filter(x=>x!==n)
   else if(ticket.reds.length===6){$('error').textContent='已选满 6 个红球，请先点选已选号码取消。';return}
   else ticket.reds.push(n)
   ticket.reds.sort((a,b)=>a-b)
   displayTicket()
 }
}
$('entry').onclick=e=>{
 if(e.target.tagName!=='BUTTON')return
 batch=e.target===$('entry').lastElementChild
 toggle('entry',batch)
 $('manual').hidden=batch;$('paste').hidden=!batch;$('error').textContent=''
}
document.querySelectorAll('[data-clear]').forEach(b=>b.onclick=()=>{
 if(batch)$('text').value=''
 else ticket={reds:[],blue:null}
 displayTicket()
})
$('text').oninput=()=>$('error').textContent=''
$('random').onclick=()=>{ticket=generate([],'random',1)[0];displayTicket()}
$('verify').onclick=()=>{
 try{
   if(!batch && (ticket.reds.length!==6||!ticket.blue))throw Error('请先选齐 6 个红球和 1 个蓝球')
   const list=batch?parseTickets($('text').value):[ticket]
   const results=list.map(t=>checkPrize(t,draw))
   const total=results.reduce((a,r)=>a+(r.amount||0),0)
   const pending=results.some(r=>r.amount===null)
   const wins=results.filter(r=>r.level).length
   const bonus=[2,6].filter(l=>draw['bonus'+l]&&results.some(r=>r.level===l))
   $('error').textContent=''
   openDialog('第 '+draw.issue+' 期兑奖结果',`<div class="summary">${list.length===1?results[0].label:'共 '+list.length+' 注，已确认中奖 '+wins+' 注'}
      <strong>${pending?'部分金额待核实':'税前基本奖金 '+money(total)}</strong></div>
      <p>${draw.date} · 开奖号码　${format(draw)}</p>`+
     results.map((r,i)=>`<div class="ticket"><div><b>${list.length>1?'第 '+(i+1)+' 注 · ':''}${r.label}</b> ${r.amount===null?'待核实':money(r.amount)}</div>
     <div class="balls">${balls(list[i],'',draw)}</div>
     <small>命中 ${r.redHits} 个红球 · ${r.blueHit?'命中蓝球':'未中蓝球'} ${r.note}</small></div>`).join('')+
     (bonus.length?'<p>本期另有'+bonus.map(l=>(l===6?'六等奖翻番奖':'二等奖特别奖')+'（每注 '+money(draw['bonus'+l])+'）').join('、')+'。是否符合整票派奖条件，请核对本期公告。</p>':'')+
     '<p>仅核对单式基本奖与适用期的福运奖，未计倍数和额外派奖。请以 <a target="_blank" rel="noopener" href="'+draw.link+'">官方开奖公告 ↗</a> 为准。</p>')
 }catch(err){$('error').textContent=err.message}
}
$('rules').onclick=()=>openDialog('玩法说明',`<h3>双色球 · 单式兑奖</h3><p>选择票面期号，再从 01–33 选 6 个不同红球，从 01–16 选 1 个蓝球。红球不分顺序，每注只计最高奖。多注可一行一注粘贴，号码仅在本机核对。</p>
<table><thead><tr><th>奖级</th><th>命中红球 + 蓝球</th><th>单注基本奖金</th></tr></thead><tbody>
${[['一等奖','6 + 1','按当期公告'],['二等奖','6 + 0','按当期公告'],['三等奖','5 + 1','3,000 元'],['四等奖','5 + 0 或 4 + 1','200 元'],['五等奖','4 + 0 或 3 + 1','10 元'],['六等奖','0–2 + 1','5 元'],['福运奖','3 + 0（特别规定期）','5 元']].map(row=>'<tr>'+row.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')}</tbody></table>
<p>浮动奖金、特别规定和限额赔付以当期公告为准。本站不处理复式、胆拖和倍数，不包含整票派奖，不提供购票或奖金领取服务。</p>
<h3>组合生成</h3><p>按最新收录的开奖期向前统计，与兑奖所选期号无关。每注一等奖概率均为 1 / 17,721,088。历史冷热和遗漏无法预测未来开奖。</p><a href="https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/" target="_blank" rel="noopener">查看中国福彩网 ↗</a>`)

const methods={
 mix:'红球按出现次数分成高、中、低三组，每组随机选 2 个，同次数随机排序。蓝球均匀随机。',
 freq:'红蓝球分别按「出现次数 + 1」加权抽取。在选定范围内出现越多，生成时被选中的机会越大。',
 gap:'红蓝球分别按「连续遗漏期数 + 1」加权抽取。范围内未出现的号码按整个统计期数计算。',
 random:'红球不重复随机选 6 个，蓝球随机选 1 个。此模式不使用历史数据，统计范围仅影响号码统计。'
}
const sample=()=>data.slice(0,+$('period').value)
function showStats(){
 const arr=sample(),list=stats(arr,blueStats).sort((a,b)=>b[sort]-a[sort]||a.n-b.n)
 const max=Math.max(1,...list.map(x=>x[sort]))
 $('window').textContent=arr.at(-1).date+' 至 '+arr[0].date+' · '+arr.length+' 期'
 $('freq').textContent='出现次数'+(sort==='count'?' ↓':'')
 $('gap').textContent='遗漏期数'+(sort==='gap'?' ↓':'')
 $('distribution').innerHTML=list.map(x=>`<div class="stat">${ball(x.n,blueStats?'blue':'')}<i><span style="width:${x[sort]*100/max}%"></span></i><span>${x.count}</span><span>${x.gap}</span></div>`).join('')
 $('distribution').scrollTop=0
}
function refresh(){
 const mode=$('strategy').value
 generated=generate(sample(),mode,+$('size').value)
 $('through').textContent='截至第 '+data[0].issue+' 期'
 $('explain').textContent=methods[mode]
 $('picks').innerHTML=generated.map((t,i)=>`<div class="resultrow"><span class="muted">${pad(i+1)}</span><div class="balls">${balls(t)}</div><button class="muted" data-copy="${i}" aria-label="复制第 ${i+1} 注">${icon('copy',16)}<span>复制</span></button></div>`).join('')
 showStats()
}
async function copy(items){
 const text=items.map(format).join('\n')
 try{await navigator.clipboard.writeText(text);notice('已复制 '+items.length+' 注号码')}
 catch{openDialog('请手动复制号码','<textarea readonly id="fallback"></textarea>');$('fallback').value=text;$('fallback').select()}
}
$('picks').onclick=e=>{
 const b=e.target.closest('[data-copy]')
 if(b)copy([generated[Number(b.dataset.copy)]])
}
$('copyall').onclick=()=>copy(generated)
$('colors').onclick=e=>{
 if(e.target.tagName!=='BUTTON')return
 blueStats=e.target===$('colors').lastElementChild
 toggle('colors',blueStats);showStats()
}
$('freq').onclick=()=>{sort='count';showStats()}
$('gap').onclick=()=>{sort='gap';showStats()}
$('run').onclick=refresh
for(const key of ['period','strategy','size'])$(key).onchange=refresh
function route(){
 const gen=location.hash==='#generate'
 $('check').hidden=gen;$('generate').hidden=!gen
 document.querySelectorAll('nav a').forEach((a,i)=>{
   if(!!i===gen)a.setAttribute('aria-current','page')
   else a.removeAttribute('aria-current')
 })
 $('toast').hidden=true
 if(gen){showDraw(data[0]);if(!generated.length)refresh()}
 else showDraw(checkDraw || data[0])
 window.scrollTo(0,0)
}
async function load(){
 try{
   const res=await fetch('./draws.json',{cache:'no-cache'})
   if(!res.ok)throw Error()
   data=await res.json()
   if(!data.length)throw Error()
   $('period').innerHTML=[30,50,100,200,data.length].map(n=>`<option value="${n}" ${n===100?'selected':''}>近 ${n} 期</option>`).join('')
   showDraw(data[0]);displayTicket()
   $('loading').hidden=true;$('site').hidden=false
   window.addEventListener('hashchange',route);route()
 }catch{
   $('loading').hidden=false;$('site').hidden=true
   $('loading').innerHTML='开奖数据读取失败，请检查网络后重试。 <button class="secondary" id="retry">重新加载</button>'
   $('retry').onclick=load
 }
}
load()
