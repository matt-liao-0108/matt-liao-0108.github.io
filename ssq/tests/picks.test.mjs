import test from 'node:test'
import assert from 'node:assert/strict'
import {format,parseTickets,stats,generate} from '../lib/picks.mjs'
const draws = parseTickets('01 02 03 04 05 06 + 01\n3,4,5,6,7,8,16\n08 02 10 12 13 14 + 16')
test('单式多注、中英文标点、越界及重复校验',()=>{
 assert.equal(format(draws[2]),'02 08 10 12 13 14 + 16')
 assert.deepEqual(parseTickets('1，2，3，4，5，6＋01')[0],draws[0])
 for(const s of ['','01 02 02 04 05 06 07','1 2 3 4 5 6 + 17','1 2 3 4 5 6 00','1 2 3 4 5 34 1','1 2 3 + 4 5 6 7','1 2 3 4 5 6 -7']) assert.throws(()=>parseTickets(s))
})
test('统计窗口的频次和连续遗漏',()=>{
 assert.deepEqual(stats(draws)[7],{n:8,count:2,gap:1})
 assert.equal(stats(draws,true)[15].gap,1)
 assert.equal(stats(draws)[30].gap,3)
})
test('组合合法且不重复',()=>{
 for(const method of ['mix','gap','freq','random']){
  const result=generate(draws,method,10)
  assert.equal(new Set(result.map(format)).size,10)
  assert.deepEqual(parseTickets(result.map(format).join('\n')),result)
 }
})
