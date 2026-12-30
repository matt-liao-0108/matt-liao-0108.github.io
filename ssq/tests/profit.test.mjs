import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildFive,checkFive,issueRandom,plannedFive,playFive,specialFor,variants} from '../lib/profit.mjs'
import {format} from '../lib/picks.mjs'

const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url)))
const report=read('profit-data.json')
const draws=[...read('draws.json'),...read('earlier.json')].filter(d=>d.issue<='2026150')
const prior={issue:'2026150',pool:1_398_837_652,special:false}
test('特别规定仅用上期已知的奖池和状态判断，覆盖启停线、悬空数据和跨年',()=>{
  const rule=(pool,special)=>specialFor('2026151',{...prior,pool,special})
  assert.equal(specialFor('2026013',{pool:3e9}),false)
  assert.equal(specialFor('2026014',{issue:'2026013',pool:1.5e9,special:false}),true)
  assert.equal(rule(1_500_000_000,false),true)
  assert.equal(rule(1_499_999_999,false),false)
  assert.equal(rule(300_000_000,true),true)
  assert.equal(rule(299_999_999,true),false)
  assert.equal(rule(500_000_000,null),null)
  assert.equal(rule(null,false),null)
  assert.equal(specialFor('2026150',prior),null)
  assert.equal(specialFor('2026152',prior),null)
  assert.equal(specialFor('2027001',{issue:'2026151',pool:500_000_000,special:true}),true)
  assert.throws(()=>buildFive(null))
  assert.throws(()=>playFive({...prior,special:true},undefined))
  assert.throws(()=>buildFive(false,()=>0,'uniform'))
  assert.throws(()=>plannedFive('2026151',draws.slice(0,20),'adaptiveFreq'))
  assert.throws(()=>checkFive([]))
})
function validate(list,special){
  assert.equal(list.length,5)
  assert.equal(new Set(list.map(format)).size,5)
  for(const t of list) {
    assert.equal(t.reds.length,6)
    assert.ok(t.reds.every((n,i)=>Number.isInteger(n)&&n>=1&&n<=33&&(!i||n>t.reds[i-1])))
    assert.ok(Number.isInteger(t.blue)&&t.blue>=1&&t.blue<=16)
  }
  const reds=new Set(list.flatMap(t=>t.reds))
  assert.equal(reds.size,special?7:18)
  assert.equal(new Set(list.slice(0,3).map(t=>t.blue)).size,1)
  assert.equal(new Set(list.map(t=>t.blue)).size,special?3:2)
  assert.notEqual(list[0].blue,list[3].blue)
  if(special)assert.equal(new Set(list.map(t=>t.reds.join(','))).size,5)
  else {
    assert.equal(list[3].blue,list[4].blue)
    assert.deepEqual(list[0].reds,list[3].reds)
    assert.deepEqual(list[1].reds,list[4].reds)
  }
}
test('所有取号方式都保持五注互异，取号时看不到本期和未来开奖',()=>{
  for(const issue of ['2026014','2026075','2026076','2026150']){
    const i=draws.findIndex(d=>d.issue===issue),past=draws.slice(i+1)
    for(const option of Object.keys(variants)){
      const sample=plannedFive(issue,past,option)
      validate(sample,draws[i].special)
      assert.deepEqual(sample,plannedFive(issue,draws,option))
    }
  }
  for(let i=1;i<=100;i++)for(const s of [false,true])validate(buildFive(s,issueRandom(2026151,i)),s)
})
test('常规期主蓝即盈利，次蓝可能仅回本，空开奖不虚构金额',()=>{
  const list=plannedFive('2026151',[prior])
  const used=new Set(list.flatMap(t=>t.reds))
  const reds=Array.from({length:33},(_,i)=>i+1).filter(n=>!used.has(n)).slice(0,6)
  const check=(blue,rs=reds)=>checkFive(list,{reds:rs,blue,issue:'2026151',special:false})
  assert.equal(check(list[0].blue).amount,15)
  assert.equal(check(list[0].blue).outcome,'profit')
  assert.equal(check(list[3].blue).amount,10)
  assert.equal(check(list[3].blue).outcome,'even')
  const miss=Array.from({length:16},(_,i)=>i+1).find(n=>!list.some(t=>t.blue===n))
  assert.equal(check(miss).outcome,'loss')
  const top=check(list[0].blue,list[0].reds)
  assert.equal(top.amount,null)
  assert.equal(top.outcome,'profit')
})
test('网站回放与固定模拟轮逐项对账，含四种历史加权方案',()=>{
  assert.equal(draws.length,2108)
  assert.equal(draws.filter(d=>d.special).length,62)
  for(const [key,result] of Object.entries(report.full)){
    if(!(key in report.exact || key in variants))continue
    const bins=Array(9).fill(0)
    let streak=0
    for(let i=result.n-1;i>=0;i--){
      const d=draws[i]
      const r=key in report.exact?playFive(d,draws[i+1],key):
        checkFive(plannedFive(d.issue,draws.slice(i+1,i+201),key),d)
      bins[Math.min(5,Math.floor((r.amount??25)/5))]++
      if(r.amount===null)bins[7]++
      else bins[6]+=r.amount
      streak=r.outcome==='loss'?streak+1:0
      bins[8]=Math.max(bins[8],streak)
    }
    assert.deepEqual(bins,result.fixed,key)
  }
})
test('金额分桶与盈利率、理论穷举、短期卷积、历史汇总口径一致',()=>{
  const total=17_721_088
  assert.equal(report.rounds,20000)
  assert.equal(report.batches,(2108*10+1908*12)*20000)
  assert.equal(Object.keys(report.slices.same.rows).length,22)
  assert.equal(report.full.adaptive.positive,109)
  assert.equal(report.full.adaptive.medianNet,-16140)
  for(const [i,key] of ['normal','special'].entries()){
    const best=Math.max(...Object.values(report.shapes).map(x=>x[key]))
    assert.equal(best,[1394718,2313488][i])
    assert.equal(report.exact.adaptive[i].profit,best/total)
    for(const row of Object.values(report.exact)){
      const x=row[i]
      assert.ok(Math.abs(x.profit+x.zero+x.five+x.ten-1)<1e-12)
      assert.ok(Math.abs(x.fifteen+x.twenty+x.over20-x.profit)<1e-12)
    }
  }
  for(const [name,values] of Object.entries(report.horizon)){
    assert.equal(values.length,200)
    assert.ok(Math.abs(values[0][0]/100-report.exact[name][0].profit)<1e-10)
  }
  for(const part of Object.values(report.slices))for(const v of Object.values(part.rows)){
    assert.ok(Math.abs(v.rate+v.even+v.loss-1)<1e-12)
    assert.ok(v.zero<=v.loss)
  }
})
test('按历史奖制计算的整轮分布与独立模拟对照，排名随区间变化',()=>{
  for(const [scope,expected] of [['all','dense'],['common','single']]){
    const rows=Object.entries(report.distribution[scope])
    assert.equal(rows.length,10)
    assert.equal(rows.sort((a,b)=>b[1].profit-a[1].profit)[0][0],expected)
    for(const [id,v] of rows){
      const mc=report[scope==='all'?'full':'common'][id]
      assert.ok(Math.abs(v.profit+v.loss+v.even-1)<1e-10)
      assert.ok(Math.min(v.profit,v.loss,v.even)>=0)
      assert.ok(Math.abs(v.profit-mc.positive/mc.known)<5*Math.sqrt(v.profit*(1-v.profit)/mc.known))
      assert.ok(Math.abs(v.median_net-mc.medianNet)<100)
    }
  }
})
