# GEO-SHIELD

Prototipe sistem pemantauan lahan gambut dan
risiko banjir pascabakar berbasis IoT.

Dikembangkan oleh Tim CivIT, Universitas Tidar.

## Version

v0.6.0 - Dashboard Prototype

## Features

- Pemantauan suhu tanah 5 cm dan 25 cm
- Pemantauan kelembapan dua kedalaman
- Pemantauan tinggi muka air
- Memori termal
- Rasio respons kelembapan (RRKD)
- Simulasi sistem peringatan dini
- REST API dan database SQLite
- Validasi data sensor
- Impor dan ekspor CSV
- Pemisahan database pengujian dan sensor

## Technology Stack

- HTML
- CSS
- JavaScript
- Python
- SQLite
- REST API

## Running the Dashboard

Jalankan server dalam mode pengujian:

```bash
python3 server.py
```

Buka http://localhost:8000 pada browser.

Untuk menjalankan simulator, pastikan server
menggunakan mode test:

```bash
python3 simulate_gateway.py
```

## API Endpoints

| Method | Endpoint      | Function              |
| ------ | ------------- | --------------------- |
| GET    | /api/info     | Informasi dataset     |
| GET    | /api/readings | Mengambil data sensor |
| POST   | /api/readings | Menyimpan data sensor |

## Database

- geoshield_test.sqlite3: data pengujian sintetis.
- geoshield_sensor.sqlite3: data perangkat sensor.

Mode sensor dijalankan dengan:

```bash
GEO_DATASET=sensor python3 server.py
```

Jangan menjalankan simulator pada mode sensor.

## Development Status

- Hardware: dalam pengembangan.
- IoT dan LoRa: dalam pengembangan.
- Dashboard: prototipe telah diuji menggunakan
  data sintetis.
- Integrasi sensor fisik: belum dilakukan.
- Integrasi satelit: belum dilakukan.
- Klasifikasi risiko aktual: belum tervalidasi.

## Disclaimer

GEO-SHIELD masih merupakan prototipe penelitian
dan bukan sistem peringatan bencana operasional.
