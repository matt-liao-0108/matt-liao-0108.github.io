import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import update


class TestUpdate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = json.loads(update.OUTPUT.read_text())

    def test_promotions_are_not_basic_prizes(self):
        self.assertEqual(update.basic_prize('5600（含派奖2600）'), 3000)
        self.assertEqual(update.basic_prize('10（含加奖5）'), 5)
        self.assertIsNone(update.basic_prize('0'))
        for bad in ('500元', '5（含派奖5）', '100（含加奖110）'):
            with self.assertRaises(ValueError):
                update.basic_prize(bad)

    def test_append_and_no_duplicate(self):
        rows = self.rows
        with patch.object(update, 'fetch', return_value=rows[:30]):
            self.assertEqual(update.refresh(rows[2:]), rows)
            self.assertEqual(update.refresh(rows), rows)

    def test_failed_checks_leave_snapshot_untouched(self):
        rows = self.rows
        for bad in (rows[1:31], [dict(rows[0], pool=0), *rows[1:30]],
                    [rows[0], *rows[2:30]]):
            with patch.object(update, 'fetch', return_value=bad), self.assertRaises(ValueError):
                update.refresh(rows[2:] if len(bad) == 29 else rows)
        self.assertEqual(rows, json.loads(update.OUTPUT.read_text()))

    def test_conflicting_and_invalid_numbers(self):
        for bad in (dict(reds=[1,1,2,3,4,5]), dict(blue=17), dict(issue='1999999'),
                    dict(link='https://example.org/'), dict(pool=-1)):
            with self.assertRaises(ValueError):
                update.validate([dict(self.rows[0], **bad)])

    def test_actual_annual_reset(self):
        rows = self.rows
        pos = next(i for i, d in enumerate(rows) if d['issue'].endswith('001'))
        update.validate(rows[pos:pos+2])
        with self.assertRaises(ValueError):
            update.validate(rows[pos-1:pos] + rows[pos+1:pos+2])


if __name__ == '__main__':
    unittest.main()
