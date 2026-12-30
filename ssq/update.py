"""Refresh the verified SSQ draw history. Run with Python 3 and curl."""
import json
import re
import subprocess
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

OUTPUT = Path(__file__).with_name("draws.json")
HOST = "https://www.cwl.gov.cn"
ENDPOINT = HOST + (
    "/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice?name=ssq&issueCount="
    "&issueStart=&issueEnd=&dayStart=&dayEnd=&pageNo=1&pageSize={}&week=&systemType=PC"
)
BEIJING = timezone(timedelta(hours=8))


def money(value):
    if value is None or value == "":
        return None
    if not re.fullmatch(r"[0-9]+", str(value)):
        raise ValueError(f"Invalid CNY value: {value!r}")
    return int(value) or None


def basic_prize(value):
    """CWL sometimes lists the total including a separately identified promotion."""
    match = re.fullmatch(r"([0-9]+)（含(?:加|派)奖([0-9]+)）", str(value))
    if not match:
        return money(value)
    total, extra = map(int, match.groups())
    if total <= extra:
        raise ValueError("Invalid promotional amount")
    return total - extra


def normalize(row):
    if row["name"] != "双色球":
        raise ValueError("Unexpected lottery")
    grades = {int(p["type"]): p for p in row["prizegrades"]}
    prizes = []
    for n in range(1, 7):
        grade = grades[n]
        amount = basic_prize(grade["typemoney"])
        if amount is None and (n > 2 or str(grade["typenum"]) != "0"):
            raise ValueError(f"Missing grade {n} payout in {row['code']}")
        prizes.append(amount)

    # 福运奖不是普通派奖。只看当期公告的专用字段，不能按期末奖池金额猜算。
    special = None
    if "fyjMoney" in row and "fyjCount" in row:
        fee, count = money(row["fyjMoney"]), money(row["fyjCount"])
        if (fee, count) == (None, None):
            special = False
        elif fee == 5 and count:
            special = True
        else:
            raise ValueError(f"Incomplete 福运奖 record: {row['code']}")
    if row["code"] >= "2026014" and special is None:
        raise ValueError(f"Missing 福运奖 status: {row['code']}")
    if prizes[2:] != [3000, 200, 10, 5]:
        raise ValueError(f"Check fixed prizes: {row['code']}")
    return {
        "issue": row["code"], "date": row["date"][:10],
        "reds": list(map(int, row["red"].split(","))), "blue": int(row["blue"]),
        "pool": int(row["poolmoney"]), "prizes": prizes, "special": special,
        "link": HOST + row["detailsLink"],
        "bonus6": money(row.get("mj6")), "bonus2": money(row.get("m2add")),
    }


def validate(draws):
    """Require consecutive issues (including annual resets), newest first."""
    today = datetime.now(BEIJING).date()
    previous = None
    for draw in draws:
        issue, reds, blue = draw["issue"], draw["reds"], draw["blue"]
        day = date.fromisoformat(draw["date"])
        if (not re.fullmatch(r"20[0-9]{5}", issue) or int(issue[:4]) != day.year
                or not 1 <= int(issue[-3:]) <= 157 or day > today or day.weekday() not in (1, 3, 6)):
            raise ValueError(f"Unexpected issue/date: {issue} {day}")
        if (len(reds) != 6 or sorted(set(reds)) != reds
                or not all(type(n) is int and 1 <= n <= 33 for n in reds)
                or type(blue) is not int or not 1 <= blue <= 16):
            raise ValueError(f"Invalid winning numbers: {issue}")
        if (not re.fullmatch(r"https://www\.cwl\.gov\.cn/c/[0-9]{4}/[0-9]{2}/[0-9]{2}/[0-9]+\.shtml", draw["link"])
                or type(draw["pool"]) is not int or draw["pool"] < 0
                or len(draw["prizes"]) != 6 or type(draw["special"]) not in (bool, type(None))
                or any(v is not None and (type(v) is not int or v <= 0)
                       for v in [*draw["prizes"], draw["bonus6"], draw["bonus2"]])):
            raise ValueError(f"Invalid announcement or payout: {issue}")
        if previous is not None:
            newer, next_day = previous
            consecutive = (int(newer) == int(issue) + 1 if next_day.year == day.year
                           else newer == f"{day.year + 1}001" and (next_day - day).days <= 3)
            if not consecutive or next_day <= day:
                raise ValueError(f"Missing, duplicate or unordered issue: {issue} to {newer}")
        previous = issue, day


def fetch(size):
    raw = subprocess.check_output([
        "curl", "-fsSL", "--max-time", "25", "--proto", "=https", "-A", "Mozilla/5.0",
        "-e", HOST + "/ygkj/wqkjgg/ssq/", ENDPOINT.format(size),
    ])
    data = json.loads(raw)
    if str(data["state"]) != "0" or len(data["result"]) != size:
        raise ValueError("Missing or incomplete CWL response")
    draws = [normalize(row) for row in data["result"]]
    validate(draws)
    return draws


def refresh(history):
    if not history:
        return fetch(500)
    validate(history)
    latest = history[0]["issue"]
    fresh = fetch(30)
    if fresh[-1]["issue"] > latest:
        fresh = fetch(500)
    if fresh[-1]["issue"] > latest:
        raise ValueError("No overlap with the verified history")
    if fresh[0]["issue"] < latest:
        raise ValueError(f"CWL returned stale results, keeping {latest}")
    existing = {d["issue"]: d for d in history}
    # Fail closed on mismatched historical results. No bulk replacement of saved records.
    for draw in fresh:
        old = existing.get(draw["issue"])
        if old and draw != old:
            raise ValueError(f"Check changed CWL announcement: {draw['issue']}")
    result = [d for d in fresh if d["issue"] > latest] + history
    validate(result)
    return result


def main():
    history = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else []
    result = refresh(history)
    if result != history:
        payload = ",\n".join(json.dumps(d, separators=(",", ":")) for d in result)
        tmp = OUTPUT.with_suffix(".json.tmp")
        tmp.write_text("[\n" + payload + "\n]\n", encoding="utf-8")
        tmp.replace(OUTPUT)
    print(f"Checked CWL at {datetime.now(BEIJING).isoformat(timespec='seconds')}")
    print(f"SSQ {result[0]['issue']} | {len(result)} draws | +{len(result) - len(history)}")


if __name__ == "__main__":
    main()
