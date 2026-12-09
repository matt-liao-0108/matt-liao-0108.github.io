"""Update the official closing history used by the static dashboard."""
import argparse
import json
from datetime import datetime
from pathlib import Path

from data_model import TZ, calculate, history

OUTPUT = Path(__file__).with_name('data.json')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seed', type=Path, help='Use previously verified local closing rows')
    args = parser.parse_args()
    now = datetime.now(TZ)
    cached = json.loads(OUTPUT.read_text())['simulation_closes'] if OUTPUT.exists() else []
    rows = json.loads(args.seed.read_text()) if args.seed else history(now.date(), cached or None)
    rows = [row for row in rows if row[0] < now.date().isoformat() or now.hour >= 15]
    if cached and rows[-1][0] < cached[-1][0]:
        raise RuntimeError('Latest data is older than the published history')
    if rows == cached:
        print('No new official records.')
        return
    data = calculate(rows)
    pending = OUTPUT.with_suffix('.tmp')
    pending.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    pending.replace(OUTPUT)
    print('Exported', len(rows), 'common dates through', rows[-1][0])


if __name__ == '__main__':
    main()
