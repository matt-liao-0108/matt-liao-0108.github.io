import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {decide,makeTickets,replayTerm} from '../lib/term.mjs'
import {buildFive,issueRandom} from '../lib/profit.mjs'
import {format} from '../lib/picks.mjs'

const read=file=>JSON.parse(readFileSync(new URL('../'+file+'.json',import.meta.url)))
const study=read('long-data')
const env=mode=>({study,policy:read('term-'+mode)})
const unique=env('unique'),repeat=env('repeat')
const draws=read('draws').concat(read('earlier')).filter(d=>d.issue<=study.last)

test('两套策略的 8,432 行状态索引完整，五注互异时不生成重复票',()=>{
  for(const {policy} of [unique,repeat]){
    assert.equal(study.catalog,policy.catalog)
    for(const matrix of policy.table){
      assert.equal(matrix.length,study.max+1)
      for(const row of matrix.slice(1)){
        let end=0
        for(const encoded of row){
          assert((encoded>>8)>end)
          end=encoded>>8
          const choice=study.layouts[encoded%256]
          assert(choice)
          if(policy.mode==='unique')assert.equal(choice.size,5)
        }
        assert.equal(end,study.max*2+1)
      }
    }
  }
  for(const t of study.layouts){
    const five=makeTickets(t,issueRandom('2026151'))
    assert.equal(five.length,5)
    assert.equal(new Set(five.map(format)).size,t.size)
    for(const row of five) {
      assert(row.blue>=1&&row.blue<=16)
      assert(row.reds.length===6&&row.reds.every((v,i)=>v>=1&&v<=33&&(i===0||v>row.reds[i-1])))
    }
    if(['sameRed','cross','dense','spread','plain32','triple','single','same'].includes(t.id)){
      assert.deepEqual(five,buildFive(false,issueRandom('2026151'),t.id))
    }
  }
})
test('整段累计必须严格超过成本，期数、累计奖金与奖制缺失时不能生成',()=>{
  assert.equal(decide(unique,150,149,1501,false),null)
  assert.equal(decide(unique,150,149,1500,false).id,'spread')
  for(const args of [[150,150,0,true],[150,0,1,true],[450,1,-1,true],[450,1,0.4,true],[450,1,0,null],[222,1,0,false]]){
    assert.throws(()=>decide(unique,...args))
  }
})
test('各期限排序、动态回放与起始方案一致，固定样本可复算',()=>{
  for(const e of [unique,repeat])for(const [num,t] of Object.entries(study.terms)){
    const n=+num,mode=e.policy.mode
    const stat=t[mode]
    const eligible=Object.values(t.fixed).filter(r=>r[mode==='unique'?4:3]!=null)
    assert.equal(eligible.length,mode==='unique'?90:155)
    assert.equal(Math.max(...eligible.map(r=>r[0])),t.fixed[stat.best][0])
    assert(stat.p>t.fixed[stat.best][0])
    assert(Math.abs(stat.p+stat.e+stat.loss-1)<1e-12&&stat.med<0)
    const r=replayTerm(e,draws,n)
    assert.equal(r.rows[0].d.issue,t.first)
    assert.equal(r.rows[0].layout,stat.start)
    assert.equal(r.rows.at(-1).d.issue,study.last)
    assert.equal(r.rows.reduce((a,v)=>a+v.group.amount-10,0),r.net)
    if(mode==='unique'&&n===2108)assert.deepEqual([r.wins,r.amount,r.net],[750,4555,-16525])
  }
})
test('更新开奖不会引入报告截止日后的数据，也不会把当期号码用于选号',()=>{
  const updated=[{...draws[0],issue:'2026151',date:'2026-12-31',blue:16},...draws]
  const now=replayTerm(unique,updated,150)
  const frozen=replayTerm(unique,updated.filter(d=>d.issue<=study.last),150)
  const altered=replayTerm(unique,[{...updated[0],blue:11},...draws],150)
  assert.equal(now.rows.at(-1).d.issue,'2026151')
  assert.equal(frozen.rows.at(-1).d.issue,study.last)
  assert.deepEqual(frozen,replayTerm(unique,draws,150))
  assert.deepEqual(now.rows.at(-1).group.tickets,altered.rows.at(-1).group.tickets)
})
