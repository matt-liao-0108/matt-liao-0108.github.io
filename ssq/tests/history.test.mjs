import test from 'node:test'
import assert from 'node:assert/strict'
import { initHistory, mergeRecords, nextIssue, parseBackup, summarize } from '../lib/history.mjs'

const draw = {issue:'2026150', date:'2026-12-29', reds:[5,7,15,18,27,32], blue:3,
  prizes:[7791586,100935,3000,200,10,5], special:false, bonus6:5}
const ticket = {issue:draw.issue, reds:[1,2,3,4,5,6], blue:3, multiple:4, source:'冷热搭配 · 近 100 期'}
const backup = records=>JSON.stringify({format:'ssq.purchases.v1',records})
const add = fields=>({...ticket,...fields})

test('下一期按二、四、日递增，年末按开奖日跨年',()=>{
  assert.equal(nextIssue(draw),'2026151')
  assert.equal(nextIssue({date:'2026-12-31',issue:'2026151'}),'2027001')
  assert.equal(nextIssue({date:'2025-12-30',issue:'2025151'}),'2026001')
})

test('已开奖、待开奖、历史数据缺失分开，倍数只影响金额，翻番奖不自动计入',()=>{
  const records=[ticket,add({blue:6,multiple:1}),add({issue:'2026151'}),add({issue:'2024100'})]
  const s=summarize(records,[draw])
  assert.equal(s.items[0].row.issue,'2026151')
  assert.equal(s.waiting,1)
  assert.equal(s.missing,1)
  assert.equal(s.done,2)
  assert.equal(s.total,26)
  assert.equal(s.cost,10)
  assert.equal(s.waitingCost,8)
  assert.equal(s.prize,20)
  assert.equal(s.net,10)
  assert.equal(s.wins,1)
  assert.equal(s.rate,.5)
  const updated=summarize(records,[{...draw,issue:'2026151'},draw])
  assert.equal(updated.done,3)
  assert.equal(updated.net,22)
  assert.equal(updated.rate,2/3)
  assert.equal(summarize([records[2]],[draw]).rate,null)
})

test('福运奖、待确认和浮动奖缺失时正确统计',()=>{
  const three=add({reds:[1,2,4,5,7,15],blue:1})
  assert.equal(summarize([three],[draw]).prize,0)
  assert.equal(summarize([three],[{...draw,special:true}]).prize,20)
  const unknown=summarize([three],[{...draw,special:null}])
  assert.equal(unknown.net,null)
  assert.equal(unknown.rate,null)
  const noValue=summarize([add({reds:draw.reds})],[{...draw,prizes:[]}])
  assert.equal(noValue.rate,1)
  assert.equal(noValue.prize,null)
  assert.equal(noValue.net,null)
})

test('同一期号码去重，保留原记录，允许不同期，导入不覆盖',()=>{
  const records=parseBackup(backup([add({reds:[6,5,4,3,2,1],multiple:7}),add({issue:'2027001'}),add({issue:'2027001'})]))
  const merged=mergeRecords([ticket],records)
  assert.equal(merged.added,1)
  assert.equal(merged.skipped,2)
  assert.equal(merged.records[1].multiple,4)
  assert.deepEqual(parseBackup(backup(merged.records)),merged.records)
  assert.equal(mergeRecords(merged.records,records).added,0)
})

test('备份仅允许合法单式及期号，拒绝注入或损坏数据，忽略伪造的兑奖结果',()=>{
  for(const bad of [{reds:[1,1,3,4,5,6]},{reds:[1,2,3,4,5,34]},{blue:17},{blue:'3'},
    {issue:'2026000'},{issue:'20270001'},{issue:'2026158'},{issue:'"hidden'},
    {source:'<img onerror="x">'},{source:42},{multiple:0},{multiple:100},{multiple:1.25}])
    assert.throws(()=>parseBackup(backup([ticket,add(bad)])))
  assert.throws(()=>parseBackup('{'))
  assert.throws(()=>parseBackup('{"records":[]}'))
  assert.deepEqual(parseBackup(backup([add({prize:99999,status:'done',link:'bad'})])),[ticket])
})

import { referencePick } from '../lib/picks.mjs'
test('首页参考号固定且只依赖目标期之前最近 50 期',()=>{
  const past=Array.from({length:50},(_,i)=>({...draw,issue:String(2026150-i)}))
  const t=referencePick(past,'2026151')
  assert.deepEqual(referencePick([{...draw,issue:'2026151'},...past,{...draw,issue:'2026001'}],'2026151'),t)
  assert.equal(new Set(t.reds).size,6)
  assert.ok(t.blue>=1&&t.blue<=16)
  assert.throws(()=>referencePick(past.slice(1),'2026151'),/50/)
})

import {replay,replayStats} from '../lib/replay.mjs'
import {readFileSync} from 'node:fs'
test('固定规则前 2058 期回放，红球、蓝球及奖级逐注核对',()=>{
  const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url)))
  const draws=[...read('draws.json'),...read('earlier.json')].filter(x=>x.issue<='2026150')
  const rows=replay(draws)
  assert.equal(rows.length,2058)
  assert.deepEqual(replayStats(rows),{reds:[565,893,490,100,10,0,0],blue:124,wins:134})
  for(const r of rows){
    const red=r.ticket.reds.filter(n=>r.draw.reds.includes(n)).length
    const blue=r.ticket.blue===r.draw.blue
    assert.equal(red,r.redHits)
    assert.equal(blue,r.blueHit)
    assert.equal(!!r.level,blue||red>=4||(red===3&&r.draw.special))
  }
})

import {spreadFive} from '../lib/picks.mjs'
test('分散模式覆盖 30 个红球、5 个蓝球，且每注均合法',()=>{
  for(let i=0;i<100;i++){
    const rows=spreadFive()
    assert.equal(rows.length,5)
    assert.equal(new Set(rows.flatMap(t=>t.reds)).size,30)
    assert.equal(new Set(rows.map(t=>t.blue)).size,5)
    for(const t of rows){
      assert.equal(t.reds.length,6)
      assert.ok(t.reds.every((n,j)=>n>=1&&n<=33&&(!j||n>t.reds[j-1])))
      assert.ok(t.blue>=1&&t.blue<=16)
    }
  }
})

import {generate} from '../lib/picks.mjs'
test('近期加权、幸运尾数及原生成方法，生成合法且整注不重复',()=>{
  const draws=JSON.parse(readFileSync(new URL('../draws.json',import.meta.url))).slice(0,200)
  for(const m of ['decay','lucky','mix','random','freq','gap']){
    const batch=generate(draws,m,10)
    assert.equal(new Set(batch.map(t=>JSON.stringify(t))).size,10)
    for(const t of batch){
      assert.equal(new Set(t.reds).size,6)
      assert.ok(t.blue>=1&&t.blue<=16)
    }
  }
})

// 每注的红球均未命中。调整命中蓝球的注数，分别得到 0、5、10、15 元。
const fiveOf=(issue,n)=>Array.from({length:5},(_,i)=>add({
  issue,reds:[1,2,3,4,6,8+i],blue:i<n?draw.blue:16,multiple:1,source:i===0?'首页参考':'手动补录'
}))
const atIssue=issue=>({...draw,issue})

test('同一期跨来源汇总，净额严格大于零才盈利，只有恰好 5 注单倍纳入对照',()=>{
  const records=[
    ...fiveOf('2026150',3),...fiveOf('2026149',2),...fiveOf('2026148',1),
    add({issue:'2026147',multiple:5}), // 1 注 5 倍，投入也为 10 元
    ...fiveOf('2026146',0).map((r,i)=>i===0?{...r,multiple:2}:r), // 5 注，非全部单倍
    ...fiveOf('2026145',0),add({issue:'2026145',multiple:1,blue:12}) // 整期第 6 注
  ]
  const s=summarize(records,['2026150','2026149','2026148','2026147','2026146','2026145'].map(atIssue))
  assert.deepEqual(s.issues.get('2026150'),{n:5,cost:10,prize:15,net:5,status:'profit'})
  assert.equal(s.issues.get('2026149').status,'even')
  assert.equal(s.issues.get('2026148').net,-5)
  assert.deepEqual(s.fiveSingles,{settled:3,profit:1,even:1,loss:1,rate:1/3,
    net:0,waiting:0,missing:0,unknown:0})
  assert.deepEqual(s.overall,{settled:6,profit:2,even:1,loss:3,rate:2/6,
    net:-9,waiting:0,missing:0,unknown:0})
})

test('单注金额未知时整期待核实，未开奖与未收录分别列出，不进入分母',()=>{
  const pending=fiveOf('2026151',3)
  const unverified=fiveOf('2026149',4)
  unverified[4].reds=draw.reds
  const records=[...pending,...unverified,...fiveOf('2024100',0)]
  const draws=[draw,{...atIssue('2026149'),prizes:[]}]
  const s=summarize(records,draws)
  assert.deepEqual(s.fiveSingles,{settled:0,profit:0,even:0,loss:0,rate:null,
    net:null,waiting:1,missing:1,unknown:1})
  assert.equal(s.issues.get('2026149').prize,null)
  assert.equal(s.issues.get('2026149').status,'unknown')
  const updated=summarize(records,[atIssue('2026151'),...draws])
  assert.equal(updated.overall.rate,1)
  assert.equal(updated.fiveSingles.net,5)
  assert.equal(updated.fiveSingles.waiting,0)
  assert.equal(updated.fiveSingles.unknown,1)
  assert.equal(updated.net,null)
  assert.equal(summarize([],draws).overall.rate,null)
})

test('同一期跨页和仅筛选中奖号码时，行头始终显示整期净额',t=>{
  const records=Array.from({length:26},(_,i)=>add({
    reds:[1,2,3,4,6,7+i],blue:i===0?draw.blue:16,multiple:1
  }))
  const fake={document:{getElementById:()=>({})},localStorage:{getItem:()=>backup(records)}}
  for(const [name,value] of Object.entries(fake)){
    const original=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{value,configurable:true})
    t.after(()=>original?Object.defineProperty(globalThis,name,original):delete globalThis[name])
  }
  const root={querySelector:()=>({scrollIntoView(){}})}
  const click=dataset=>root.onclick({target:{closest:()=>({dataset})}})
  initHistory({root,draws:[draw],icon:()=>''}).render()
  const header=/整期 26 注 · 投入 ¥52 · 奖金 ¥5 · 亏损（净额 −¥47）/
  assert.match(root.innerHTML,header)
  assert.match(root.innerHTML,/1 \/ 2/)
  click({hr:'next'})
  assert.match(root.innerHTML,/2 \/ 2/)
  assert.match(root.innerHTML,header)
  click({filter:'won'})
  assert.equal(root.innerHTML.match(/class="hr-line"/g).length,1)
  assert.match(root.innerHTML,header)
  assert.match(root.innerHTML,/盈利 0 期 · 回本 0 期 · 亏损 1 期/)
})
