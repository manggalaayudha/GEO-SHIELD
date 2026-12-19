"""Local GEO-SHIELD demonstrator, standard-library Python only."""

from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import json, sqlite3, os, math
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent
DATASET = os.getenv("GEO_DATASET", "test").lower()

if DATASET not in ("test", "sensor"):
    raise ValueError("Dataset harus test atau sensor")

DB = ROOT / f"geoshield_{DATASET}.sqlite3"
KEYS = (
    "temperature_5cm",
    "temperature_25cm",
    "moisture_5cm",
    "moisture_25cm",
    "water_level_cm",
    "rain_mm_h",
    "cloud",
    "float_switch_1",
    "float_switch_2",
    "rssi",
    "snr",
)


def init():
    with sqlite3.connect(DB) as c:
        c.execute(
            "CREATE TABLE IF NOT EXISTS readings (id INTEGER PRIMARY KEY, timestamp TEXT NOT NULL, payload TEXT NOT NULL)"
        )


def clean(row):
    if not isinstance(row, dict):
        raise ValueError("JSON object required")

    stamp = row.get("timestamp") or datetime.now(timezone.utc).isoformat()
    d = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))

    if d.tzinfo is None:
        raise ValueError("timestamp must include timezone offset")

    out = {"timestamp": d.astimezone(timezone.utc).isoformat()}

    for k in KEYS:
        v = row.get(k)

        if v is None or v == "":
            out[k] = None

        elif k == "cloud":
            out[k] = str(v)[:240]

        elif k.startswith("float_switch_"):
            if not isinstance(v, bool) and v not in (0, 1):
                raise ValueError(k + " must be boolean")

            out[k] = bool(v)

        else:
            if isinstance(v, bool):
                raise ValueError(k + " must be numeric")

            v = float(v)

            if not math.isfinite(v):
                raise ValueError(k + " must be finite")

            if k.startswith("moisture_"):
                if not 0 <= v <= 100:
                    raise ValueError(k + " must be between 0 and 100")

            if k in ("water_level_cm", "rain_mm_h"):
                if v < 0:
                    raise ValueError(k + " cannot be negative")

            out[k] = v

    return out


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT / "static"), **kw)

    def reply(self, status, data):
        body = json.dumps(data, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]

        if path == "/api/info":
            self.reply(200, {"dataset": DATASET, "database": DB.name})

        elif path == "/api/readings":
            with sqlite3.connect(DB) as c:
                records = c.execute("""
                    SELECT payload FROM readings
                    ORDER BY timestamp DESC, id DESC
                    LIMIT 5000
                    """).fetchall()

            self.reply(200, [json.loads(r[0]) for r in reversed(records)])

        else:
            super().do_GET()

    def do_POST(self):
        if self.path != "/api/readings":
            return self.reply(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 0 < n <= 65536:
                raise ValueError("invalid request size")
            data = json.loads(self.rfile.read(n))
            row = clean(data)
            with sqlite3.connect(DB) as c:
                c.execute(
                    "INSERT INTO readings(timestamp,payload) VALUES (?,?)",
                    (row["timestamp"], json.dumps(row, allow_nan=False)),
                )
            self.reply(201, {"ok": True, "reading": row})
        except (ValueError, TypeError, OverflowError) as e:
            self.reply(400, {"error": str(e)})


if __name__ == "__main__":
    init()
    host = os.getenv("GEO_HOST", "127.0.0.1")
    port = int(os.getenv("GEO_PORT", "8000"))
    print(
        f"GEO-SHIELD at http://{host}:{port} — trusted local network only", flush=True
    )
    ThreadingHTTPServer((host, port), Handler).serve_forever()
