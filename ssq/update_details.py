"""Optional static announcement checks for the Shaanxi fallback."""
import re
import subprocess
from html import unescape

import update_sx

GD = 'https://www.gdfc.org.cn/lottery/ssq.html'
CWL = re.compile(update_sx.LINK, re.ASCII)
BASIC = [n + '等奖' for n in '一二三四五六']
EXTRA = {'二等奖特别奖', '六等奖翻番奖', '福运奖'}


def _fetch(url):
    if url != GD and not CWL.fullmatch(url):
        raise ValueError('Unexpected announcement URL')
    try:
        # No curl configuration or redirects. A challenge/error page is not a source.
        raw = subprocess.check_output([
            'curl', '-q', '-fsS', '--proto', '=https', '--max-time', '7',
            '--max-filesize', '1048576', '-A', 'Mozilla/5.0', '-w', '\n%{http_code}', url,
        ], timeout=9)
        body, _, status = raw.rpartition(b'\n')
        return body.decode('utf-8') if status == b'200' else ''
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return ''


def _rows(page):
    visible = re.sub(r'<!--.*?-->|<script\b[^>]*>.*?</script>', '', page, flags=re.I | re.S)
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', visible, re.I | re.S):
        cells = re.findall(r'<td\b[^>]*>(.*?)</td>', row, re.I | re.S)
        if cells:
            yield [unescape(re.sub('<[^>]*>', ' ', cell)).strip() for cell in cells], row


def _links(missing):
    links = {}
    for cells, row in _rows(_fetch(GD)):
        if len(cells) != 4 or cells[0] not in missing:
            continue
        issue, red, blue, _ = cells
        draw = missing[issue]
        numbers = red.split() + [blue]
        if len(numbers) != 7 or not all(re.fullmatch('[0-9]{2}', n) for n in numbers):
            continue
        if sorted(map(int, numbers[:6])) != draw['reds'] or int(blue) != draw['blue']:
            raise ValueError('Guangdong winning numbers disagree on ' + issue)
        urls = re.findall(r"""<a\s+href=["']([^"']+)["']""", row, re.I)
        if len(urls) == 1 and CWL.fullmatch(urls[0]):
            if issue in links and links[issue] != urls[0]:
                raise ValueError('Guangdong links disagree on ' + issue)
            links[issue] = urls[0]
    return links


def _grades(page):
    # Reject changed layouts, partial tables and unknown/duplicate prize labels.
    tables = re.findall(r'<table\b[^>]*>(.*?)</table>', page, re.I | re.S)
    if len(tables) != 1 or re.findall(r'<th>(.*?)</th>', tables[0], re.S) != [
            '奖级', '中奖注数（注）', '单注中奖金额（元）']:
        return {}
    grades = {}
    for cells, _ in _rows(tables[0]):
        label = cells[0]
        if (len(cells) != 3 or label in grades or label not in BASIC and label not in EXTRA
                or max(map(len, cells[1:])) > 20):
            return {}
        try:
            count, prize = map(update_sx.amount, cells[1:])
        except ValueError:
            return {}
        if bool(count) != bool(prize) or not prize and label in EXTRA:
            return {}
        grades[label] = prize or None
    return grades if all(g in grades for g in BASIC) else {}


def _verify(draw, page):
    # Read only the literal ball list. Never execute any script from the page.
    page = re.sub(r'<!--.*?-->', '', page, flags=re.S)
    issue = re.search(r'双色球”第([0-9]{7})期开奖公告', page)
    date = re.search(r'开奖日期：\s*([0-9]{4}-[0-9]{2}-[0-9]{2})', page)
    pool = re.search(r'下期一等奖奖池累计金额：\s*([0-9,]{1,20})元', page)
    balls = re.search(r'var\s+khHq\s*=\s*\[((?:\s*"[0-9]{2}"\s*,){5}\s*"[0-9]{2}"\s*,?)'
                      r'\s*\];\s*var\s+khLq\s*=\s*"([0-9]{2})"\s*;', page)
    grades = _grades(page)
    if not (issue and date and pool and balls and grades):
        return draw
    try:
        amount = update_sx.amount(pool[1])
    except ValueError:
        return draw
    parsed = dict(issue=issue[1], date=date[1], pool=amount,
                  reds=sorted(map(int, re.findall('[0-9]{2}', balls[1]))),
                  blue=int(balls[2]), prizes=[grades[g] for g in BASIC])
    bonus = dict(bonus2=grades.get('二等奖特别奖'), bonus6=grades.get('六等奖翻番奖'))
    if (not update_sx.compare(parsed, draw)
            or grades.get('福运奖') != (5 if draw['special'] else None)
            or any(draw.get(k) not in (None, v) for k, v in bonus.items())):
        raise ValueError('CWL announcement disagrees on ' + draw['issue'])
    if not any(bonus.values()):
        return draw  # Still no explanation for the extra provincial prize.
    return dict(draw, **bonus, promotionsPending=False)


def enrich(draws):
    """Never change basic results. Fetch one index if needed and at most two details."""
    result = list(draws)
    pending = [(i, d) for i, d in enumerate(result[:30]) if d.get('source') == 'sx']
    missing = {d['issue']: d for _, d in pending if d['link'] == update_sx.INDEX}
    links = _links(missing) if missing else {}
    budget = 2
    for i, draw in pending:
        if draw['issue'] in links:
            draw = dict(draw, link=links[draw['issue']])
        if budget and draw.get('promotionsPending') and CWL.fullmatch(draw['link']):
            budget -= 1
            draw = _verify(draw, _fetch(draw['link']))
        result[i] = draw
    return result
