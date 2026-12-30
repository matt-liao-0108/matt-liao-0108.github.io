// The privileges for updating the archive stay in GitHub Actions. The browser reads
// public numbers only, with neither the user's selections nor any credentials.
export const feedURL = 'https://www.swlc.net.cn/lottery/ssq/distribution/data.html'
export const sourceURL = 'https://www.swlc.net.cn/lottery/ssq/distribution.html'
const minute = 60000
export const pollInterval = 5 * minute
const beijing = ms => new Date(ms + 8*3600000).toISOString()
export const localStamp = ms => beijing(ms).slice(5,19).replace('T',' ')

export function waitingForDraw(last, now=Date.now()){
  // This is only a reminder. Official closures may skip a scheduled night.
  const local = beijing(now)
  const t = new Date(local.slice(0,10)+'T00:00:00Z')
  if(local.slice(11,16)<'21:30')t.setUTCDate(t.getUTCDate()-1)
  while(![0,2,4].includes(t.getUTCDay())) t.setUTCDate(t.getUTCDate()-1)
  return t.toISOString().slice(0,10)>last.date
}
function numbers(d, today) {
  if(typeof d?.issue!=='string'||!/^20\d{5}$/.test(d.issue)||
     +d.issue.slice(-3)<1||+d.issue.slice(-3)>157||
     typeof d.date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(d.date)||
     d.issue.slice(0,4)!==d.date.slice(0,4)||d.date>today)throw Error('期号或日期异常')
  const t = new Date(d.date+'T00:00:00Z')
  if(![0,2,4].includes(t.getUTCDay())||t.toISOString().slice(0,10)!==d.date)throw Error('开奖日期异常')
  if(!Array.isArray(d.reds)||d.reds.length!==6||
     !d.reds.every((n,i)=>Number.isInteger(n)&&n>=1&&n<=33&&(!i||n>d.reds[i-1]))||
     !Number.isInteger(d.blue)||d.blue<1||d.blue>16)throw Error('号码异常')
}
function continuous(older,newer){
  const sameYear=older.issue.slice(0,4)===newer.issue.slice(0,4)
  return newer.date>older.date&&(sameYear?+older.issue+1===+newer.issue:
    newer.issue===String(+older.issue.slice(0,4)+1)+'001'&&Date.parse(newer.date)-Date.parse(older.date)<=3*86400000)
}
function validateSequence(rows,now){
  const today=beijing(now).slice(0,10)
  if(!Array.isArray(rows)||!rows.length)throw Error('空数据')
  for(const [i,d] of rows.entries()){
    numbers(d,today)
    if(i&&!continuous(d,rows[i-1]))throw Error('期号不连续')
  }
  return rows
}
export function validateArchive(rows,now=Date.now()){
  validateSequence(rows,now)
  for(const d of rows){
    if(d.provisional||!Number.isSafeInteger(d.pool)||d.pool<0||
      !Array.isArray(d.prizes)||d.prizes.length!==6||
      !d.prizes.every((p,i)=>i<2?p===null||Number.isSafeInteger(p)&&p>0:p===[3000,200,10,5][i-2])||
      ![d.bonus2,d.bonus6].every(p=>p==null||Number.isSafeInteger(p)&&p>0)||
      (d.special!==null&&typeof d.special!=='boolean')||
      typeof d.link!=='string'||!(d.source==='sx'&&d.link==='https://www.sxfc.gov.cn/cz/ssq/')&&!/^https:\/\/www\.cwl\.gov\.cn\/c\/\d{4}\/\d\d\/\d\d\/\d+\.shtml$/.test(d.link))
      throw Error('公告数据异常')
  }
  return rows
}
export function parseFeed(json,now=Date.now()){
  if(String(json?.code)!=='1'||!Array.isArray(json.data)||json.data.length>500)throw Error('缺少开奖数据')
  const rows=json.data.map(d=>({
    issue:d.issue,date:d.draw_date,reds:d.red,blue:d.blue,provisional:true,
    pool:null,special:null,prizes:null,bonus2:null,bonus6:null,link:sourceURL
  }))
  return validateSequence(rows.reverse(),now)
}
function agrees(a,b){
  return a.date===b.date && a.blue===b.blue && a.reds.every((r,i)=>r===b.reds[i])
}
// Results are newest first. Never erase a newer row after a stale CDN response.
// Only the full CWL archive can settle the amounts of a provisional draw.
export function mergeDraws(current,archive,feed){
  const existing=new Map(current.map(d=>[d.issue,d]))
  const latestComplete=current.find(d=>!d.provisional)
  let conflict=false
  if(archive?.length && (!latestComplete || archive[0].issue>=latestComplete.issue)){
    const overlap=archive.filter(d=>existing.has(d.issue))
    if(latestComplete&&!overlap.some(d=>d.issue===latestComplete.issue))throw Error('公告断档')
    for(const d of overlap){
      if(!agrees(d,existing.get(d.issue))){
        if(!existing.get(d.issue).provisional)throw Error('历史公告不一致')
        conflict=true
      }
    }
    for(const d of archive) existing.set(d.issue,d)
  }
  const base=[...existing.values()].sort((a,b)=>+b.issue- +a.issue)
  if(!base.length)throw Error('缺少已核实的历史公告')
  if(!feed?.length)return {rows:base,conflict,matched:false}
  const overlapping=feed.filter(d=>existing.has(d.issue))
  if(overlapping.some(d=>!agrees(d,existing.get(d.issue))))return {rows:base,conflict:true,matched:false}
  // A batch of new results must include the previous result for cross-checking.
  if(feed[0].issue>base[0].issue&&!overlapping.length)return {rows:base,conflict:true,matched:false}
  const fresh=feed.filter(d=>d.issue>base[0].issue)
  return {rows:fresh.concat(base),conflict,matched:!conflict&&feed[0].issue>=base[0].issue}
}
async function get(url,ms){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),ms)
  try{
    const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal,referrerPolicy:'no-referrer'})
    if(!response.ok)throw Error('开奖数据暂不可用')
    return await response.json()
  }finally{clearTimeout(timer)}
}
export const readArchive = async () => validateArchive(await get('./draws.json?t='+Date.now(),10000))
export const readFeed = async () => parseFeed(await get(feedURL,7500))

export async function checkSources(current,initial=false){
  const [a,f]=await Promise.allSettled([initial?Promise.resolve(current):readArchive(),readFeed()])
  const archive=a.value, feed=f.value
  const result=mergeDraws(current,archive,feed)
  const published=result.rows.find(d=>!d.provisional)
  const now=Date.now()
  const messages=[]
  if(result.conflict)messages.push('来源不一致，请核对中国福彩网公告')
  else if(result.matched)messages.push('上海福彩已核对至 '+result.rows[0].issue+' 期')
  else if(feed)messages.push('上海福彩数据较早，已保留较新记录')
  else messages.push('上海福彩暂时无法核对，显示已收录数据')
  if(!archive||archive[0].issue<published.issue)messages.push('公告同步暂不可用')
  if(result.rows[0].provisional)messages.push('奖金待确认，完整公告至 '+published.issue+' 期')
  if(published.source==='sx')messages.push('基本奖来自陕西福彩'+(published.promotionsPending?'，额外派奖待核实':''))
  if(waitingForDraw(result.rows[0],now))messages.push('按常规日历正在等新一期，休市除外')
  return {...result,warning:messages.length>1||!result.matched,summary:messages.join(' · '),at:now}
}
