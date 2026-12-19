import time
import json
from urllib.request import Request, urlopen

URL = "http://localhost:8000/api/readings"

for i in range(6):
    data = {
        "temperature_5cm": 31.0 + i * 0.5,
        "temperature_25cm": 28.5 + i * 0.2,
        "moisture_5cm": 59.0 + i,
        "moisture_25cm": 60.0 + i * 0.4,
        "water_level_cm": 17.5 + i * 0.3,
        "float_switch_1": True,
        "float_switch_2": False,
    }

    request = Request(
        URL,
        data=json.dumps(data).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with urlopen(request, timeout=5) as response:
        print(f"Data ke-{i + 1} terkirim: HTTP {response.status}")

    time.sleep(5)
