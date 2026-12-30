"""Offline snapshots of the GD index and CWL draw announcement."""
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import update_details as details
import update_sx

URL = 'https://www.cwl.gov.cn/c/2026/12/15/676363.shtml'
DRAW = dict(issue='2026144', date='2026-12-15', reds=[10, 13, 27, 30, 31, 32], blue=8,
            pool=1316200893, prizes=[10000000, 452034, 3000, 200, 10, 5], special=False,
            source='sx', link=URL, bonus2=None, bonus6=None, promotionsPending=True)
GD = f'''<table><tr><td>2026144</td><td><div><span>10</span><span>13</span>
<span>27</span><span>30</span><span>31</span><span>32</span></div></td>
<td><span>08</span></td><td><a href="{URL}" target="_blank">公告详情</a></td></tr></table>'''
CWL = '''<script>var khHq = ["31","27","13","32","30","10",]; var khLq = "08";</script>
<div>中国福利彩票“双色球”第2026144期开奖公告</div><p>开奖日期：2026-12-15</p>
<table border="1"><tr><th>奖级</th><th>中奖注数（注）</th><th>单注中奖金额（元）</th></tr>
<tr><td class="space">一等奖</td><td>3</td><td>10000000</td></tr>
<tr><td>二等奖</td><td>60</td><td>452034</td></tr>
<tr><td>二等奖特别奖</td><td>29</td><td>689655</td></tr>
<tr><td>三等奖</td><td>881</td><td>3000</td></tr>
<tr><td>四等奖</td><td>54364</td><td>200</td></tr>
<tr><td>五等奖</td><td>1137827</td><td>10</td></tr>
<tr><td>六等奖</td><td>11770609</td><td>5</td></tr>
<tr><td>六等奖翻番奖</td><td>6852664</td><td>5</td></tr>
</table><div>下期一等奖奖池累计金额： 1,316,200,893元</div>'''


class DetailsTest(unittest.TestCase):
    def test_index_backfill_and_both_promotions(self):
        original = dict(DRAW, link=update_sx.INDEX)
        with patch.object(details, '_fetch', side_effect=[GD, CWL]) as read:
            result = details.enrich([original])
        self.assertEqual(read.call_args_list, [call(details.GD), call(URL)])
        self.assertEqual(result, [dict(DRAW, bonus2=689655, bonus6=5, promotionsPending=False)])
        self.assertEqual(original['link'], update_sx.INDEX)
        self.assertTrue(original['promotionsPending'])

    def test_limited_scope_and_network_budget(self):
        archive = dict(DRAW, source='cwl', link=update_sx.INDEX)
        known = dict(DRAW, promotionsPending=False)
        rows = [archive, known] * 15 + [dict(DRAW, link=update_sx.INDEX)]
        with patch.object(details, '_fetch') as read:
            self.assertEqual(details.enrich(rows), rows)
            read.assert_not_called()
        rows = [dict(DRAW, issue=str(2026144-i), link=URL.replace('676363', str(676363-i)))
                for i in range(3)]
        with patch.object(details, '_fetch', return_value='') as read:
            self.assertEqual(details.enrich(rows), rows)
            self.assertEqual(read.call_args_list, [call(r['link']) for r in rows[:2]])

    def test_bad_links_never_fetched(self):
        original = dict(DRAW, link=update_sx.INDEX)
        for bad in [URL.replace('https:', 'http:'), URL.replace('.cn/', '.cn.evil/'),
                    URL + '?redirect=1', URL + '/../../', URL.replace('676363', '６７６３６３')]:
            with self.subTest(bad=bad), patch.object(details, '_fetch', return_value=GD.replace(URL, bad)) as read:
                self.assertEqual(details.enrich([original]), [original])
                read.assert_called_once_with(details.GD)
            with self.assertRaises(ValueError):
                details._fetch(bad)

    def test_network_failure_and_redirect_are_optional(self):
        for error in [OSError(), subprocess.CalledProcessError(22, 'curl'),
                      subprocess.TimeoutExpired('curl', 9)]:
            with patch.object(subprocess, 'check_output', side_effect=error):
                self.assertEqual(details.enrich([DRAW]), [DRAW])
        with patch.object(subprocess, 'check_output', return_value=CWL.encode() + b'\n302') as curl:
            self.assertEqual(details.enrich([DRAW]), [DRAW])
            self.assertNotIn('-L', curl.call_args[0][0])

    def test_index_link_kept_on_incomplete_detail(self):
        original = dict(DRAW, link=update_sx.INDEX)
        for bad in ['', CWL.replace('单注中奖金额', '中奖总金额'), CWL.replace('三等奖', '其他'),
                    CWL.replace('二等奖特别奖', '特别奖'), CWL.replace('"31"', 'f()'),
                    CWL.replace('689655', '-10'), CWL.replace('六等奖翻番奖', '六等奖')]:
            with patch.object(details, '_fetch', side_effect=[GD, bad]):
                self.assertEqual(details.enrich([original]), [DRAW])

    def test_exact_grade_names_do_not_confuse_special_and_promotions(self):
        no_second = CWL.replace('<tr><td>二等奖特别奖</td><td>29</td><td>689655</td></tr>', '')
        with patch.object(details, '_fetch', return_value=no_second):
            self.assertEqual(details.enrich([DRAW]), [dict(DRAW, bonus6=5, promotionsPending=False)])
        special = dict(DRAW, special=True)
        with patch.object(details, '_fetch', return_value=no_second.replace('六等奖翻番奖', '福运奖')):
            self.assertEqual(details.enrich([special]), [special])

    def test_trusted_conflicts_raise(self):
        original = dict(DRAW, link=update_sx.INDEX)
        for bad in [GD.replace('>10<', '>11<'), GD.replace('>08<', '>09<')]:
            with patch.object(details, '_fetch', return_value=bad), self.assertRaises(ValueError):
                details.enrich([original])
        for field in [dict(blue=1), dict(reds=[1, 13, 27, 30, 31, 32]), dict(pool=4),
                      dict(issue='2026143'), dict(date='2026-12-13'), dict(special=True),
                      dict(prizes=[10000000, 452035, 3000, 200, 10, 5]), dict(bonus2=1)]:
            with self.subTest(field=field), patch.object(details, '_fetch', return_value=CWL), \
                    self.assertRaises(ValueError):
                details.enrich([dict(DRAW, **field)])


if __name__ == '__main__':
    unittest.main()
