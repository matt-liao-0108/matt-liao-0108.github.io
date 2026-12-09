"""Local dashboard for the ChiNext / CSI Dividend Total Return ratio."""
import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
import json
from math import log
from statistics import mean, pstdev
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

CSI = 'https://www.csindex.com.cn/csindex-home/perf/index-perf'
QQ = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get'
QUOTES = 'https://qt.gtimg.cn/q=sz399006,sh000922'
TZ = ZoneInfo('Asia/Shanghai')
WINDOW = 1250


def fetch(url, encoding='utf-8'):
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.csindex.com.cn/'})
    with urlopen(request, timeout=9) as response:
        return response.read().decode(encoding)


def history(today, cached=None):
    cut = date(today.year - 6, 1, 1)
    ranges = [(cut, today)]
    while ranges[0][0] > date(2010, 6, 1):
        first = ranges[0][0]
        ranges.insert(0, (max(date(2010, 6, 1), date(first.year - 7, 1, 1)), first - timedelta(days=1)))
    if cached:
        first = date.fromisoformat(cached[-1][0])
        if (today - first).days < 90:
            ranges = [(first, today)]
    size = 80 if cached and (today - ranges[0][0]).days < 90 else 2000
    urls = [f'{QQ}?_var=x&param=sz399006,day,{first},{last},{size},qfq' for first, last in ranges]
    with ThreadPoolExecutor() as pool:
        requests = [pool.submit(fetch, url) for url in urls]
        dividend = [pool.submit(fetch, f'{CSI}?indexCode=H00922&startDate={first:%Y%m%d}&endDate={last:%Y%m%d}')
                    for first, last in ranges]
        growth = {}
        for request in requests:
            rows = json.loads(request.result().split('=', 1)[-1])['data']['sz399006']['day']
            growth.update({row[0]: float(row[2]) for row in rows})
        red = [row for job in dividend for row in json.loads(job.result())['data']]
    red = {datetime.strptime(row['tradeDate'], '%Y%m%d').date().isoformat(): float(row['close'])
           for row in red if row.get('close')}
    merged = {day: (g, r) for day, g, r in (cached or [])}
    merged.update({day: (growth[day], red[day]) for day in growth.keys() & red.keys()})
    dates = sorted(merged)
    if len(dates) <= WINDOW:
        raise ValueError('共同交易日不足 1251 天')
    return [(day, *merged[day]) for day in dates]


def phase_returns(rows, changes):
    """Apply a month-end signal to returns starting with the next session."""
    switches = {decision['date']: decision['weight'] for decision in changes}
    start, old_growth, old_red = rows[0]
    weight, total, stage = 0, 1., 1.
    phases, equity = [], {start: total}
    for day, growth, red in rows[1:]:
        daily = (weight / 100) * (growth / old_growth) + (1 - weight / 100) * (red / old_red)
        total *= daily
        stage *= daily
        equity[day] = total
        if day in switches:
            phases.append({'start': start, 'end': day, 'weight': weight, 'return': stage - 1, 'open': False})
            start, stage, weight = day, 1., switches[day]
        old_growth, old_red = growth, red
    phases.append({'start': start, 'end': rows[-1][0], 'weight': weight, 'return': stage - 1, 'open': True})
    return phases, equity


def score(ratio, window):
    sd = pstdev(window)
    if sd == 0:
        raise ValueError('历史标准差为零')
    return (log(ratio) - mean(window)) / sd


def rebalance(z, weight):
    if z <= -1.5:
        return 100, '创业板目标 100%'
    if z <= -1:
        return max(weight, 50), '创业板至少 50%'
    if z >= 1.5:
        return 0, '创业板目标 0%'
    if z >= 1:
        return min(weight, 50), '创业板至多 50%'
    return weight, '维持仓位'


def confirmed_month_end(day, following):
    if following is not None:
        return following[:7] != day[:7]
    last = date.fromisoformat(day)
    target = last.replace(day=calendar.monthrange(last.year, last.month)[1])
    while target.weekday() >= 5:
        target -= timedelta(days=1)
    # A published close on the final weekday is sufficient even without a following observation.
    return last == target


def calculate(rows):
    logs = [log(growth / red) for _, growth, red in rows]
    weight, decisions, points = 0, [], []
    for i in range(WINDOW, len(rows)):
        day, growth, red = rows[i]
        ratio = growth / red
        z = score(ratio, logs[i-WINDOW:i])
        points.append({'date': day, 'ratio': ratio, 'z': z, 'growth': growth, 'dividend': red})
        following = rows[i+1][0] if i + 1 < len(rows) else None
        if confirmed_month_end(day, following):
            next_weight, rule = rebalance(z, weight)
            decisions.append({'date': day, 'z': z, 'from': weight, 'weight': next_weight, 'rule': rule})
            weight = next_weight
    official = points[-1]
    changes = [d for d in decisions if d['weight'] != d['from']]
    phases, equity = phase_returns(rows, changes)
    for point in points:
        point['equity'] = equity[point['date']]
    monthly = {p['date'][:7]: p for p in points}
    annual = {p['date'][:4]: p for p in points}
    return {'official': official, 'weight': weight,
            'latest_month': decisions[-1] if decisions else None,
            'changes': changes[-8:], 'phases': phases,
            'points': points[-252:], 'monthly': list(monthly.values()), 'annual': list(annual.values()),
            'observations': len(rows), 'first_date': rows[0][0],
            'simulation_closes': rows, 'allocation_changes': changes}

