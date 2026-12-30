import {specialFor,playFive,plannedFive,variants,checkFive} from './lib/profit.mjs'
import {pad,format} from './lib/picks.mjs'

const $=id=>document.getElementById(id)
const number=n=>n.toLocaleString('zh-CN')
const money=n=>n===null?'待核实':(n<0?'−':'')+'¥'+number(Math.abs(n))
function pct(p,digits=3){
  if(p==null)return '—'
  const v=(100*p).toFixed(digits)
  return p>0&&Number(v)===0?'＜'+(10**-digits).toFixed(digits)+'%':v+'%'
}
const outcomeText={profit:'盈利',loss:'亏损',even:'回本',unknown:'待核实'}
const table=(heads,rows)=>'<table><thead><tr>'+heads.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>'
function chartTable(root,heads,rows,compactLabels){
  root.innerHTML=table(heads,rows)
  root.classList.add('stackRows')
  for(const row of root.querySelectorAll('tbody tr')){
    Array.from(row.cells).forEach((cell,i)=>cell.dataset.label=compactLabels?.[i]||heads[i])
  }
}
const tr=(cells,highlight=false)=>'<tr'+(highlight?' class="active"':'')+'>'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
const measure=(p,max,flag=false)=>'<span aria-hidden="true" class="bar'+(flag?' topBar':'')+'"><i style="width:'+(p/max*100)+'%"></i></span><b class="measure">'+pct(p)+'</b>'
function choose(id,index){
  Array.from($(id).children).forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))
}
function bindTabs(id,fn){
  Array.from($(id).children).forEach((button,i)=>button.onclick=()=>{choose(id,i);fn(i)})
}
function exportRows(name,rows){
  const csv=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF',csv,'\r\n'],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download=name+'.csv'
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
async function readJSON(file){
  const res=await fetch('./'+file,{cache:'no-cache'})
  if(!res.ok)throw Error('读取失败 '+file)
  return res.json()
}
let study
function showDesign(which){
  const special=!!which,v=study.exact.adaptive[which],base=study.exact.uniform[which]
  $('topRate').textContent=pct(v.profit,special?3:2)
  $('referenceRate').textContent='同样花 10 元，随机选 5 注的盈利概率为 '+pct(base.profit,2)+'。'
  const vals=[['盈利',v.profit,'#315fee'],['回本',v.ten,'#e4aa45'],['亏损',v.zero+v.five,'#b4c2d8']]
  $('stack').innerHTML=vals.map(([,v,c])=>'<span style="flex:'+v+';--color:'+c+'"></span>').join('')
  $('outcomes').innerHTML=vals.map(([k,v,c])=>'<div><i class="key" style="--color:'+c+'"></i>'+k+'<b>'+pct(v,special?3:2)+'</b></div>').join('')
  $('risk').textContent='有 '+pct(v.zero,2)+' 的概率一分钱也拿不回。盈利时，约 '+pct(v.fifteen/v.profit,1)+' 的情况只赚 5 元。'
  $('design').textContent=special?'7 个红球轮换，蓝球 3 + 1 + 1':'3 组红球交叉搭配，蓝球 3 + 2'
  $('diagram').innerHTML=Array.from({length:5},(_,i)=>{
    const reds=special?Array.from('1234567',(v,j)=>'<i class="'+(i===j?'absent':'')+'">'+v+'</i>').join(''):'红球组 '+('ABCAB'[i])+' · 6 个'
    return '<div><span>0'+(i+1)+'</span><b class="redGroup">'+reds+'</b> + <b class="blueGroup">蓝 '+(special?'XXXYZ':'XXXYY')[i]+'</b></div>'
  }).join('')
  $('mechanism').textContent=special?'数字代表 7 个红球的位置。每注去掉不同的 1 个，分配 3 个蓝球。特别规定期，3 红且未中蓝也得 5 元，多注可以同时得奖。':
   'A、B、C 共 18 个不同红球，X 和 Y 是两个不同的蓝球。开出 X 时至少得 15 元。开出 Y 时至少得 10 元，还需再中红球组合才盈利。'
}
function showShapes(){
  $('shapeTable').innerHTML=table(['蓝球分配','常规期上限','福运奖期上限'],['11111','2111','221','311','32','41','5'].map(k=>{
    const v=study.shapes[k],cell=(n,lead)=>lead?'<b>'+pct(n/17721088,4)+'</b>':pct(n/17721088,4)
    return tr([Array.from(k).join(' + '),cell(v.normal,k==='32'),cell(v.special,k==='311')])
  }))
  $('blockTable').innerHTML=table(['每段 318 期','均匀','频次','近期','遗漏','尾数'],study.blocks.map(b=>{
    const high=Math.max(...Object.values(b.rates))
    return tr([b.start+' – '+b.end,...Object.keys(variants).map(k=>b.rates[k]===high?'<b>'+pct(high)+'</b>':pct(b.rates[k]))])
  }))
}

function checkWhole(key){
  const all=key==='all',dist=all?study.distribution.all:study.distribution.common
  const rows=Object.entries(dist).sort((a,b)=>b[1].profit-a[1].profit)
  const high=rows[0][1].profit
  $('wholeNote').textContent=all?
    '2,108 期投入 21,080 元。七红轮换与随机五注只相差约 0.00063 个百分点。2 万轮中多出一次盈利就相差 0.005 个百分点，足以改变排名。':
    '1,908 期投入 19,080 元。同一注五倍命中三等奖时合计 15,000 元，其他期只需再得超过 4,080 元就盈利。若拉长至 2,108 期，其他期要再得超过 6,080 元，排名就会改变。'
  chartTable($('wholeTable'),['规则','累计盈利概率','回本','亏损','净额中位数'],rows.map(([id,v])=>
    tr([study.labels[id],measure(v.profit,high,v.profit===high),pct(v.even),pct(v.loss),money(v.median_net)],v.profit===high)))
}
let expanded=false,cumulative=false
function ranking(){
  const key=$('range').value,slice=study.slices[key]
  const whole=key==='all'?study.full:key==='same'?study.common:null
  if(!whole)cumulative=false
  $('wholeCheck').hidden=!cumulative
  if(cumulative)checkWhole(key)
  choose('metric',Number(cumulative))
  $('metric').lastElementChild.disabled=!whole
  const ids=Object.keys(slice.rows),n=slice.n
  const score=k=>cumulative?whole[k].positive/whole[k].known:slice.rows[k].rate
  ids.sort((a,b)=>score(b)-score(a))
  const high=score(ids[0])
  const leaders=ids.filter(k=>score(k)===high).map(k=>study.labels[k])
  $('scope').textContent=slice.start+' 至 '+slice.end+' · '+number(n)+' 期，含 '+slice.special+' 期福运奖 · '+ids.length+' 种规则 · 每种 20,000 轮'
  const best=leaders.map(s=>'「'+s+'」').join('、')
  const plain=slice.rows.adaptive
  $('leader').textContent=cumulative?
    '整轮投入 '+money(n*10)+'。'+best+'的期末盈利占比最高，为 '+pct(high)+'。按奖制切换并均匀取号的 20,000 轮中，仅 '+whole.adaptive.positive+' 轮累计盈利，净额中位数为 '+money(whole.adaptive.medianNet)+'。':
    (key==='same'?'先预留 200 期计算历史权重。':'')+best+'在这段回测中的盈利期占比最高，为 '+pct(high)+'。'+
    (key==='same'?'相同搭配均匀取号为 '+pct(plain.rate)+'。两者单期理论概率相同。':key==='all'?
    '均匀取号的 20,000 轮中，中间 95% 的轮次有 145 至 194 期盈利。':'短期排名会随样本变化。')
  const head=cumulative?['规则','整轮盈利占比','盈利 / 可结算轮数','净额中位数','最长连亏中位数']:['规则','盈利期占比','回本','亏损','奖金为 0','理论盈利率']
  const display=expanded?ids:ids.filter((k,i)=>i<5||['adaptive','uniform','spread'].includes(k))
  const rows=display.map(k=>{
    const g=slice.rows[k],v=whole?.[k],top=score(k)===high
    const first=study.labels[k]
    const cells=cumulative?[number(v.positive)+' / '+number(v.known),money(v.medianNet),v.medianStreak+' 期']:[pct(g.even),pct(g.loss),pct(g.zero),pct(g.exact)]
    return tr([first,measure(score(k),high,top),...cells],top)
  })
  chartTable($('ranking'),head,rows,cumulative?['','整轮盈利','盈利 / 可结算','净额中位数','最长连亏中位数']:['','盈利','回本','亏损','奖金为 0','理论盈利'])
  $('expand').hidden=ids.length===display.length&&!expanded
  $('expand').textContent=expanded?'收起对比 ↑':'查看全部 '+ids.length+' 种规则 ↓'
  $('expand').setAttribute('aria-expanded',String(expanded))
  $('tableNote').textContent=(expanded?'':'已列前五和主要对照组。')+
    (cumulative?'每轮从样本首期走到末期。盈利占比只计可确定总金额的轮次，少数大额奖决定了大多数整轮盈利结果，排名对稀有事件很敏感。':
    '奖金为 0 的期次已计入亏损。理论值按本段两种奖制的期数加权，取决于组合结构。没有固定重合方式的加权规则未列理论值。'+(whole?'':'切换到共同样本或全部历史可看整轮盈亏。'))
  $('getTable').onclick=()=>{
    const data=ids.map(k=>{
      const g=slice.rows[k],v=whole?.[k]
      return [study.labels[k],pct(score(k),6),...(cumulative?[v.positive+'/'+v.known,v.medianNet,v.medianStreak]:[g.even,g.loss,g.zero,g.exact].map(v=>pct(v,6)))]
    })
    exportRows('五注对比-'+slice.start+'-'+slice.end,[['开始日期','结束日期','期数','轮数',...head],...data.map(row=>[slice.start,slice.end,n,study.rounds,...row])])
  }
}

function duration(){
  const n=+$('duration').value
  $('durationText').textContent='连续 '+n+' 期'
  $('budget').textContent='累计投入 '+money(n*10)
  Array.from($('shortcuts').children).forEach(b=>b.setAttribute('aria-pressed',String(+b.value===n)))
  const data=Object.entries(study.horizon).map(([id,values])=>({id,p:values[n-1][0]/100,even:values[n-1][1]/100,net:values[n-1][2]})).sort((a,b)=>b.p-a.p)
  const top=data[0]
  const c=data.find(x=>x.id==='cross'),r=data.find(x=>x.id==='uniform')
  $('longTip').textContent='3 + 2 交叉搭配累计盈利的概率为 '+pct(c.p,4)+'，随机五注为 '+pct(r.p,4)+'。'+
   (n===1?'此处只计算常规期。':'在这 9 种结构中，「'+study.labels[top.id]+'」排在首位，其净额中位数为 '+money(top.net)+'。')
  chartTable($('horizonTable'),['规则','累计盈利概率','回本','亏损','净额中位数'],data.map(v=>
    tr([study.labels[v.id],measure(v.p,top.p,v.p===top.p),pct(v.even),pct(1-v.p-v.even),money(v.net)],v.p===top.p)))
}

const colors=(ticket,winner)=>{
  const ball=(n,hit)=>'<b'+(hit?'':' class="miss"')+'>'+pad(n)+'</b>'
  return '<span class="numbers">'+ticket.reds.map(x=>ball(x,!winner||winner.reds.includes(x))).join('')+
    ball(ticket.blue,!winner||ticket.blue===winner.blue)+'</span>'
}
function drawEntry(r){
  const d=r.draw
  return '<details><summary><div>第 '+d.issue+' 期<small>'+d.date+(d.special?' · 福运奖':'')+'</small></div>'+
    colors(d)+'<div class="'+r.outcome+'">'+outcomeText[r.outcome]+' '+(r.amount===null?'待核实':money(r.amount-10))+
    '<small>奖金 '+money(r.amount)+'</small></div></summary><p class="sub">上方为开奖号码。下方每注 2 元，命中的球以红色或蓝色标出。</p>'+
    r.tickets.map((t,i)=>{
      const x=r.results[i]
      return '<div class="singleRow"><span>'+pad(i+1)+'</span>'+colors(t,d)+'<span>中 '+x.redHits+' 红 + '+Number(x.blueHit)+' 蓝</span><span>'+x.label+'</span><strong>'+money(x.amount)+'</strong></div>'
    }).join('')+'</details>'
}
const pageSize=10
let page=0,allDraws=[],activeDraws=[],filtered=[]
function list(){
  const q=$('query').value.trim().replace(/[./-]/g,''),filter=$('outcome').value
  filtered=activeDraws.filter(r=>{
    if(!r.draw.issue.includes(q)&&!r.draw.date.replaceAll('-','').includes(q))return false
    return filter==='all'||r.outcome===filter||filter==='special'&&r.draw.special||
      filter==='blue'&&r.results.some(x=>x.blueHit)||filter==='red'&&r.results.some(x=>x.redHits>=4)
  })
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize))
  page=Math.min(pages-1,Math.max(page,0))
  $('download').disabled=!filtered.length
  $('drawList').innerHTML=filtered.slice(page*pageSize,(page+1)*pageSize).map(drawEntry).join('')||'<p>没有符合筛选条件的期次。</p>'
  $('page').textContent='共 '+number(filtered.length)+' 期 · '+(page+1)+' / '+pages
  $('prev').disabled=page===0
  $('next').disabled=page+1>=pages
}
function download(){
  const scheme=study.labels[$('replayMethod').value]
  const header=['方案','期号','日期','开奖','是否福运奖期',...Array.from({length:5},(_,i)=>'第'+(i+1)+'注'),
    ...Array.from({length:5},(_,i)=>'第'+(i+1)+'注所中奖级与金额'),'成本','税前奖金','净额','结果']
  const entries=filtered.slice().reverse().map(r=>[scheme,r.draw.issue,r.draw.date,format(r.draw),r.draw.special?'是':'否',
    ...r.tickets.map(format),...r.results.map(x=>x.redHits+'红+'+Number(x.blueHit)+'蓝 '+x.label+' '+money(x.amount)),
    10,r.amount??'待核实',r.amount===null?'待核实':r.amount-10,outcomeText[r.outcome]])
  exportRows('五注回放-'+scheme+'-'+filtered[0].draw.issue,[header,...entries])
}
function replay(){
  $('replayBody').hidden=true
  $('download').disabled=true
  try{
    const method=$('replayMethod').value
    const weighted=Object.hasOwn(variants,method)&&method!=='adaptive'
    const warm=weighted?200:0
    const n=Math.min(+$('replayWindow').value||Infinity,allDraws.length-warm)
    activeDraws=allDraws.slice(0,n).map((d,i)=>{
      if(!weighted)return playFive(d,allDraws[i+1],method)
      if(specialFor(d.issue,allDraws[i+1])!==d.special)throw Error('奖制需核对')
      return {draw:d,...checkFive(plannedFive(d.issue,allDraws.slice(i+1,i+201),method),d)}
    })
    const count=key=>activeDraws.filter(x=>x.outcome===key).length
    const known=activeDraws.every(x=>x.amount!==null)
    const cash=known?activeDraws.reduce((s,x)=>s+x.amount,0):null
    const net=known?cash-10*n:null
    $('liveNote').textContent=activeDraws.at(-1).draw.date+' 至 '+activeDraws[0].draw.date+' · '+number(n)+' 期 · 投入 '+money(10*n)+' · 税前奖金 '+money(cash)+(weighted?' · 与多轮回测一致，预留最初 200 期。':'')
    $('replaySummary').innerHTML=[['盈利期占比',pct(count('profit')/n,2)],['盈利',number(count('profit'))+' 期'],['回本',number(count('even'))+' 期'],['亏损',number(count('loss'))+' 期'],['累计净额',money(net)]]
      .map(([label,value])=>'<span>'+label+'<strong>'+value+'</strong></span>').join('')
    $('replayBody').hidden=false
    $('outcome').value='all';$('query').value='';page=0;list()
  }catch{
    $('liveNote').textContent='本次回放有缺失或奖制不一致。请核实开奖数据后重试。'
  }
}
async function historyData(){
  const [recent,early]=await Promise.all([readJSON('draws.json'),readJSON('earlier.json')])
  return recent.concat(early.filter(d=>d.issue<recent.at(-1).issue))
}
async function loadHistory(){
  try{
    allDraws=await historyData()
    if(allDraws.length<2108||!allDraws.every((d,i)=>{
      if(!/^20\d{5}$/.test(d.issue)||!/^\d{4}-\d{2}-\d{2}$/.test(d.date))return false
      if(!i)return true
      const later=allDraws[i-1]
      return later.date>d.date&&(Number(later.issue)===Number(d.issue)+1||
        later.issue===String(Number(d.issue.slice(0,4))+1)+'001')
    }))throw Error('开奖期次缺失')
    const methods=[...Object.keys(variants),'cross','dense','uniform','spread','plain32','triple','same','sameRed','single']
    $('replayMethod').innerHTML=methods.map(k=>'<option value="'+k+'">'+study.labels[k]+'</option>').join('')
    $('replayMethod').onchange=$('replayWindow').onchange=replay
    $('outcome').onchange=$('query').oninput=()=>{page=0;list()}
    $('download').onclick=download
    for(const b of ['prev','next'])$(b).onclick=()=>{
      page+=b==='next'?1:-1
      list()
      $('entryOptions').scrollIntoView({block:'start'})
    }
    replay()
  }catch{
    $('liveNote').textContent='逐期开奖暂时无法读取，请稍后刷新。上方历史回测仍可查看。'
  }
}
async function start(){
  try{
    study=await readJSON('profit-data.json')
    bindTabs('regime',showDesign)
    bindTabs('metric',i=>{cumulative=i===1;expanded=false;ranking()})
    $('range').onchange=()=>{expanded=false;ranking()}
    $('expand').onclick=()=>{expanded=!expanded;ranking()}
    $('duration').oninput=duration
    $('shortcuts').innerHTML=[1,5,10,30,50,100,200].map(n=>'<button value="'+n+'">'+n+' 期</button>').join('')
    $('shortcuts').onclick=e=>{if(e.target.tagName==='BUTTON'){$('duration').value=e.target.value;duration()}}
    showDesign(0);showShapes();ranking();duration()
    $('loading').hidden=true
    $('ready').hidden=false
    $('liveNote').textContent='正在逐期核对固定五注…'
    await loadHistory()
    const target=location.hash.slice(1)
    if(['compare','periods','details','rule','sources'].includes(target))$(target).scrollIntoView({block:'start'})
  }catch{
    $('ready').hidden=true
    $('loading').hidden=false
    $('loading').textContent='回测报告暂时无法读取，请稍后刷新页面。'
  }
}
start()
