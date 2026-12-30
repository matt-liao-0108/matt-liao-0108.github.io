"""Official provincial feed. Never treat the provider's generic 'fyj' key as a prize label."""
import json
import re
import subprocess

ENDPOINT = 'https://www.sxfc.gov.cn/chartstatic/json/kj_ssq.json'
INDEX = 'https://www.sxfc.gov.cn/cz/ssq/'
LINK = r'https://www\.cwl\.gov\.cn/c/\d{4}/\d\d/\d\d/\d+\.shtml'
FIELDS = ('issue', 'date', 'reds', 'blue', 'pool', 'prizes')


def read_records():
    content = subprocess.check_output([
        'curl', '-fsSL', '--proto', '=https', '--max-time', '18',
        '-A', 'Mozilla/5.0', ENDPOINT,
    ])
    return json.loads(content)['zjxq']


def amount(raw):
    if not re.fullmatch(r'[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+', str(raw)):
        raise ValueError('Invalid provincial amount')
    return int(str(raw).replace(',', ''))


def basic(row):
    grades = row['zjqkjd']
    if [str(d['jd']) for d in grades[:6]] != list('123456'):
        raise ValueError('Missing grades')
    prizes = [amount(g['jbtz']['dzjj']) or None for g in grades[:6]]
    if prizes[2:] != [3000, 200, 10, 5] or any(
            p is None and str(grades[i]['jbtz']['zjzs']) != '0' for i, p in enumerate(prizes)):
        raise ValueError('Incomplete prizes')
    link = row.get('detailUrl') or INDEX
    if link != INDEX and not re.fullmatch(LINK, link):
        raise ValueError('Unexpected provincial link')
    return dict(issue=row['qh'], date=row['kjsj'], reds=sorted(map(int, row['kjjgqq'].split())),
                blue=int(row['kjjghq']), pool=amount(row['jcje']), prizes=prizes, link=link)


def supplement(row, draw, previous):
    # Determine the rule only from the preceding published closing pool. Require
    # a matching 5 CNY supplement for every eligible issue. Other promotions
    # are not credited automatically when their names cannot be substantiated.
    if type(previous['special']) is not bool:
        raise ValueError('Missing previous rule status')
    special = draw['issue'] >= '2026014' and (
        previous['pool'] >= 1_500_000_000 or previous['special'] and previous['pool'] >= 300_000_000)
    extra = [amount(g['jbtz']['dzjj']) for g in row['zjqkjd'][6:]]
    if special:
        if 5 not in extra:
            raise ValueError('Missing 5 CNY grade for a special issue')
        extra.remove(5)
    return dict(draw, special=special, bonus2=None, bonus6=None,
                source='sx', promotionsPending=bool(extra))


def compare(a, b):
    return all(a[k] == b[k] for k in FIELDS)


def refresh(history, validate, records=None):
    records = read_records() if records is None else records
    if not history or not records or not isinstance(records, list):
        raise ValueError('Missing verified history or provincial feed')
    latest = history[0]['issue']
    known = {d['issue']: d for d in history}
    rows = [basic(r) for r in records]
    if rows[0]['issue'] < latest:
        raise ValueError('Provincial feed is behind the verified history')
    result = []
    prior = history[0]
    overlaps = 0
    for i, (row, draw) in enumerate(zip(records, rows)):
        if i and rows[i - 1]['issue'] <= draw['issue']:
            raise ValueError('Provincial issues out of order')
        if draw['issue'] <= latest:
            if draw['issue'] in known:
                if not compare(draw, known[draw['issue']]):
                    raise ValueError('Provincial source disagrees on ' + draw['issue'])
                overlaps += 1
    if not overlaps and rows[-1]['issue'] != str(int(latest[:4]) + 1) + '001':
        raise ValueError('No overlap with a known issue')
    for row, draw in reversed(list(zip(records, rows))):
        if draw['issue'] > latest:
            prior = supplement(row, draw, prior)
            result.append(prior)
    combined = result[::-1] + history
    validate(combined)
    print('Shaanxi welfare lottery verified', rows[0]['issue'], 'matched', overlaps, 'issues')
    return combined
