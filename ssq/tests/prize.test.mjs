import test from 'node:test'
import assert from 'node:assert/strict'
import { checkPrize } from '../lib/prize.mjs'

const draw = {
  issue: '2026014', reds: [1, 2, 3, 4, 5, 6], blue: 1,
  prizes: [5_882_352, 128_730, null, null, null, null], special: true
}

function ticket(redHits, blueHit) {
  const reds = draw.reds.map(n => n <= redHits ? n : n + 10).reverse()
  return { reds, blue: blueHit ? 1 : 16 }
}

test('覆盖全部 14 种红蓝球命中组合及两种特别规定状态，奖级互斥', () => {
  const labels = ['未中奖', '一等奖', '二等奖', '三等奖', '四等奖', '五等奖', '六等奖', '福运奖']
  const amounts = [0, 5_882_352, 128_730, 3000, 200, 10, 5, 5]
  for (const special of [false, true]) {
    // 合成的测试号码，分别按现行普通和特别规定核对。
    const example = { ...draw, special, issue: special ? '2026014' : '2026076' }
    for (const blueHit of [false, true]) {
      const levels = blueHit ? [6, 6, 6, 5, 4, 3, 1] : [0, 0, 0, special ? 7 : 0, 5, 4, 2]
      levels.forEach((level, redHits) => {
        assert.deepEqual(checkPrize(ticket(redHits, blueHit), example), {
          redHits, blueHit, level, label: labels[level], amount: amounts[level], note: ''
        })
      })
    }
  }
})

test('新规则生效前不计算福运奖，特别规定缺失时不误报', () => {
  const three = ticket(3, false)
  assert.equal(checkPrize(three, { ...draw, issue: '2026013' }).amount, 0)
  assert.equal(checkPrize(three, { ...draw, issue: '2026013', special: null }).amount, 0)
  const uncertain = { ...draw, special: null }
  const pending = checkPrize(three, uncertain)
  assert.equal(pending.amount, null)
  assert.match(pending.label, /待核实/)
  assert.equal(checkPrize(ticket(3, true), uncertain).amount, 10)
})

test('尊重本期单注公告金额，浮动奖金额缺失或空开时不估算', () => {
  for (const blueHit of [true, false]) {
    for (const prizes of [undefined, [0, 0], [null, null]]) {
      const result = checkPrize(ticket(6, blueHit), { ...draw, prizes })
      assert.equal(result.level, blueHit ? 1 : 2)
      assert.equal(result.amount, null)
      assert.match(result.note, /官方/)
    }
  }
  assert.equal(checkPrize(ticket(5, true), { ...draw, prizes: [null, null, 2900] }).amount, 2900)
})

test('不接受重复红球、数量异常、非整数、越界或缺失号码', () => {
  for (const reds of [[1, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6, 7],
    [0, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 34], [1, 2, 3, 4, 5, 5.5], [1, 2, 3, 4, 5, ,]]) {
    assert.throws(() => checkPrize({ reds, blue: 16 }, draw), /红球/)
  }
  for (const blue of [0, 17, 1.1, null, '5']) {
    assert.throws(() => checkPrize(ticket(6, true), { ...draw, blue }), /蓝球/)
  }
  assert.throws(() => checkPrize(null, draw), /红球/)
  assert.equal(checkPrize({ reds: [1, 2, 3, 4, 5, 33], blue: 1 }, draw).redHits, 5)
})
