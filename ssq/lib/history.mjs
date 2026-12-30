import { format, pad, parseTickets } from './picks.mjs'
import { checkPrize } from './prize.mjs?v=5'

const KEY = 'ssq.purchases.v1'
const MAX_RECORDS = 10000
const MAX_BYTES = 5 * 1024 * 1024
const money = n => n === null ? '待核实' : '¥' + n.toLocaleString('zh-CN')
const key = r => r.issue + ':' + format(r)
const encode = records => JSON.stringify({format: KEY, records})
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

// 期号按开奖年份重置。休市等特殊安排仍以票面为准。
export function nextIssue(draw) {
  const day = new Date(draw.date+'T00:00:00Z')
  do { day.setUTCDate(day.getUTCDate()+1) } while (![0,2,4].includes(day.getUTCDay()))
  const year = day.getUTCFullYear()
  return String(year) === draw.issue.slice(0,4) ? String(Number(draw.issue)+1) : year+'001'
}

function clean(row) {
  if (!row || typeof row.issue !== 'string' || !/^20\d{5}$/.test(row.issue) ||
      +row.issue.slice(0,4) < 2003 || +row.issue.slice(4) < 1 || +row.issue.slice(4) > 157) {
    throw Error('请输入票面上的 7 位期号，例如 2026150。')
  }
  if (!Number.isInteger(row.multiple) || row.multiple < 1 || row.multiple > 99)
    throw Error('倍数需为 1 至 99 的整数。')
  if (typeof row.source !== 'string' || !row.source.trim() || row.source.length > 80 ||
      /[<>\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(row.source))
    throw Error('记录来源无效，请检查备份。')
  if (!Array.isArray(row.reds) || row.reds.length !== 6 || new Set(row.reds).size !== 6 ||
      !row.reds.every(n=>Number.isInteger(n) && n >= 1 && n <= 33) ||
      !Number.isInteger(row.blue) || row.blue < 1 || row.blue > 16)
    throw Error('记录需包含 6 个不同的红球（01–33）及 1 个蓝球（01–16）。')
  // 不接收外部提供的中奖信息，始终按本地公告重新核对。
  return {issue:row.issue, reds:[...row.reds].sort((a,b)=>a-b), blue:row.blue,
          multiple:row.multiple, source:row.source.trim()}
}

export function parseBackup(text) {
  let data
  try { data = JSON.parse(text) } catch { throw Error('文件不是有效的 JSON。') }
  if (data?.format !== KEY || !Array.isArray(data.records) || data.records.length > MAX_RECORDS)
    throw Error('请选择本站导出的记录备份，最多支持 10,000 注。')
  return data.records.map(clean)
}

export function mergeRecords(saved, incoming) {
  const seen = new Set(saved.map(key))
  const fresh = []
  for (const record of incoming) {
    const r = clean(record)
    if (seen.has(key(r))) continue
    seen.add(key(r))
    fresh.push(r)
  }
  if (seen.size > MAX_RECORDS) throw Error('已超出 10,000 注，请先导出备份并整理旧记录。')
  return {records:[...fresh,...saved], added:fresh.length, skipped:incoming.length-fresh.length}
}

// 整期先结算，再筛选、分页。即使只展示中奖的注，也计入同一期的全部投入。
function settleIssues(items) {
  const issues=new Map()
  for(const {row,status,cost,prize} of items) {
    if(!issues.has(row.issue)) issues.set(row.issue,{n:0,cost:0,prize:0,net:null,status})
    const g=issues.get(row.issue)
    g.n++
    g.cost+=cost
    g.prize=prize===null||g.prize===null ? null : g.prize+prize
  }
  const empty=()=>({settled:0,profit:0,even:0,loss:0,waiting:0,missing:0,unknown:0,net:0,rate:null})
  const overall=empty(),fiveSingles=empty()
  for(const g of issues.values()) {
    if(g.status==='done') {
      if(g.prize===null) g.status='unknown'
      else {
        g.net=g.prize-g.cost
        g.status=g.net>0?'profit':g.net<0?'loss':'even'
      }
    }
    // 倍数至少为 1，因此 5 注合计 10 元才是每注均为单倍。
    const groups=g.n===5&&g.cost===10?[overall,fiveSingles]:[overall]
    for(const group of groups) {
      group[g.status]++
      if(g.net!==null) {
        group.settled++
        group.net+=g.net
      }
    }
  }
  for(const group of [overall,fiveSingles]) {
    if(group.settled) group.rate=group.profit/group.settled
    else group.net=null
  }
  return {issues,overall,fiveSingles}
}

export function summarize(records, draws) {
  const byIssue = new Map(draws.map(d=>[d.issue,d]))
  const items = records.map(row=>{
    const draw = byIssue.get(row.issue)
    const status = draw ? 'done' : row.issue > draws[0].issue ? 'waiting' : 'missing'
    const result = draw ? checkPrize(row,draw) : null
    const prize = result?.amount == null ? null : result.amount * row.multiple
    return {row, draw, status, result, prize, cost:2 * row.multiple}
  }).sort((a,b)=>b.row.issue.localeCompare(a.row.issue))
  const done = items.filter(x=>x.status==='done')
  const waiting = items.filter(x=>x.status==='waiting')
  const sum = (arr,field)=>arr.reduce((total,x)=>total+x[field],0)
  const prize = done.some(x=>x.prize===null) ? null : sum(done,'prize')
  const wins = done.filter(x=>x.result.level>0).length
  const unknown = done.some(x=>x.prize===null && !x.result.level)
  return {items, ...settleIssues(items), done:done.length, waiting:waiting.length, missing:items.length-done.length-waiting.length,
    total:sum(items,'cost'), cost:sum(done,'cost'), waitingCost:sum(waiting,'cost'), prize,
    net:prize===null ? null : prize-sum(done,'cost'), wins,
    rate:!done.length || unknown ? null : wins/done.length}
}

const signedMoney=n=>n===null?'—':(n>0?'+':n<0?'−':'')+money(Math.abs(n))
const issueStates={profit:'盈利',even:'回本',loss:'亏损',waiting:'待开奖',missing:'未收录',unknown:'金额待核实'}

function issueSummary(name,g) {
  const rate=g.rate===null?'—':(100*g.rate).toFixed(2)+'%'
  const pending=['waiting','missing','unknown'].filter(k=>g[k]).map(k=>issueStates[k]+' '+g[k]+' 期')
  return `<div class="hr-counts hr-sources">
    <span><b>${name}</b> · 盈利率 <b>${rate}</b></span>
    <span>已结算 ${g.settled} 期</span>
    <span>盈利 ${g.profit} 期 · 回本 ${g.even} 期 · 亏损 ${g.loss} 期</span>
    <span>结算净额 <b>${signedMoney(g.net)}</b></span>
    ${pending.length?'<span>'+pending.join(' · ')+'</span>':''}
  </div>`
}

function issueHeader({row,draw,status},g) {
  const label=draw ? draw.date+' 开奖　'+format(draw) : status==='waiting'?'开奖数据更新后自动核对':'尚无对应公告，请核对期号'
  const result=g.net===null?issueStates[g.status]:'奖金 '+money(g.prize)+' · '+issueStates[g.status]+'（净额 '+signedMoney(g.net)+'）'
  return `<div class="hr-issue"><b>第 ${row.issue} 期</b>
    <span>整期 ${g.n} 注 · 投入 ${money(g.cost)} · ${result}</span><span>${escape(label)}</span></div>`
}

function read() {
  let raw
  try { raw = localStorage.getItem(KEY) }
  catch { throw Error('浏览器限制了本地存储，请允许此站点保存数据后重试。') }
  if (raw === null) return []
  try { return parseBackup(raw) }
  catch { throw Error('本机记录格式异常，已停止写入并保留原数据。请先检查本地备份。') }
}

function write(records) {
  try { localStorage.setItem(KEY,encode(records)) }
  catch { throw Error('保存失败，请检查浏览器的本地存储权限和可用空间。原记录未改动。') }
}

function numbers(row, draw) {
  const ball = (n,blue,hit)=>'<span class="ball'+(blue?' blue':'')+(draw&&!hit?' hr-miss':'')+'">'+pad(n)+'</span>'
  return '<div class="balls hr-balls">'+row.reds.map(n=>ball(n,false,draw?.reds.includes(n))).join('')+
    '<span class="sep">+</span>'+ball(row.blue,true,row.blue===draw?.blue)+'</div>'
}

function download() {
  const records = read()
  if (!records.length) throw Error('暂无可以导出的记录。')
  const url = URL.createObjectURL(new Blob([encode(records)],{type:'application/json'}))
  const a = document.createElement('a')
  a.href = url
  a.download = '双色球记录-'+new Date().toISOString().slice(0,10)+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export function initHistory({root, draws, openDialog, notice, icon}) {
  let filter = 'all', page = 0
  const pageSize = 25
  const modal = document.getElementById('modal')
  const body = document.getElementById('body')
  const close = ()=>modal.close()
  const heading = '<div class="panelhead hr-top"><h2>我的记录</h2><div class="hr-tools">'+
    '<button class="muted" data-hr="import">导入</button><input type="file" accept=".json,application/json" hidden aria-label="导入记录">'+
    '<button class="muted" data-hr="export">导出</button>'+
    '<button class="primary" data-hr="manual">＋ 手动补录</button></div></div>'

  function details(item,index) {
    const {row,draw,result,prize,cost,status} = item
    const label = result?.label ?? (status==='waiting'?'待开奖':'未收录')
    const hit = result ? '命中 '+result.redHits+' 红 + '+Number(result.blueHit)+' 蓝' : ''
    return `<div class="hr-line">
      <div>${numbers(row,draw)}<small>${escape(row.source)} · ${row.multiple} 倍 · 投入 ${money(cost)}</small></div>
      <div class="hr-result ${result?.level?'hr-win':''}"><b>${label}</b><small>${hit}</small></div>
      <strong>${result?money(prize):'—'}</strong>
      <button class="muted" data-remove="${index}" aria-label="删除第 ${row.issue} 期 ${format(row)}">${icon('trash',17)}</button>
      ${result?.note ? '<small class="hr-note">'+escape(result.note)+'</small>' : ''}
    </div>`
  }

  function render() {
    let saved
    try { saved = read() }
    catch(err) {
      root.innerHTML='<section class="box"><div role="alert" class="error">'+escape(err.message)+'</div><button class="secondary" data-hr="retry">重新读取</button></section>'
      root.onclick=render
      return
    }
    const s=summarize(saved,draws)
    const tabs=[['all','全部',s.items.length],['waiting','待开奖',s.waiting],['done','已开奖',s.done],['won','已中奖',s.wins]]
    if(s.missing) tabs.push(['missing','未收录',s.missing])
    if(!tabs.some(([name,,count])=>name===filter&&count)) filter='all'
    const list=s.items.filter(x=>filter==='all'||x.status===filter||(filter==='won'&&x.result?.level))
    const pages=Math.ceil(list.length/pageSize)
    page=Math.max(0, Math.min(page,pages-1))
    const visible=list.slice(page*pageSize,(page+1)*pageSize)
    const metric=(name,value)=>'<div><span>'+name+'</span><strong>'+value+'</strong></div>'
    const sources=new Map()
    for(const x of s.items) {
      if(x.status!=='done') continue
      const source=x.row.source
      if(!sources.has(source)) sources.set(source,{n:0,wins:0,cost:0,prize:0,unknown:false})
      const g=sources.get(source)
      g.n++;g.cost+=x.cost
      if(x.result.level)g.wins++
      if(x.prize===null || g.prize===null)g.prize=null
      else g.prize+=x.prize
      if(x.prize===null && !x.result.level)g.unknown=true
    }
    const breakdown=[...sources].map(([k,g])=>'<tr><td>'+escape(k)+'</td><td>'+g.wins+' / '+g.n+'</td><td>'+(g.unknown?'待核实':(g.wins/g.n*100).toFixed(2)+'%')+'</td><td>'+money(g.cost)+'</td><td>'+money(g.prize)+'</td><td>'+money(g.prize===null?null:g.prize-g.cost)+'</td></tr>').join('')
    const results = visible.map((item,i)=>{
      const issue=item.row.issue
      return (visible[i-1]?.row.issue===issue?'':issueHeader(item,s.issues.get(issue)))+details(item,i)
    }).join('')
    root.innerHTML=`<section class="box hr-overview">${heading}
      <div class="hr-metrics">
        ${metric('累计投入',money(s.total))}
        ${metric('已开奖投入',money(s.cost))}
        ${metric('税前基本奖金',money(s.prize))}
        ${metric('已开奖净额',s.done?money(s.net):'—')}
        ${metric('中奖注率',s.rate===null?'—':(s.rate*100).toFixed(2)+'%')}
      </div>
      <div class="hr-counts"><span>已开奖 <b>${s.done}</b> 注，中奖 <b>${s.wins}</b> 注</span>
        <span>待开奖 <b>${s.waiting}</b> 注，投入 ${money(s.waitingCost)}</span>
        ${s.missing?'<span>另有 '+s.missing+' 注未收录，仅计入累计投入</span>':''}</div>
      <p>每注 2 元，倍数仅影响金额。中奖注率按已开奖注数计算，净额为税前基本奖金减已开奖投入，未计额外派奖。</p>
      ${s.items.length?issueSummary('全部期次',s.overall)+issueSummary('每期 5 注单倍（10 元）',s.fiveSingles)+
        '<p>按整期已记录的号码合计，奖金超过投入才算盈利。盈利率为盈利期数除以已结算期数，筛选或翻页不影响统计。</p>':''}
      ${s.done?'<details class="hr-sources"><summary>按选号来源看已开奖表现</summary><div><table><thead><tr><th>来源</th><th>中奖 / 已开奖</th><th>中奖注率</th><th>投入</th><th>基本奖金</th><th>净额</th></tr></thead><tbody>'+breakdown+'</tbody></table></div></details>':''}
    </section>
    <section class="box hr-ledger">
      <div class="panelhead"><h3>购票明细</h3><div class="toggle">${tabs.map(([k,v,n])=>
        `<button data-filter="${k}" aria-pressed="${k===filter}">${v} ${n}</button>`).join('')}</div></div>
      ${results||'<div class="hr-empty">'+icon('ticket',38)+'<h3>'+(s.items.length?'暂无符合条件的记录':'还没有购票记录')+'</h3><p>在组合生成页标记已买，或按票面期号手动补录。</p><a class="secondary" href="#generate">去生成组合 '+icon('right',15)+'</a></div>'}
      ${pages>1?`<div class="hr-pages"><button data-hr="prev" ${page?'':'disabled'}>上一页</button>${page+1} / ${pages}<button data-hr="next" ${page+1<pages?'':'disabled'}>下一页</button></div>`:''}
    </section>
    <p class="hr-privacy">记录仅存于此浏览器。更换设备或清除浏览器数据前，请先导出 JSON 备份。</p>`
    const file=root.querySelector('input[type=file]')
    file.onchange=async()=>{
      const selected=file.files[0]
      if(!selected) return
      file.value=''
      try {
        if(selected.size>MAX_BYTES) throw Error('备份文件不得超过 5 MB。')
        const incoming=parseBackup(await selected.text())
        const result=mergeRecords(read(),incoming)
        if(result.added) write(result.records)
        page=0;filter='all';render()
        notice('已导入 '+result.added+' 注，跳过重复 '+result.skipped+' 注')
      } catch(err) { notice(err.message) }
    }
    root.onclick=e=>{
      const b=e.target.closest('button')
      if(!b) return
      if(b.dataset.remove!==undefined) return remove(visible[Number(b.dataset.remove)].row)
      if(b.dataset.filter) {filter=b.dataset.filter;page=0;render();return}
      switch(b.dataset.hr) {
        case 'manual': save(null,'手动补录'); break
        case 'import': file.click();break
        case 'export': try{download()}catch(err){notice(err.message)};break
        case 'prev':
        case 'next':
          page+=b.dataset.hr==='next'?1:-1
          render()
          root.querySelector('.hr-ledger').scrollIntoView({block:'start'})
      }
    }
  }

  function remove(row) {
    openDialog('删除这条记录？',`<div class="hr-form"><b>第 ${row.issue} 期 · ${row.multiple} 倍</b>
      ${numbers(row)}<p>删除后会重新计算统计，无法撤销。</p><div role="alert" class="error"></div>
      <div class="hr-actions"><button class="muted">取消</button><button class="primary hr-danger">确认删除</button></div></div>`)
    body.querySelector('.muted').onclick=close
    body.querySelector('.hr-danger').onclick=()=>{
      try {
        const items=read()
        const rest=items.filter(r=>key(r)!==key(row))
        if(rest.length<items.length) write(rest)
        close();render();notice('记录已删除')
      } catch(err) {body.querySelector('.error').textContent=err.message}
    }
  }

  function save(tickets,source='手动补录',issueOverride) {
    const suggested=issueOverride || nextIssue(draws[0])
    openDialog(tickets?'标记为已买':'手动补录',`<form class="hr-form" novalidate>
      <div class="hr-fields"><label>票面期号<input type="text" name="issue" inputmode="numeric" maxlength="7" value="${escape(String(suggested)).replaceAll('"','&quot;')}"></label>
      <label>倍数<input type="number" name="multiple" min="1" max="99" step="1" value="1"></label></div>
      <small>${issueOverride?'已带入第 '+issueOverride+' 期':'默认推算下一期'}，请以票面为准。最近开奖为第 ${draws[0].issue} 期。</small>
      ${tickets?'':'<label>已买号码 · 每行一注<textarea name="numbers" maxlength="5000" rows="3" placeholder="01 06 12 19 26 32 + 08"></textarea></label>'}
      <div class="hr-preview"></div>
      <div class="hr-cost" aria-live="polite"></div>
      <p>仅记录已购买的彩票，不会下单或扣款。同一期相同号码只记一次，多次购买请填写总倍数。</p>
      <div class="error" role="alert"></div>
      <div class="hr-actions"><button type="button" class="muted">取消</button><button type="submit" class="primary">确认已买并保存</button></div>
    </form>`)
    const form=body.querySelector('form')
    const error=form.querySelector('.error')
    form.querySelector('.muted').onclick=close
    function preview() {
      const area=form.querySelector('.hr-preview'), cost=form.querySelector('.hr-cost')
      area.innerHTML=''; cost.textContent=''; error.textContent=''
      try {
        const items=tickets??parseTickets(form.elements.numbers.value)
        if(!items.length) throw Error('请选择要记录的号码。')
        const issue=form.elements.issue.value.trim(), multiple=form.elements.multiple.valueAsNumber
        const result=mergeRecords(read(),items.map(t=>({...t,issue,multiple,source})))
        const fresh=result.records.slice(0,result.added)
        area.innerHTML=fresh.map(t=>numbers(t)).join('')
        cost.textContent=source+' · 新增 '+fresh.length+' 注 · '+money(fresh.length*2*multiple)+
          (result.skipped?'，跳过重复 '+result.skipped+' 注':'')
        if(!fresh.length) throw Error('同一期号码已存在，未重复保存。要调整倍数，请先删除旧记录，再按总倍数补录。')
        return result
      } catch(err) {error.textContent=err.message}
    }
    form.oninput=preview
    form.onsubmit=e=>{
      e.preventDefault()
      const result=preview()
      if(!result) return
      try {write(result.records)} catch(err) {error.textContent=err.message;return}
      close();page=0;filter='all'
      if(location.hash!=='#history') location.hash='history'
      else render()
      setTimeout(()=>notice('已保存 '+result.added+' 注'),50)
    }
    if(tickets) preview()
    else form.elements.numbers.focus()
  }
  return {save,render}
}
