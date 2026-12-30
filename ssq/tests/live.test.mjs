import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mergeDraws,parseFeed,validateArchive,waitingForDraw,localStamp,checkSources,feedURL} from '../lib/live.mjs'
import {checkPrize} from '../lib/prize.mjs?v=5'
import {summarize} from '../lib/history.mjs'
import {specialFor} from '../lib/profit.mjs'

const archive=JSON.parse(readFileSync(new URL('../draws.json',import.meta.url)))
const feedData=rows=>({code:1,data:rows.map(d=>({issue:d.issue,draw_date:d.date,red:d.reds,blue:d.blue})).reverse()})
const latest=archive[0]
const feed=parseFeed(feedData(archive.slice(0,50)))
test('开出号码后再补公告，不以待确认替代零元，不重复入库',()=>{
  const old=archive.slice(2)
  const quick=mergeDraws(old,old,feed)
  assert.equal(quick.rows.length,archive.length)
  assert.equal(quick.matched,true)
  assert.ok(quick.rows[0].provisional)
  assert.equal(quick.rows[0].pool,null)
  assert.equal(specialFor(String(+latest.issue+1),quick.rows[0]),null)
  const row={...latest,multiple:1}
  assert.equal(checkPrize(row,quick.rows[0]).redHits,6)
  assert.equal(checkPrize(row,quick.rows[0]).amount,null)
  assert.equal(summarize([row],quick.rows).overall.unknown,1)
  assert.deepEqual(mergeDraws(quick.rows,old,null).rows,quick.rows)
  const completed=mergeDraws(quick.rows,archive,feed)
  assert.deepEqual(completed.rows,archive)
  assert.equal(checkPrize(row,completed.rows[0]).amount,latest.prizes[0])
  assert(!completed.rows[0].provisional)
  assert.deepEqual(mergeDraws(archive,old,feed.slice(2)).rows,archive)
})
test('不同来源冲突、缺期、非法号码和外部链接均拦截',()=>{
  assert.equal(validateArchive(archive),archive)
  const changed={...feed[1],blue:feed[1].blue%16+1}
  const mismatch=mergeDraws(archive.slice(1),null,[feed[0],changed])
  assert(mismatch.conflict)
  assert.equal(mismatch.rows[0].issue,archive[1].issue)
  assert.equal(mergeDraws(archive.slice(1),null,feed.slice(0,1)).conflict,true)
  assert.throws(()=>parseFeed(feedData([latest,archive[2]])))
  assert.throws(()=>parseFeed(feedData([{...latest,reds:[1,2,3,4,4,6]}])))
  assert.throws(()=>parseFeed(feedData([{...latest,issue:'<script>'}])))
  assert.throws(()=>validateArchive([{...latest,link:'javascript:alert()'}]))
  assert.throws(()=>validateArchive([{...latest,date:'2999-12-31'}]))
  assert.throws(()=>parseFeed({code:0,data:[]}))
  assert.throws(()=>parseFeed(feedData([latest]),Date.parse(latest.date)-86400000))
  assert.equal(validateArchive([{...latest,source:'sx',link:'https://www.sxfc.gov.cn/cz/ssq/'}]).length,1)
})
test('用北京时间跨年判断等待期，不假造下一期',()=>{
  const d={date:'2026-12-29'}
  assert.equal(waitingForDraw(d,Date.parse('2026-12-31T13:29:00Z')),false)
  assert.equal(waitingForDraw(d,Date.parse('2026-12-31T13:30:00Z')),true)
  assert.equal(waitingForDraw({date:'2026-12-31'},Date.parse('2027-01-01T17:00Z')),false)
  assert.equal(localStamp(Date.parse('2026-12-31T17:01:02Z')),'01-01 01:01:02')
})
test('接口超时不影响个人记录，也不向公共接口发送记录和凭证',async t=>{
  let count=0
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    count++
    assert.equal(opts.credentials,'omit')
    assert.equal(opts.body,undefined)
    if(url===feedURL)throw Error('timeout')
    assert.match(url,/^\.\/draws\.json\?t=\d+$/)
    return Response.json(archive)
  })
  const degraded=await checkSources(archive.slice(1))
  assert(degraded.warning)
  assert.equal(degraded.rows[0].issue,latest.issue)
  assert.equal(count,2)
})
