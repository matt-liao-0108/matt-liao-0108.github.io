import {pollInterval,readArchive,checkSources,localStamp,sourceURL} from './lib/live.mjs'
import {plannedFive,variants,specialFor,issueRandom} from './lib/profit.mjs'
import {initReplay} from './lib/replay.mjs?v=5'
import {initHistory,nextIssue} from './lib/history.mjs?v=5'
let ledger,updateReplay
import {checkPrize} from './lib/prize.mjs?v=5'
import {pad,format,parseTickets,sequence,stats,generate,referencePick,spreadFive} from './lib/picks.mjs?v=3'

const $=id=>document.getElementById(id)
const shapes={
  ledger:'M5 3h14q1 0 1 1v16q0 1-1 1H5q-1 0-1-1V4q0-1 1-1ZM8 8h8M8 12h8M8 16h4',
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
  if (!['#generate','#history'].includes(location.hash)) checkDraw=d
  $('issue').innerHTML='第 '+d.issue+' 期 '+icon('down',15)
  $('issue').setAttribute('aria-label','切换期号，当前为第 '+d.issue+' 期')
  $('which').textContent=d===data[0]?'最新开奖':'历史开奖'
  $('date').textContent=d.date+'　周'+'日一二三四五六'[new Date(d.date+'T12:00:00').getDay()]
  $('winning').innerHTML=balls(d,'big')
  $('pool').innerHTML=d.provisional?'待公告':'<b>'+(d.pool/1e8).toFixed(2)+'</b>亿元'
  $('detail').href=d.link
  $('detail').textContent=d.provisional?'上海福彩号码':'本期开奖公告'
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
 if($('check').hidden)location.hash='check'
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
   openDialog('第 '+draw.issue+' 期兑奖结果',`<div class="summary">${draw.provisional?'号码已公布，奖金待确认':list.length===1?results[0].label:'共 '+list.length+' 注，已确认中奖 '+wins+' 注'}
      <strong>${pending?'暂不计算合计金额':'税前基本奖金 '+money(total)}</strong></div>
      <p>${draw.date} · 开奖号码　${format(draw)}</p>`+
     results.map((r,i)=>`<div class="ticket"><div><b>${list.length>1?'第 '+(i+1)+' 注 · ':''}${r.label}</b> ${r.amount===null?'待核实':money(r.amount)}</div>
     <div class="balls">${balls(list[i],'',draw)}</div>
     <small>命中 ${r.redHits} 个红球 · ${r.blueHit?'命中蓝球':'未中蓝球'} ${r.note}</small></div>`).join('')+
     (draw.promotionsPending?'<p>本期额外派奖信息待核实，请查看官方公告。</p>':'')+
     (bonus.length?'<p>本期另有'+bonus.map(l=>(l===6?'六等奖翻番奖':'二等奖特别奖')+'（每注 '+money(draw['bonus'+l])+'）').join('、')+'。是否符合整票派奖条件，请核对本期公告。</p>':'')+
     '<p>仅核对单式基本奖与适用期的福运奖，未计倍数和额外派奖。请以 <a target="_blank" rel="noopener" href="'+draw.link+'">官方开奖公告 ↗</a> 为准。</p><button class="primary" id="remember">补记已买号码</button>')
   const issue=draw.issue
   $('remember').onclick=()=>{ $('modal').close();ledger.save(list,'兑奖补录',issue) }
 }catch(err){$('error').textContent=err.message}
}
$('rules').onclick=()=>openDialog('玩法说明',`<h3>双色球 · 单式兑奖</h3><p>选择票面期号，再从 01–33 选 6 个不同红球，从 01–16 选 1 个蓝球。红球不分顺序，每注只计最高奖。多注可一行一注粘贴，号码仅在本机核对。</p>
<table><thead><tr><th>奖级</th><th>命中红球 + 蓝球</th><th>单注基本奖金</th></tr></thead><tbody>
${[['一等奖','6 + 1','按当期公告'],['二等奖','6 + 0','按当期公告'],['三等奖','5 + 1','3,000 元'],['四等奖','5 + 0 或 4 + 1','200 元'],['五等奖','4 + 0 或 3 + 1','10 元'],['六等奖','0–2 + 1','5 元'],['福运奖','3 + 0（特别规定期）','5 元']].map(row=>'<tr>'+row.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')}</tbody></table>
<p>浮动奖金、特别规定和限额赔付以当期公告为准。兑奖页按单倍单式计算，不包含整票派奖。本站不提供购票或奖金领取服务。</p>
<h3>我的记录</h3><p>在组合页勾选实际购买的号码，或进入我的记录手动补录，核对期号和倍数后保存。开奖数据更新后会自动核奖。记录仅在本浏览器保存，请定期导出备份。</p><h3>五注盈亏组合</h3><p>每期用上期奖池余额和福运奖状态判断是否切换方案。五注共 10 元，合计得 10 元回本，超过才算盈利。少选几注、额外购入或改变倍数后，页面给出的组合概率不再适用。<a href="./profit.html">查看单期规则 ↗</a></p><h3>长期累计五注</h3><p>以选定期限的全部票款为成本，按剩余期数、已获奖金和本期奖制调整五注之间的重复程度。每期仍花 10 元，单注中奖概率不变。<a href="./long.html">查看长期模拟 ↗</a></p><h3>组合生成</h3><p>按最新收录的开奖期向前统计，与兑奖所选期号无关。每注一等奖概率均为 1 / 17,721,088。历史冷热和遗漏无法预测未来开奖。</p><a href="https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/" target="_blank" rel="noopener">查看中国福彩网 ↗</a>`)

const methods={
 decay:'统计最近 200 期，起始权重为 1，最近一期出现加 1，每往前 5 期，增加的权重减半。历史回测略高于随机，尚不能证明有预测优势。',
 lucky:'仅供娱乐。尾数为 6 或 8 的号码，生成权重设为其他号码的 3 倍。最近 400 期回测落后于均匀随机。',
 spread:'5 注覆盖 30 个不同红球和 5 个不同蓝球。常规期至少中一注的理论概率约 32.93%，普通随机五注约 29.34%。但中一次 5 元仍亏 5 元，回测中奖金超过 10 元的比例反而更低。',
 mix:'红球按出现次数分成高、中、低三组，每组随机选 2 个，同次数随机排序。蓝球均匀随机。',
 freq:'红蓝球分别按「出现次数 + 1」加权抽取。在选定范围内出现越多，生成时被选中的机会越大。',
 gap:'红蓝球分别按「连续遗漏期数 + 1」加权抽取。范围内未出现的号码按整个统计期数计算。',
 random:'红球不重复随机选 6 个，蓝球随机选 1 个。此模式不使用历史数据，统计范围仅影响号码统计。'
}
$('variant').innerHTML=Object.entries(variants).map(([v,label])=>'<option value="'+v+'">'+label+'</option>').join('')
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
let generatedIssue,generatedSource,refreshSerial=0
if(new URLSearchParams(location.search).get('plan')==='long'){
 $('strategy').value='term'
 const count=new URLSearchParams(location.search).get('n')
 if([...$('termCount').options].some(o=>o.value===count))$('termCount').value=count
}
function planInfo(special){
 if(special===null)return {
   name:'下期奖制待核实',info:'上一期的奖池或福运奖信息不完整，已暂停生成这组参考号。',risk:'',odds:''
 }
 const name=special?'福运奖期 · 七红轮换，蓝球 3 + 1 + 1':'常规期 · 三组红球，蓝球 3 + 2'
 const info=special?'从 7 个红球里，每注去掉不同的 1 个。前三注共用一个蓝球，后两注各配一个不同蓝球。命中 3 红且未中蓝也有 5 元。':
 'A、B、C 各有 6 个红球，三组互不重叠。前三注共用一个蓝球，后两注沿用 A、B，配另一个蓝球。若开出前三注的蓝球，合计至少得 15 元。'
 const risk='整组 5 注共 10 元，税前基本奖金超过 10 元才算盈利。'+(special?'仅在福运奖生效时适用。':'盈利时约 74% 的情况只赚 5 元。')
 const values=special?['13.055%','1.907%','85.038%']:['7.87%','5.92%','86.21%']
 const odds=['理论盈利概率','回本概率','亏损概率'].map((label,i)=>'<span>'+label+'<b>'+values[i]+'</b></span>').join('')
 return {name,info,risk,odds}
}
async function refresh(fixed=false){
 const serial=++refreshSerial

 const mode=$('strategy').value
 const profit=mode==='profit',term=mode==='term',variant=$('variant').value
 const period=mode==='decay'||(profit&&variant==='adaptiveDecay')?200:
   profit&&['adaptiveFreq','adaptiveGap'].includes(variant)?50:0
 if(period&&!$('period').disabled)$('period').dataset.previous=$('period').value
 if(period)$('period').value=String(period)
 else if($('period').disabled)$('period').value=$('period').dataset.previous
 $('period').disabled=!!period
 $('weightRow').hidden=!profit
 $('termPlan').hidden=!term
 $('restoreGroup').hidden=!profit||fixed
 const spread=mode==='spread'||profit||term
 if(spread&&!$('size').disabled){$('size').dataset.previous=$('size').value;$('size').value='5'}
 if(!spread&&$('size').disabled)$('size').value=$('size').dataset.previous
 $('size').disabled=spread
 generatedIssue=nextIssue(data[0])
 $('through').textContent='参考第 '+generatedIssue+' 期'
 $('modeOdds').hidden=!profit
 $('reportLink').href=term?'./long.html':profit?'./profit.html':'./backtest.html'
 $('groupTitle').textContent=profit?(fixed?'本期固定五注':'本期另抽五注'):'参考组合'
 $('run').disabled=false
 if(term){
   const n=Number($('termCount').value),done=$('termDone').valueAsNumber,cash=$('termCash').valueAsNumber
   const special=specialFor(generatedIssue,data[0])
   $('termDone').max=n-1
   $('groupTitle').textContent='长期模拟 · 五注互异'
   generated=[]
   $('picks').replaceChildren()
   $('all').disabled=$('copyall').disabled=$('savePicks').disabled=$('run').disabled=true
   $('explain').textContent='正在读取五注规则…'
   try{
     const {getPolicy,decide,makeTickets,describe}=await import('./lib/term.mjs')
     const env=await getPolicy()
     if(serial!==refreshSerial)return
     const layout=decide(env,n,done,cash,special)
     if(layout){
       const name=env.study.names[layout.id]
       generated=makeTickets(layout,fixed?issueRandom(generatedIssue):Math.random)
       generatedSource='长期模拟 · '+n+'期 · '+name
       $('explain').textContent='第 '+(done+1)+' / '+n+' 期 · '+name+'。'+describe(layout)+'整段总票款 '+money(n*10)+'，累计奖金超过总票款才算盈利。历史样本中从零开始的盈利概率约 '+(100*env.study.terms[n].unique.p).toFixed(3)+'%，仍很可能亏损。'
       $('run').disabled=false
     }else{
       $('explain').textContent='累计奖金已超过整个模拟期的票款。目标已达成，未生成新组合。'
     }
   }catch(e){
     if(serial!==refreshSerial)return
     $('explain').textContent=e.message||'读取失败，请稍后重试'
   }
 }else if(profit){
   const special=specialFor(generatedIssue,data[0])
   const plan=planInfo(special)
   generatedSource='五注组合 · '+(special?'福运奖':'常规')+' · '+variants[variant]+(fixed?' · 固定':' · 另抽')
   generated=special===null?[]:plannedFive(generatedIssue,data,variant,fixed?undefined:Math.random)
   const heading=document.createElement('strong')
   heading.textContent=plan.name
   $('explain').replaceChildren(heading,plan.info)
   if(plan.risk)$('explain').append(document.createElement('br'),plan.risk)
   const note={
     adaptive:'均匀取号，统计范围只影响号码统计。',
     adaptiveFreq:'按前 50 期出现次数加 1 取号。共同样本 1,908 期中，模拟盈利期占比为 8.13%。',
     adaptiveDecay:'取前 200 期，近期开奖权重更高，每隔 5 期减半，基础权重为 1。',
     adaptiveGap:'按前 50 期内连续遗漏的期数加 1 取号。',
     adaptiveLucky:'尾数 6 或 8 的号码赋予三倍抽中权重，仅供娱乐。'
   }[variant]
   $('modeOdds').innerHTML=plan.odds?'<div class="odds">'+plan.odds+'</div><small>'+note+' 换号码或调整取号权重不改变同一结构的理论概率。</small>':''
   $('run').disabled=special===null
 }else{
   generated=spread?spreadFive():generate(sample(),mode,+$('size').value)
   generatedSource=$('strategy').selectedOptions[0].textContent+(['random','spread','lucky'].includes(mode)?'':' · '+$('period').selectedOptions[0].textContent)
   $('explain').textContent=methods[mode]+(mode==='freq'&&$('period').value==='50'?' 下方为另行抽取的组合，首页单注参考号保持不变。':'')
 }
 $('all').disabled=$('copyall').disabled=!generated.length
 $('picks').innerHTML=generated.map((t,i)=>`<div class="resultrow"><label class="picklabel"><input type="checkbox" aria-label="选择第 ${i+1} 注" value="${i}"><span class="balls">${balls(t)}</span></label><button class="muted" data-copy="${i}" aria-label="复制第 ${i+1} 注">${icon('copy',16)}<span>复制</span></button></div>`).join('')
 syncPicked()
 showStats()
}
const picked=()=>Array.from($('picks').querySelectorAll('input:checked'),el=>generated[+el.value])
function syncPicked(){
 const count=picked().length
 $('all').checked=!!count&&count===generated.length
 $('all').indeterminate=count>0&&count<generated.length
 $('savePicks').disabled=!count
 $('savePicks').textContent=count?'记录已买（'+count+' 注）':'记录所选'
}
$('all').onchange=()=>{
 $('picks').querySelectorAll('input').forEach(el=>el.checked=$('all').checked)
 syncPicked()
}
$('picks').onchange=syncPicked
$('savePicks').onclick=()=>{
 const list=picked()
 if(!list.length)return
 ledger.save(list,generatedSource,generatedIssue)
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
$('run').onclick=()=>refresh(false)
for(const id of ['termDone','termCash','termCount','termReset']){
 const event=id==='termReset'?'click':id==='termCount'?'change':'input'
 $(id).addEventListener(event,()=>refresh(true))
}
$('strategy').onchange=$('variant').onchange=$('restoreGroup').onclick=()=>refresh(true)
$('size').onchange=()=>refresh()
$('period').onchange=()=>['profit','term'].includes($('strategy').value)?showStats():refresh()
function switchPlan(single){
 toggle('planSwitch',single)
 $('onePanel').hidden=!single
 $('fivePanel').hidden=single
 if(!single){
   $('replay').open=false
   if(location.hash==='#replay')history.replaceState(null,'','#check')
 }
}
$('planSwitch').onclick=e=>{
 if(e.target.tagName==='BUTTON')switchPlan(e.target===$('planSwitch').lastElementChild)
}
function showReference(){
 const issue=nextIssue(data[0]),recent=data.slice(0,50)
 const special=specialFor(issue,data[0])
 const plan=planInfo(special)
 const five=special===null?[]:plannedFive(issue,data)
 $('planName').textContent=plan.name
 $('planInfo').textContent=plan.info
 $('fiveRisk').textContent=plan.risk
 $('fiveOdds').className='odds'
 $('fiveOdds').innerHTML=plan.odds
 $('fiveRows').innerHTML=five.map((t,i)=>'<div class="balls"><b>'+(special?String(i+1):'ABCAB'[i])+'</b>'+balls(t)+'</div>').join('')
 $('copyFive').disabled=$('saveFive').disabled=!five.length
 $('copyFive').onclick=()=>copy(five)
 $('saveFive').onclick=()=>ledger.save(five,'五注组合 · '+(special?'福运奖':'常规')+' · 固定',issue)
 const ref=referencePick(recent,issue)
 $('future').textContent='第 '+issue+' 期'
 $('reference').innerHTML=balls(ref)
 $('referenceRange').textContent='统计第 '+recent.at(-1).issue+' 至 '+recent[0].issue+' 期。下方为各号码的历史出现次数。'
 const reds=stats(recent),blues=stats(recent,true)
 $('refWeights').innerHTML=[...ref.reds.map(n=>reds[n-1]),blues[ref.blue-1]].map((x,i)=>'<div>'+ball(x.n,i===6?'blue':'')+'<small>'+x.count+' 次</small></div>').join('')
 $('copyRef').onclick=()=>copy([ref])
 $('saveRef').onclick=()=>ledger.save([ref],'首页参考 · 近 50 期频次加权',issue)
}
function route(){
 const key=['#history','#generate'].includes(location.hash)?location.hash:'#check'
 for(const a of document.querySelectorAll('nav a')){
   const active=a.hash===key
   $(a.hash.slice(1)).hidden=!active
   if(active)a.setAttribute('aria-current','page')
   else a.removeAttribute('aria-current')
 }
 $('toast').hidden=true
 $('suggestion').hidden=key!=='#check'
 if(key==='#history'){showDraw(data[0]);ledger.render()}
 else if(key==='#generate'){showDraw(data[0]);if(!generated.length)refresh(true)}
 else showDraw(checkDraw||data[0])
 if(location.hash!=='#replay')$('replay').open=false
 if(location.hash==='#replay'){
   switchPlan(true)
   $('replay').open=true
   $('suggestion').scrollIntoView({block:'start'})
 }else window.scrollTo(0,0)
}
let updating=false,lastPoll=0
$('sourceInfo').onclick=()=>openDialog('开奖数据从哪里来？',`
<h3>开奖号码</h3><p>打开网页时、页面回到前台时和前台每隔 5 分钟，向 <a target="_blank" rel="noopener" href="${sourceURL}">上海福彩 ↗</a> 查询最近 50 期并与本站核对。点击「检查更新」可立即重查。时间按北京时间显示，表示这台设备的查询时间。</p>
<h3>奖金和奖池</h3><p>GitHub Actions 每周二、四、日 21:37、21:57、22:27、23:17 和次日 08:17 计划拉取 <a target="_blank" rel="noopener" href="https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/">中国福利彩票发行管理中心公告 ↗</a>。主接口不可用时，通过 <a target="_blank" rel="noopener" href="https://www.sxfc.gov.cn/cz/ssq/">陕西福彩 ↗</a> 核对基本奖。发现新一期并校验通过后更新本站。官方发布时间、任务排队和网站部署都可能带来延迟。</p>
<p>如果号码先到，先显示命中球数，待完整公告同步后再核算奖金。手动检查会重读上海福彩和本站公告，不能催促官方开奖或触发后台发布。你的购票记录只保留在当前浏览器。</p>
<a target="_blank" rel="noopener" href="https://github.com/matt-liao-0108/matt-liao-0108.github.io/actions/workflows/ssq.yml">查看后台运行记录 ↗</a>`)
let deferredCheck=false
$('modal').addEventListener('close',()=>{if(deferredCheck){deferredCheck=false;pollDraws(true)}})
$('checkLive').onclick=()=>pollDraws(true)
async function pollDraws(force=false,initial=false){
 if(updating||document.hidden||!force&&Date.now()-lastPoll<60000)return
 if($('modal').open){deferredCheck=true;return}
 updating=true
 lastPoll=Date.now()
 $('checkLive').disabled=true
 $('checkLive').textContent='正在核对…'
 try{
   const result=await checkSources(data,initial)
   if($('modal').open){deferredCheck=true;return}
   $('liveinfo').classList.toggle('warn',result.warning)
   $('liveMessage').textContent=result.summary
   $('liveTime').textContent='本次检查 '+localStamp(result.at)+' 北京时间'
   const next=result.rows
   const previous=data[0]
   const changed=previous.issue!==next[0].issue||next.some((d,i)=>!!d.provisional!==!!data[i]?.provisional||d.source!==data[i]?.source||
     d.link!==data[i]?.link||d.promotionsPending!==data[i]?.promotionsPending)
   if(!changed)return
   const keep=checkDraw?.issue
   const followLatest=(!keep||keep===previous.issue)&&!ticket.reds.length&&!ticket.blue&&!$('text').value.trim()
   data.splice(0,data.length,...next)
   checkDraw=followLatest?data[0]:data.find(d=>d.issue===keep)||data[0]
   showReference();updateReplay()
   showDraw($('check').hidden?data[0]:checkDraw)
   if(!$('history').hidden)ledger.render()
   // Never silently change selected numbers or associate them with a different issue.
   if((generated.length&&!picked().length&&['profit','term'].includes($('strategy').value))||(!generated.length&&!$('generate').hidden))refresh(true)
   else if(generated.length){
     showStats()
     if(generatedIssue!==nextIssue(data[0]))$('through').textContent='仍为第 '+generatedIssue+' 期，重新生成可更新'
   }
   notice('第 '+next[0].issue+' 期'+(next[0].provisional?'号码已公布，奖金待确认':'开奖公告已更新'))
 }catch{
   $('liveinfo').classList.add('warn')
   $('liveMessage').textContent='暂时无法核对，保留已收录的第 '+data[0].issue+' 期'
   $('liveTime').textContent='本次检查 '+localStamp(Date.now())+' 北京时间'
 }finally{
   updating=false
   $('checkLive').disabled=false
   $('checkLive').textContent='检查更新'
 }
}
async function load(){
 try{
   data=await readArchive()
   $('period').innerHTML=[30,50,100,200,500].map(n=>`<option value="${n}" ${n===50?'selected':''}>近 ${n} 期</option>`).join('')
   ledger=initHistory({root:$('history'),draws:data,openDialog,notice,icon})
   setInterval(()=>pollDraws(),pollInterval)
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollDraws(true)})
   window.addEventListener('online',()=>pollDraws(true))
   window.addEventListener('storage',()=>{if(!$('history').hidden)ledger.render()})
   updateReplay=initReplay($('replay'),data)
   showReference();showDraw(data[0]);displayTicket()
   $('loading').hidden=true;$('site').hidden=false
   window.addEventListener('hashchange',route);route()
   pollDraws(true,true)
 }catch{
   $('loading').hidden=false;$('site').hidden=true
   $('loading').innerHTML='开奖数据读取失败，请检查网络后重试。 <button class="secondary" id="retry">重新加载</button>'
   $('retry').onclick=load
 }
}
load()
