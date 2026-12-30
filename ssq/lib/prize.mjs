// 中国福利彩票双色球游戏规则第 16–19、24、28、29 条
// https://www.zhcw.com/c/2026-01-29/557266.shtml
const labels = ['未中奖', '一等奖', '二等奖', '三等奖', '四等奖', '五等奖', '六等奖', '福运奖']
const amounts = [0, null, null, 3000, 200, 10, 5, 5]

// 按红球命中数 0 至 6 排列，只兑最高奖级。3+0 的福运奖另行判断。
const withoutBlue = [0, 0, 0, 0, 5, 4, 2]
const withBlue = [6, 6, 6, 5, 4, 3, 1]

function validateNumbers(numbers, label) {
  const { reds, blue } = numbers ?? {}
  if (!Array.isArray(reds) || reds.length !== 6 || new Set(reds).size !== 6 ||
      !Array.from(reds).every(n => Number.isInteger(n) && n >= 1 && n <= 33)) {
    throw new RangeError(label + '需包含 6 个不重复的红球，范围为 01–33')
  }
  if (!Number.isInteger(blue) || blue < 1 || blue > 16) {
    throw new RangeError(label + '需包含 1 个蓝球，范围为 01–16')
  }
}

/** 核对单式一注，金额为税前人民币，不含额外派奖。null 表示需要核对公告。 */
export function checkPrize(ticket, draw) {
  validateNumbers(ticket, '所选号码')
  validateNumbers(draw, '开奖号码')
  const redHits = ticket.reds.filter(n => draw.reds.includes(n)).length
  const blueHit = ticket.blue === draw.blue
  let level = (blueHit ? withBlue : withoutBlue)[redHits]

  if (draw.provisional) {
    return {redHits, blueHit, level: 0, label: '奖金待确认', amount: null,
      note: '上海福彩已公布号码。待中国福彩完整公告同步后再核算奖金。'}
  }
  // 特别规定的启停取决于此前奖池变化，由当期公告确定，不能仅看当期余额。
  const beforeRule = /^20\d{5}$/.test(draw.issue) && Number(draw.issue) < 2026014
  if (!blueHit && redHits === 3 && !beforeRule) {
    if (typeof draw.special !== 'boolean') {
      return {
        redHits, blueHit, level: 0, label: '福运奖待核实', amount: null,
        note: '暂缺本期福运奖信息，请核对官方开奖公告。若本期执行特别规定，此注中 5 元。'
      }
    }
    if (draw.special) level = 7
  }

  // 以当期公布的单注金额为准。浮动奖缺失或空开时不可用封顶金额代替。
  const published = level >= 1 && level <= 6 ? draw.prizes?.[level - 1] : null
  const amount = Number.isSafeInteger(published) && published > 0 ? published : amounts[level]
  const note = amount === null ? '本期浮动奖单注金额待核实，请以官方开奖公告为准。' : ''
  return { redHits, blueHit, level, label: labels[level], amount, note }
}
