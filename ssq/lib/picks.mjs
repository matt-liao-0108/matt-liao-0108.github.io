export const pad = n => String(n).padStart(2,'0')
export const format = t => t.reds.map(pad).join(' ') + ' + ' + pad(t.blue)
export const sequence = n => Array.from({length:n},(_,i)=>i+1)

export function parseTickets(input) {
  const lines = input.trim().split(/\r?\n/).filter(l=>l.trim())
  if (!lines.length || lines.length>100) throw Error('请输入 1 至 100 注号码，每行一注')
  return lines.map((l,i)=>{
    const fail = msg => {throw Error('第 '+(i+1)+' 行'+msg)}
    const line = l.normalize('NFKC').trim()
    if(!/^[\d\s,、+|]+$/.test(line)) fail('包含无法识别的字符')
    const parts = line.split(/[+|]/)
    const tokens = str=>str.trim().split(/[\s,、]+/).filter(Boolean)
    if(parts.length>2 || (parts.length===2 && (tokens(parts[0]).length!==6 || tokens(parts[1]).length!==1))) fail('请在 + 左侧输入 6 个红球，右侧输入 1 个蓝球')
    const nums = parts.flatMap(tokens)
    if(nums.length!==7 || nums.some(n=>n.length>2)) fail('需要 6 个红球和 1 个蓝球，用空格或逗号分隔')
    const reds=nums.slice(0,6).map(Number).sort((a,b)=>a-b),blue=Number(nums[6])
    if(reds[0]<1||reds[5]>33||new Set(reds).size!==6) fail('红球应为 01–33 且不能重复')
    if(blue<1||blue>16) fail('蓝球应为 01–16')
    return {reds,blue}
  })
}

// 输入按从新到旧排列。gap 表示在所选范围内，距最近出现已过的期数。
export function stats(draws,blue=false) {
  return sequence(blue?16:33).map(n=>{
    let count=0,gap=draws.length
    draws.forEach((d,i)=>{
      if (blue ? d.blue===n : d.reds.includes(n)) {
        count++
        gap=Math.min(gap,i)
      }
    })
    return {n,count,gap}
  })
}

function take(items,size,weight,random) {
  const rest=items.slice(), chosen=[]
  while(chosen.length<size) {
    let r=random()*rest.reduce((a,b)=>a+weight(b),0)
    let i=rest.findIndex(b=>(r-=weight(b))<0)
    chosen.push(rest.splice(i,1)[0].n)
  }
  return chosen
}

export function generate(draws,method,size,random=Math.random) {
  const reds=stats(draws),blues=stats(draws,true)
  if(method==='decay'){
    for(const x of [...reds,...blues])x.score=1
    draws.slice(0,200).forEach((d,i)=>{
      const inc=2**(-i/5)
      for(const k of d.reds)reds[k-1].score+=inc
      blues[d.blue-1].score+=inc
    })
  }
  const weight=x=>method==='decay'?x.score:method==='lucky'?([6,8].includes(x.n%10)?3:1):
      method==='freq'?x.count+1:method==='gap'?x.gap+1:1
  const tickets=[],seen=new Set()
  // 频次相同的号码随机打散，避免总按编号偏向小号。
  for(let k=0; k<200 && tickets.length<size;k++){
    let chosen
    if(method==='mix') {
      const ranked=reds.map(x=>({...x,tie:random()})).sort((a,b)=>b.count-a.count||a.tie-b.tie)
      chosen=[0,11,22].flatMap(i=>take(ranked.slice(i,i+11),2,weight,random))
    } else chosen=take(reds,6,weight,random)
    const t={reds:chosen.sort((a,b)=>a-b),blue:take(blues,1,weight,random)[0]}
    const key=format(t)
    if(!seen.has(key)){tickets.push(t);seen.add(key)}
  }
  return tickets
}

// Mulberry32 只用于每期固定展示，与交互生成器共用相同的加权抽样逻辑。
export function referencePick(draws, issue) {
  const past=draws.filter(d=>d.issue<issue).slice(0,50)
  if(past.length!==50) throw Error('参考组合需要 50 期历史数据')
  let seed=Number(issue)
  const random=()=>{
    seed=(seed+0x6d2b79f5)>>>0
    let x=seed
    x=Math.imul(x^(x>>>15),x|1)
    x^=x+Math.imul(x^(x>>>7),x|61)
    return ((x^(x>>>14))>>>0)/4294967296
  }
  return generate(past,'freq',1,random)[0]
}

// 一组内分散红蓝球，覆盖 30 个红球和 5 个蓝球。每注仍是普通单式。
export function spreadFive(random=Math.random) {
  const pool=n=>sequence(n).map(n=>({n}))
  const reds=take(pool(33),30,()=>1,random), blues=take(pool(16),5,()=>1,random)
  return blues.map((blue,i)=>({reds:reds.slice(i*6,i*6+6).sort((a,b)=>a-b),blue}))
}
