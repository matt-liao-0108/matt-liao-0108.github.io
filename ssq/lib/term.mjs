import {buildFive,checkFive,issueRandom,specialFor} from './profit.mjs'

// Strategy tables contain no actual winning numbers. They depend only on
// the known regime, number of remaining draws, and outstanding total prize.
const loaded=new Map()
function read(name){
  if(!loaded.has(name))loaded.set(name,fetch(new URL('../'+name+'.json',import.meta.url),{cache:'no-cache'})
    .then(r=>{if(!r.ok)throw Error('无法读取 '+name);return r.json()})
    .catch(err=>{loaded.delete(name);throw err}))
  return loaded.get(name)
}
export const getStudy=()=>read('long-data')
export async function getPolicy(mode='unique'){
  if(!['unique','repeat'].includes(mode))throw Error('无效的五注设置')
  const [study,policy]=await Promise.all([getStudy(),read('term-'+mode)])
  if(policy.mode!==mode||policy.catalog!==study.catalog)throw Error('规则版本已变化，请刷新页面')
  return {study,policy}
}

export function decide({study,policy},n,complete,cash,special){
  if(!Object.hasOwn(study.terms,n)||!Number.isSafeInteger(n))throw Error('请选择回测期限')
  if(!Number.isSafeInteger(complete)||complete<0||complete>=n)throw Error('已完成期数需在 0 到 '+(n-1)+' 之间')
  if(!Number.isSafeInteger(cash)||cash<0||(!complete&&cash))throw Error('累计奖金请填非负整数，尚未开始时填 0')
  if(typeof special!=='boolean')throw Error('上期奖池或奖制待核实，暂不生成')
  if(cash>10*n)return null
  const need=Math.floor((10*n-cash)/5)+1
  const row=policy.table[Number(special)][n-complete]
  const key=row.find(x=>Math.floor(x/256)>=need)
  const layout=study.layouts[key%256]
  if(!layout||policy.mode==='unique'&&layout.size<5)throw Error('组合规则缺失，请刷新重试')
  return layout
}

function numbers(n,count,random){
  const src=Array.from({length:n},(_,i)=>i+1)
  const result=[]
  for(let i=0;i<count;i++){
    const j=Math.floor(random()*(n-i))
    result.push(src[j])
    src[j]=src[n-1-i]
  }
  return result
}
export function makeTickets(layout,random){
  // Consume the same random sequence as buildFive for like-for-like replay.
  const red=numbers(33,30,random),blue=numbers(16,5,random)
  return layout.rows.map(t=>({
    reds:t.slice(0,6).map(i=>red[i-1]).sort((a,b)=>a-b),blue:blue[t[6]-1]
  }))
}
export function describe(layout){
  const sets=layout.rows.map(t=>t.slice(0,6))
  const shared=sets[0].filter(x=>sets.every(r=>r.includes(x))).length
  const reds=new Set(sets.flat()).size
  const blues=layout.rows.map(t=>t[6])
  const counts=[...new Set(blues)].map(b=>blues.filter(x=>x===b).length).sort((a,b)=>b-a)
  const btxt=counts.length===1?'五注共用一个蓝球':counts.length===5?'五注的蓝球都不同':'蓝球按 '+counts.join(' + ')+' 分组'
  return '共用到 '+reds+' 个不同红球，'+(shared===6?'六个红球完全相同':shared?'其中 '+shared+' 个红球每注都有':'没有五注共有的红球')+'。'+btxt+'。'+(layout.size<5?'五注中有 '+layout.size+' 种不同号码。':'')
}
export function replayTerm(env,all,n,rule='dynamic',seed=0){
  if(all.length<n||!Object.hasOwn(env.study.terms,n))throw Error('完整公告不足，请稍后重试')
  const lookups=new Map(env.study.layouts.map(t=>[t.id,t]))
  if(!['dynamic','uniform','adaptive'].includes(rule)&&!lookups.has(rule))throw Error('未找到组合')
  let amount=0,last=null,unpriced=false,wins=0,winningDraws=0,changes=0
  const rows=[]
  for(let i=n-1;i>=0;i--){
    const d=all[i]
    const sp=specialFor(d.issue,all[i+1])
    if(d.provisional||sp===null||sp!==d.special||d.prizes?.length!==6)throw Error('第 '+d.issue+' 期奖制或奖额待核对')
    const random=issueRandom(d.issue,seed)
    const layout=rule==='dynamic'?(decide(env,n,n-1-i,amount,sp)||last):lookups.get(rule)
    if(layout&&last&&layout.id!==last.id)changes++
    const tickets=layout?makeTickets(layout,random):buildFive(sp,random,rule)
    const group=checkFive(tickets,d)
    const hits=group.results.filter(r=>r.level).length
    const unquoted=group.results.some(r=>r.amount===null)
    if(unquoted&&group.results.some(r=>r.amount===null&&r.level!==1))throw Error('第 '+d.issue+' 期奖金未公布')
    // An unawarded first prize has no quoted amount. Preserve only its sign.
    if(unquoted)unpriced=true
    amount+=group.amount??(n*10+1)
    wins+=hits
    if(hits)winningDraws++
    rows.push({d,layout:layout?.id||rule,group,hits,net:unpriced?null:amount-10*(n-i)})
    last=layout
  }
  return {rows,changes,wins,winningDraws,amount:unpriced?null:amount,net:rows.at(-1).net}
}
