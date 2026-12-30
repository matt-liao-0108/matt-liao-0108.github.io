import {checkPrize} from './prize.mjs'

// 只用上一期已公布的信息。若未达到启停线且缺少上期规则状态，不能断言。
export function specialFor(issue, previous){
  if(!/^20\d{5}$/.test(issue))throw Error('无效期号')
  if(issue<'2026014')return false
  if(!previous || !/^20\d{5}$/.test(previous.issue) || !Number.isSafeInteger(previous.pool) || previous.pool<0)return null
  const consecutive=issue.slice(0,4)===previous.issue.slice(0,4)
    ? Number(issue)===Number(previous.issue)+1
    : issue.endsWith('001')&&Number(issue.slice(0,4))===Number(previous.issue.slice(0,4))+1
  if(!consecutive)return null
  if(previous.pool>=1500000000)return true
  if(previous.pool<300000000)return false
  if(issue==='2026014')return false
  return typeof previous.special==='boolean'?previous.special:null
}

// 每期固定一份样本，不按历史命中数筛选种子。与 simulate.cpp 的第 0 轮一致。
export function issueRandom(issue,run=0){
  let s=(0x53a14f29 ^ Number(issue) ^ Math.imul(run,0x9e3779b1))>>>0
  return ()=>{
    s=(s+0x6d2b79f5)>>>0
    let x=s
    x=Math.imul(x^(x>>>15),x|1)
    x^=x+Math.imul(x^(x>>>7),x|61)
    return ((x^(x>>>14))>>>0)/4294967296
  }
}

function sample(n,size,random){
  const a=Array.from({length:n},(_,i)=>i+1),out=[]
  for(let i=0;i<size;i++){
    const j=Math.floor(random()*(n-i))
    out.push(a[j])
    a[j]=a[n-1-i]
  }
  return out
}

export function buildFive(special,random=Math.random,method='adaptive'){
  if(typeof special!=='boolean')throw Error('需要先确认福运奖状态')
  const make=(reds,blue)=>({reds:reds.slice().sort((x,y)=>x-y),blue})
  if(method==='uniform'){
    const list=[],seen=new Set()
    for(let attempt=0;list.length<5;attempt++) {
      if(attempt>=200)throw Error('无法生成 5 注不同的组合')
      const t=make(sample(33,6,random),Math.floor(random()*16)+1)
      const key=t.reds.join(',')+'+'+t.blue
      if(!seen.has(key)){seen.add(key);list.push(t)}
    }
    return list
  }
  const red=sample(33,30,random),blue=sample(16,5,random)
  const rule=method==='adaptive'?(special?'dense':'cross'):method
  return structure(rule,red,blue)
}

function structure(rule,red,blue){
  const make=(reds,blue)=>({reds:reds.slice().sort((x,y)=>x-y),blue})
  if(rule==='dense'){
    const pool=red.slice(0,7)
    return [0,0,0,1,2].map((b,i)=>make(pool.filter((_,j)=>j!==i),blue[b]))
  }
  const designs={
    cross:['01201','00011'], spread:['01234','01234'], plain32:['01234','00011'],
    triple:['01201','00012'], same:['01234','00000'], sameRed:['00000','01234'], single:['00000','00000']
  }
  if(!Object.hasOwn(designs,rule))throw Error('未知的五注规则')
  const [r,b]=designs[rule]
  return Array.from(r,(v,i)=>make(red.slice(6*v,6*v+6),blue[+b[i]]))
}

export function checkFive(tickets,draw){
  if(tickets.length!==5)throw Error('需传入 5 注单式')
  const results=tickets.map(t=>checkPrize(t,draw))
  const known=results.reduce((v,x)=>v+(x.amount??0),0)
  const amount=results.some(x=>x.amount===null)?null:known
  // 历史一、二等奖空开时只能判断是否超过门槛，无法还原假设加入投注后的浮动奖金。
  const certain=known>10||results.some(x=>x.amount===null&&(x.level===1||x.level===2))
  const outcome=certain?'profit':amount===null?'unknown':amount===10?'even':'loss'
  return {tickets,results,amount,outcome}
}

export function playFive(draw,previous,method='adaptive',run=0){
  const planned=specialFor(draw.issue,previous)
  if(planned===null||planned!==draw.special)throw Error('奖制需核对，第 '+draw.issue+' 期')
  const tickets=buildFive(planned,issueRandom(draw.issue,run),method)
  return {draw,...checkFive(tickets,draw)}
}

// 往期数据按从新到旧传入，当前期及以后号码不会参与。与多轮回测共用相同的抽样顺序。
function weightedNumbers(n,count,weights,random){
  const cdf=[]
  let total=0
  for(let i=0;i<n;i++)cdf.push(total+=weights[i])
  const picks=new Set()
  for(let attempt=0;picks.size<count;attempt++){
    if(attempt===4096)throw Error('抽样未完成，请重试')
    const x=random()*total
    picks.add(1+cdf.findIndex(v=>x<v))
  }
  return Array.from(picks)
}

export const variants={adaptive:'均匀抽取',adaptiveFreq:'近 50 期频次',adaptiveDecay:'近 200 期衰减',adaptiveGap:'近 50 期遗漏',adaptiveLucky:'幸运尾数 6、8'}
export function plannedFive(issue,history,variant='adaptive',random=issueRandom(issue)){
  if(!Object.hasOwn(variants,variant))throw Error('未知的五注取号方式')
  const n=variant==='adaptiveDecay'?200:['adaptiveFreq','adaptiveGap'].includes(variant)?50:1
  const past=[]
  for(const d of history){
    if(d.issue>=issue)continue
    if(past.length&&d.issue>=past.at(-1).issue)throw Error('开奖数据顺序异常')
    past.push(d)
    if(past.length===n)break
  }
  if(past.length!==n&&!(variant==='adaptive'&&issue<'2026014'))throw Error('历史期数不足')
  const special=specialFor(issue,past[0])
  if(variant==='adaptive')return buildFive(special,random)
  if(special===null)throw Error('需要先确认福运奖状态')
  const gap=variant==='adaptiveGap'
  const red=Array(33).fill(gap?n+1:1),blue=Array(16).fill(gap?n+1:1)
  if(variant==='adaptiveLucky'){
    for(const pool of [red,blue])for(let i=0;i<pool.length;i++)if([6,8].includes((i+1)%10))pool[i]=3
  }else{
    for(let j=n-1;j>=0;j--){
      const d=past[j],w=variant==='adaptiveDecay'?2**(-j/5):1
      for(const x of d.reds)red[x-1]=gap?j+1:red[x-1]+w
      blue[d.blue-1]=gap?j+1:blue[d.blue-1]+w
    }
  }
  const rs=weightedNumbers(33,special?7:18,red,random),bs=weightedNumbers(16,special?3:2,blue,random)
  return structure(special?'dense':'cross',rs,bs)
}
