"""The live forecast: every ground has a place, and an evening is read correctly."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def js(body):
    url = (ROOT / "src" / "analyst" / "weather.js").as_uri()
    code = f"import * as W from {json.dumps(url)};\nconst day = (t, d, wind, rain = 0) => ({{ hourly: Object.fromEntries(Object.entries({{ temperature_2m: t, dew_point_2m: d, wind_speed_10m: wind, relative_humidity_2m: 60, precipitation_probability: rain }}).map(([k, v]) => [k, Array(24).fill(v)])) }});\nconsole.log(JSON.stringify((() => {{ {body} }})()));"
    run = subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, encoding="utf-8")
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def test_every_ground_has_a_place_in_india():
    grounds = json.loads((ROOT / "public" / "data.json").read_text(encoding="utf-8"))["venues"]["grounds"]
    places = js("return W.PLACES;")
    assert places.keys() == grounds.keys()
    assert all(8 < lat < 36 and 68 < lon < 98 for lat, lon in places.values())


def test_day_is_the_day_in_india():
    assert js("return [W.dayIn(0, Date.UTC(2027, 2, 27, 19)), W.dayIn(1, Date.UTC(2027, 2, 27, 1))];") == ["2027-03-28", "2027-03-28"]


def test_dew_needs_damp_still_air():
    assert js("return [[24, 23, 5], [24, 23, 30], [30, 14, 5]].map(a => W.evening(day(...a)).dew);") == ["Likely", "Possible", "Unlikely"]


def test_only_evening_rain_counts_and_gaps_are_refused():
    assert js("""const d = day(25, 20, 5); d.hourly.precipitation_probability[10] = 90; d.hourly.precipitation_probability[22] = 40;
        const rain = W.evening(d).rain; d.hourly.dew_point_2m[22] = null; try { W.evening(d); return [rain, 'read']; } catch { return [rain, 'refused']; }""") == [40, "refused"]
