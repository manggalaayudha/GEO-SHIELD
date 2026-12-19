function themeColor(variable, fallback) {
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue(variable)
      .trim() || fallback
  );
}
("use strict");
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const names = {
  overview: "Ringkasan",
  thermal: "Memori termal",
  hydro: "Hidrologi",
  weather: "Cuaca & satelit",
  alerts: "Peringatan",
  history: "Riwayat data",
  device: "Perangkat",
  settings: "Pengaturan",
};
const keys = [
  "timestamp",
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
];
const num = (x) =>
  x === null || x === undefined || String(x).trim() === ""
    ? null
    : Number.isFinite(Number(x))
      ? Number(x)
      : null;
const fmt = (x, d = 1) =>
  num(x) === null
    ? "—"
    : Number(x).toLocaleString("id-ID", {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const dt = (x) =>
  new Date(x).toLocaleString("id-ID", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });
const time = (x) =>
  new Date(x).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
const rnd = (n) => Math.round(n * 10) / 10;
let page = "overview",
  mode = "demo",
  scenario = "postfire",
  playing = false,
  range = 24,
  rows = [],
  step = 0,
  sourceName = "",
  apiTimer = null;
const base = () => new Date(Date.now() - 47 * 1800000);
function demoPoint(t, i, sc) {
  let wave = Math.sin(i / 7);
  let t5 = 29 + 2.4 * wave,
    t25 = 27.8 + wave,
    m5 = 36 + 2 * wave,
    m25 = 50 + wave,
    water = 8 + (i % 5) * 0.2,
    rain = 0,
    cloud = "Tidak ada indikasi hujan";
  if (sc === "postfire") {
    let hot = Math.max(0, 1 - Math.abs(i - 15) / 7);
    t5 += 55 * hot;
    t25 += 20 * Math.max(0, 1 - Math.abs(i - 17) / 8);
    if (i >= 33) {
      rain = i < 46 ? 8 + 3 * Math.sin(i / 3) : 11;
      cloud = "Awan hujan mendekat (simulasi)";
      m5 += Math.min(22, (i - 32) * 1.6);
      m25 += Math.min(11, (i - 32) * 0.62);
      water += Math.min(9, (i - 32) * 0.65);
    }
  } else if (sc === "heat") {
    t5 += Math.max(0, i - 32) * 3.8;
    t25 += Math.max(0, i - 35) * 1.45;
    m5 -= Math.max(0, i - 25) * 0.6;
    m25 -= Math.max(0, i - 30) * 0.35;
  } else if (sc === "flood") {
    if (i >= 28) {
      rain = 17;
      cloud = "Hujan lebat (simulasi)";
      m5 += Math.min(30, (i - 28) * 2.2);
      m25 += Math.min(19, (i - 28) * 1.1);
      water += Math.min(16, (i - 28) * 0.95);
    }
  } else if (sc === "fault" && i >= 43) {
    m5 = null;
    t5 = null;
    cloud = "Data tidak tersedia";
    rain = null;
  }
  return {
    timestamp: t.toISOString(),
    temperature_5cm: num(t5) === null ? null : rnd(t5),
    temperature_25cm: rnd(t25),
    moisture_5cm: m5 === null ? null : rnd(m5),
    moisture_25cm: rnd(m25),
    water_level_cm: rnd(water),
    rain_mm_h: rain === null ? null : rnd(rain),
    cloud,
    float_switch_1: water >= 12,
    float_switch_2: water >= 20,
    rssi: -87 + Math.round(4 * Math.sin(i)),
    snr: 7.8,
  };
}
function resetDemo(sc = scenario) {
  mode = "demo";
  scenario = sc;
  sourceName = "";
  step = 48;
  let b = base();
  rows = Array.from({ length: 48 }, (_, i) =>
    demoPoint(new Date(+b + i * 1800000), i, sc),
  );
  playing = false;
  stopApi();
  render();
}
function latest() {
  return rows.at(-1) || {};
}

function rrkd() {
  const l = latest();

  const invalid = (reason) => ({
    value: null,
    reason: reason,
    a: null,
    b: null,
  });

  if (num(l.moisture_5cm) === null || num(l.moisture_25cm) === null) {
    return invalid("Data kelembapan tidak valid");
  }

  const now = Date.parse(l.timestamp);

  if (!Number.isFinite(now)) {
    return invalid("Timestamp tidak valid");
  }

  const cutoff = now - 60 * 60 * 1000;
  const tolerance = 5 * 60 * 1000;

  const candidates = rows.filter(
    (r) =>
      Math.abs(Date.parse(r.timestamp) - cutoff) <= tolerance &&
      num(r.moisture_5cm) !== null &&
      num(r.moisture_25cm) !== null,
  );

  candidates.sort(
    (a, b) =>
      Math.abs(Date.parse(a.timestamp) - cutoff) -
      Math.abs(Date.parse(b.timestamp) - cutoff),
  );

  const before = candidates[0];

  if (!before) {
    return invalid("Belum ada baseline sekitar 60 menit");
  }

  const a = l.moisture_5cm - before.moisture_5cm;
  const b = l.moisture_25cm - before.moisture_25cm;

  if (a <= 0.5) {
    return {
      value: null,
      reason: "Perubahan lapisan atas terlalu kecil",
      a,
      b,
    };
  }

  return {
    value: b / a,
    reason: "Baseline 60 menit (±5 menit) · indikator eksploratif",
    a,
    b,
  };
}

function memory() {
  let valid = rows.filter(
    (r) => num(r.temperature_5cm) !== null || num(r.temperature_25cm) !== null,
  );
  let hot = valid.filter(
    (r) =>
      Math.max(
        r.temperature_5cm ?? -Infinity,
        r.temperature_25cm ?? -Infinity,
      ) >= 40,
  );
  let max = (k) =>
    valid.reduce(
      (m, r) => (num(r[k]) === null ? m : Math.max(m ?? -Infinity, r[k])),
      null,
    );
  return {
    max5: max("temperature_5cm"),
    max25: max("temperature_25cm"),
    event: hot.length > 0,
    start: hot[0]?.timestamp,
    end: hot.at(-1)?.timestamp,
    count: hot.length,
  };
}
function risks() {
  const l = latest();
  const m = memory();

  const valid = [
    "temperature_5cm",
    "temperature_25cm",
    "moisture_5cm",
    "moisture_25cm",
    "water_level_cm",
  ].every((k) => num(l[k]) !== null);

  // Pemeriksaan gangguan sensor
  if (!valid) {
    return [
      {
        name: "Gangguan",
        type: "unknown",
        why: "Data sensor inti tidak lengkap.",
      },
      {
        name: "Gangguan",
        type: "unknown",
        why: "Data sensor tidak valid.",
      },
    ];
  }

  // Klasifikasi aktual belum divalidasi
  if (mode !== "demo") {
    return [
      {
        name: "Belum dinilai",
        type: "unknown",
        why: "Ambang keputusan belum tervalidasi.",
      },
      {
        name: "Belum dinilai",
        type: "unknown",
        why: "Klasifikasi operasional belum diaktifkan.",
      },
    ];
  }

  const temp = Math.max(l.temperature_5cm, l.temperature_25cm);

  // Klasifikasi kebakaran dalam simulasi
  let fire;

  if (temp >= 75) {
    fire = {
      name: "Bahaya",
      type: "danger",
      why: "Peningkatan suhu tinggi dalam skenario.",
    };
  } else if (temp >= 40 || l.moisture_5cm < 30) {
    fire = {
      name: "Waspada",
      type: "warn",
      why: "Suhu meningkat atau lapisan atas kering.",
    };
  } else {
    fire = {
      name: "Aman",
      type: "safe",
      why: "Tidak ada indikasi termal aktif pada simulasi.",
    };
  }

  // Klasifikasi banjir dalam simulasi
  let flood;

  if (
    num(l.rain_mm_h) === null ||
    typeof l.float_switch_1 !== "boolean" ||
    typeof l.float_switch_2 !== "boolean"
  ) {
    flood = {
      name: "Gangguan",
      type: "unknown",
      why: "Data pendukung hidrologi tidak lengkap.",
    };
  } else if (l.water_level_cm >= 20 && l.float_switch_2) {
    flood = {
      name: "Bahaya",
      type: "danger",
      why: "Muka air kritis dan pelampung aktif.",
    };
  } else if (
    (m.event && l.rain_mm_h > 0) ||
    (l.water_level_cm >= 12 && l.float_switch_1)
  ) {
    flood = {
      name: "Waspada",
      type: "warn",
      why: "Riwayat panas atau kenaikan muka air.",
    };
  } else {
    flood = {
      name: "Aman",
      type: "safe",
      why: "Tidak ada kondisi siaga pada simulasi.",
    };
  }

  return [fire, flood];
}
function badge(r) {
  return '<span class="status ' + r.type + '">' + r.name + "</span>";
}
function header(title, desc, controls = "") {
  return (
    '<div class="title-row"><div><h1>' +
    title +
    "</h1><p>" +
    desc +
    '</p></div><div class="controls">' +
    controls +
    "</div></div>"
  );
}
const scenarioNames = {
  postfire: "Pascakebakaran + hujan",
  normal: "Normal",
  heat: "Peningkatan suhu",
  flood: "Kenaikan muka air",
  fault: "Gangguan sensor",
};
function controls() {
  return (
    '<label class="tiny" for="scenario">Skenario</label><select id="scenario">' +
    Object.entries(scenarioNames)
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (scenario === k ? "selected" : "") +
          ">" +
          v +
          "</option>",
      )
      .join("") +
    '</select><button class="primary" id="play">' +
    (playing ? "Ⅱ Jeda" : "▶ Jalankan simulasi") +
    "</button>"
  );
}
function banner() {
  let title;
  let message;

  if (mode === "demo") {
    title = "Data simulasi.";
    message =
      "Seluruh angka merupakan ilustrasi, bukan hasil pengukuran lapangan.";
  } else if (mode === "api" && sourceName === "API pengujian") {
    title = "Data pengujian sintetis.";
    message =
      "Data berasal dari database pengujian, bukan pengukuran sensor fisik.";
  } else if (mode === "api") {
    title = "Database sensor.";
    message =
      "Sumber pengukuran perlu diverifikasi. Status risiko aktual belum tervalidasi.";
  } else {
    title = "Data impor.";
    message = "Sumber dan kualitas dataset perlu diverifikasi.";
  }

  return `
        <div class="banner">
            <span class="info">i</span>
            <div>
                <strong>${title}</strong> ${message}
            </div>
        </div>
    `;
}
function metric(label, value, unit, sub, icon) {
  const tone =
    {
      "Suhu tanah · 5 cm": "temperature",
      "Kelembapan · 5 cm": "moisture",
      "Tinggi muka air": "water",
      "Curah hujan": "rain",
    }[label] || "";
  const monitoringTone =
    {
      "Suhu maksimum · 5 cm": "temperature",
      "Suhu maksimum · 25 cm": "deep-temperature",
      "Pembacaan ≥40°C": "threshold",
      "Riwayat termal": "history",
    }[label] || "";
  return (
    '<div class="metric" data-tone="' +
    tone +
    '" data-monitoring-tone="' +
    monitoringTone +
    '"><div class="metric-head">' +
    label +
    '<span class="metric-icon">' +
    icon +
    '</span></div><div class="value">' +
    value +
    '<span class="unit">' +
    unit +
    '</span></div><div class="secondary-value"><i class="mini-dot"></i>' +
    sub +
    "</div></div>"
  );
}
function chartPanel(id, title, sub, leg, rangeSelector = true) {
  const monitoringTone =
    { temp: "temperature", moisture: "moisture", water: "water", rain: "rain" }[
      id
    ] || "";
  return (
    '<section class="panel chart-panel" data-monitoring-tone="' +
    monitoringTone +
    '"><div class="panel-title"><div><h2>' +
    title +
    "</h2><p>" +
    sub +
    "</p></div>" +
    (rangeSelector
      ? '<div class="segment">' +
        [6, 12, 24]
          .map(
            (n) =>
              '<button data-range="' +
              n +
              '" class="' +
              (range === n ? "on" : "") +
              '">' +
              n +
              "j</button>",
          )
          .join("") +
        "</div>"
      : "") +
    '</div><canvas class="plot" id="' +
    id +
    '" role="img" aria-label="' +
    title +
    '"></canvas><div class="legend">' +
    leg
      .map(
        ([l, c]) =>
          '<span><i class="key" style="background:' +
          c +
          '"></i>' +
          l +
          "</span>",
      )
      .join("") +
    "</div></section>"
  );
}
function depthPanel() {
  const l = latest(),
    r = rrkd();
  return (
    '<section class="panel" data-monitoring-tone="moisture"><div class="panel-title"><div><h2>Profil kelembapan tanah</h2><p>Respons pembasahan pada dua kedalaman</p></div></div><div class="depth">' +
    [
      ["5 cm", l.moisture_5cm],
      ["25 cm", l.moisture_25cm],
    ]
      .map(
        ([d, v]) =>
          '<div class="depth-row"><span>' +
          d +
          '</span><div class="bar"><span style="width:' +
          Math.max(0, Math.min(100, v ?? 0)) +
          '%"></span></div><b>' +
          fmt(v, 1) +
          "%</b></div>",
      )
      .join("") +
    '</div><div class="rrkd-box"><div class="tiny">Rasio respons kelembapan (RRKD)</div><strong>' +
    fmt(r.value, 2) +
    "</strong><small>" +
    r.reason +
    '</small></div><ul class="info-list"><li>Δ lapisan 5 cm <b>' +
    fmt(r.a, 1) +
    " pp</b></li><li>Δ lapisan 25 cm <b>" +
    fmt(r.b, 1) +
    ' pp</b></li></ul><p class="sub">RRKD bukan laju infiltrasi. Sensor perlu dikalibrasi.</p></section>'
  );
}
function listPanel(title, subtitle, items) {
  const monitoringTone =
    {
      "Memori termal": "history",
      "Status perangkat": "olive",
      "Peristiwa termal": "temperature",
      "Konfirmasi pelampung": "water",
      "Kondisi cuaca": "rain",
    }[title] || "";
  return (
    '<section class="panel" data-monitoring-tone="' +
    monitoringTone +
    '"><div class="panel-title"><div><h2>' +
    title +
    "</h2><p>" +
    subtitle +
    '</p></div></div><ul class="info-list">' +
    items
      .map(([label, v]) => "<li>" + label + "<b>" + v + "</b></li>")
      .join("") +
    "</ul></section>"
  );
}
function overview() {
  let l = latest(),
    m = memory(),
    r = rrkd(),
    rs = risks();
  return (
    header(
      "Ringkasan pemantauan",
      "GS-NODE-01 · Lokasi kajian: KHG Balangan–Batangalai, Kalimantan Selatan",
      mode === "demo"
        ? controls()
        : '<button class="secondary" id="returnDemo">Kembali ke simulasi</button>',
    ) +
    banner() +
    '<div class="risk-grid">' +
    rs
      .map(
        (x, i) =>
          '<article class="risk" data-risk="' +
          x.type +
          '"><div class="risk-symbol ' +
          (i ? "hydro" : "") +
          '">' +
          (i ? "≈" : "♨") +
          "</div><div><h3>" +
          (i ? "Risiko banjir pascabakar" : "Risiko kebakaran gambut") +
          "</h3><strong>" +
          x.name +
          "</strong>" +
          badge(x) +
          "<p>" +
          x.why +
          "</p></div></article>",
      )
      .join("") +
    '</div><div class="metrics">' +
    metric(
      "Suhu tanah · 5 cm",
      fmt(l.temperature_5cm),
      "°C",
      "25 cm: " + fmt(l.temperature_25cm) + " °C",
      "♨",
    ) +
    metric(
      "Kelembapan · 5 cm",
      fmt(l.moisture_5cm),
      "%",
      "25 cm: " + fmt(l.moisture_25cm) + "%",
      "◉",
    ) +
    metric(
      "Tinggi muka air",
      fmt(l.water_level_cm),
      "cm",
      "Pelampung kritis: " +
        (l.float_switch_2 === true
          ? "aktif"
          : l.float_switch_2 === false
            ? "nonaktif"
            : "—"),
      "≈",
    ) +
    metric(
      "Curah hujan",
      fmt(l.rain_mm_h),
      "mm/j",
      "Sumber: " + (mode === "demo" ? "simulasi" : "data masuk"),
      "☁",
    ) +
    '</div><div class="chart-grid">' +
    chartPanel(
      "temp",
      "Tren suhu tanah",
      "Pembacaan pada kedalaman 5 cm dan 25 cm",
      [
        ["5 cm", themeColor("--temp5", "#c4763b")],
        ["25 cm", themeColor("--temp25", "#367b61")],
      ],
    ) +
    depthPanel() +
    '</div><div class="split">' +
    listPanel("Memori termal", "Riwayat paparan panas yang tersimpan", [
      ["Suhu maksimum 5 cm", fmt(m.max5) + " °C"],
      ["Suhu maksimum 25 cm", fmt(m.max25) + " °C"],
      [
        "Peristiwa termal",
        m.event ? "Terdeteksi (ambang demo)" : "Tidak tercatat",
      ],
      ["Waktu awal", m.start ? dt(m.start) : "—"],
    ]) +
    listPanel("Status perangkat", "Telemetri node dan sumber data", [
      ["Node", "GS-NODE-01"],
      ["Pembaruan terakhir", l.timestamp ? dt(l.timestamp) : "—"],
      ["RSSI", fmt(l.rssi, 0) + " dBm"],
      ["SNR", fmt(l.snr) + " dB"],
      [
        "Sumber",
        mode === "demo"
          ? "Simulasi"
          : mode === "api"
            ? "Server lokal"
            : "Impor file",
      ],
    ]) +
    "</div>"
  );
}
function thermal() {
  let m = memory();
  return (
    header("Memori termal", "Riwayat temperatur tanah di dua kedalaman.") +
    banner() +
    '<div class="metrics">' +
    metric(
      "Suhu maksimum · 5 cm",
      fmt(m.max5),
      "°C",
      "Seluruh rentang data",
      "♨",
    ) +
    metric(
      "Suhu maksimum · 25 cm",
      fmt(m.max25),
      "°C",
      "Seluruh rentang data",
      "♨",
    ) +
    metric(
      "Pembacaan ≥40°C",
      m.count,
      "",
      "Ambang demonstrasi, bukan ambang ilmiah",
      "◷",
    ) +
    metric(
      "Riwayat termal",
      m.event ? "Ada" : "Tidak ada",
      "",
      "Berdasarkan dataset aktif",
      "▤",
    ) +
    "</div>" +
    chartPanel(
      "temp",
      "Riwayat suhu tanah",
      "Riwayat tetap tersedia setelah suhu turun",
      [
        ["5 cm", themeColor("--temp5", "#c4763b")],
        ["25 cm", themeColor("--temp25", "#367b61")],
      ],
    ) +
    '<div class="split" style="margin-top:15px">' +
    listPanel(
      "Peristiwa termal",
      "Ringkasan dari pembacaan yang melewati ambang demo",
      [
        ["Awal teramati", m.start ? dt(m.start) : "—"],
        ["Terakhir teramati", m.end ? dt(m.end) : "—"],
        ["Jumlah pembacaan", m.count],
      ],
    ) +
    '<section class="panel" data-monitoring-tone="history"><h2>Interpretasi ilmiah</h2><p class="sub">Riwayat paparan panas memberi konteks kondisi tanah pascakebakaran. Suhu tinggi tidak membuktikan kebakaran atau hidrofobisitas tanpa verifikasi. Rentang waktu peristiwa belum merupakan durasi paparan yang terukur kontinu.</p></section></div>'
  );
}
function hydro() {
  let l = latest(),
    r = rrkd();
  return (
    header(
      "Pemantauan hidrologi",
      "Kelembapan dua kedalaman, RRKD, dan tinggi muka air.",
    ) +
    banner() +
    '<div class="chart-grid">' +
    chartPanel(
      "moisture",
      "Tren kelembapan tanah",
      "Persentase pembacaan sensor (perlu kalibrasi)",
      [
        ["5 cm", themeColor("--moist5", "#347c67")],
        ["25 cm", themeColor("--moist25", "#6488ad")],
      ],
    ) +
    depthPanel() +
    '</div><div class="chart-grid">' +
    chartPanel("water", "Tinggi muka air", "Pengukuran JSN-SR04T", [
      ["Muka air", themeColor("--water", "#508198")],
    ]) +
    listPanel("Konfirmasi pelampung", "Sensor batas level air", [
      [
        "Siaga",
        l.float_switch_1 === true
          ? "Aktif"
          : l.float_switch_1 === false
            ? "Tidak aktif"
            : "—",
      ],
      [
        "Kritis",
        l.float_switch_2 === true
          ? "Aktif"
          : l.float_switch_2 === false
            ? "Tidak aktif"
            : "—",
      ],
      ["Muka air", fmt(l.water_level_cm) + " cm"],
      ["Indikator RRKD", fmt(r.value, 2)],
    ]) +
    "</div>"
  );
}
function weather() {
  let l = latest();
  return (
    header(
      "Cuaca & satelit",
      "Informasi hujan dan awan sebagai konteks analisis.",
    ) +
    banner() +
    '<div class="split">' +
    listPanel("Kondisi cuaca", "Tidak terhubung langsung ke BMKG", [
      ["Intensitas hujan", fmt(l.rain_mm_h) + " mm/jam"],
      ["Kondisi awan", esc(l.cloud || "Tidak tersedia")],
      ["Waktu data", l.timestamp ? dt(l.timestamp) : "—"],
    ]) +
    '<section class="panel" data-monitoring-tone="olive"><h2>Sumber satelit</h2><p class="sub">Integrasi BMKG/Himawari dan GSMaP direncanakan. Dataset simulasi tidak mewakili kondisi satelit sebenarnya.</p><p><a href="https://satellite.bmkg.go.id/" target="_blank" rel="noopener noreferrer">Lihat situs satelit BMKG</a></p><div class="notice">Estimasi 30 menit dalam abstrak bukan jaminan lead time banjir; belum diuji.</div></section></div>' +
    chartPanel(
      "rain",
      "Tren intensitas hujan",
      "Data dari dataset yang sedang digunakan",
      [["Hujan", themeColor("--rain", themeColor("--water", "#508198"))]],
    )
  );
}
function alerts() {
  let rs = risks();
  return (
    header("Peringatan dini", "Klasifikasi prototipe dan alasan keputusan.") +
    banner() +
    '<div class="risk-grid">' +
    rs
      .map(
        (r, i) =>
          '<div class="risk" data-risk="' +
          r.type +
          '"><div class="risk-symbol">' +
          (i ? "≈" : "♨") +
          "</div><div><h3>" +
          (i ? "Banjir pascabakar" : "Kebakaran") +
          "</h3><strong>" +
          r.name +
          "</strong><p>" +
          r.why +
          "</p></div></div>",
      )
      .join("") +
    '</div><section class="panel" data-monitoring-tone="olive"><h2>Evaluasi terakhir</h2>' +
    rs
      .map(
        (r, i) =>
          '<div class="event" data-risk="' +
          r.type +
          '">' +
          badge(r) +
          "<div><b>" +
          (i ? "Risiko hidrologi" : "Risiko termal") +
          "</b><p>" +
          esc(r.why) +
          "</p></div></div>",
      )
      .join("") +
    '<div class="notice">Aturan aman, waspada, dan bahaya pada simulasi hanya menunjukkan alur keputusan. Data impor maupun sensor aktual tidak diklasifikasikan sebagai peringatan operasional.</div></section>'
  );
}
function history() {
  return (
    header(
      "Riwayat data",
      "Tinjau, impor, dan ekspor dataset pengukuran.",
      '<button class="secondary" id="importBtn">Impor CSV / JSON</button><button class="primary" id="exportBtn">Ekspor CSV</button>',
    ) +
    banner() +
    '<section class="panel"><div class="panel-title"><div><h2>' +
    rows.length +
    " rekaman · " +
    (mode === "demo" ? "simulasi" : esc(sourceName || "server lokal")) +
    '</h2><p>Data terbaru ditampilkan terlebih dahulu.</p></div></div><div class="table-wrap"><table><thead><tr><th>Waktu (WIB)</th><th>Suhu 5 cm (°C)</th><th>Suhu 25 cm (°C)</th><th>Kelembapan 5 cm (%)</th><th>Kelembapan 25 cm (%)</th><th>Air (cm)</th><th>Hujan (mm/jam)</th></tr></thead><tbody>' +
    rows
      .slice()
      .reverse()
      .slice(0, 250)
      .map(
        (l) =>
          "<tr><td>" +
          dt(l.timestamp) +
          "</td>" +
          [
            "temperature_5cm",
            "temperature_25cm",
            "moisture_5cm",
            "moisture_25cm",
            "water_level_cm",
            "rain_mm_h",
          ]
            .map((k) => "<td>" + fmt(l[k]) + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div></section>"
  );
}
function device() {
  let l = latest();
  return (
    header("Perangkat", "Konfigurasi target dan status sumber data.") +
    banner() +
    '<div class="split">' +
    listPanel("GS-NODE-01", "Node sensor (belum terhubung pada versi demo)", [
      ["Mikrokontroler", "ESP32 DevKit V1"],
      ["Suhu tanah", "2 × K-type + MAX6675"],
      ["Kelembapan", "2 × kapasitif + ADS1115"],
      ["Muka air", "JSN-SR04T + 2 float switch"],
      ["Penyimpanan", "RTC DS3231 + MicroSD"],
      ["Catu daya", "10 Wp + VRLA 12 V"],
    ]) +
    listPanel("GS-GATEWAY-01", "Rancangan komunikasi", [
      ["Radio", "LoRa SX1262"],
      ["Topologi", "Point-to-point; star-ready"],
      ["Backhaul", "Wi-Fi / HTTP"],
      ["RSSI terakhir", fmt(l.rssi, 0) + " dBm"],
      ["SNR terakhir", fmt(l.snr) + " dB"],
      [
        "Sumber data",
        mode === "demo"
          ? "Simulasi"
          : mode === "api"
            ? "API lokal"
            : "File impor",
      ],
    ]) +
    '</div><section class="panel"><h2>Integrasi perangkat</h2><p class="sub">Selesaikan pembacaan sensor dan LoRa terlebih dahulu. Untuk memasukkan data, unggah file CSV dari MicroSD pada menu Riwayat Data. Versi lokal dapat menggunakan penyimpanan dan API pada laptop tim.</p><p><a href="geo-shield-local.zip" download>Unduh proyek lokal (ZIP)</a></p></section>'
  );
}
function settings() {
  return (
    header("Pengaturan", "Sumber data dan pengoperasian prototipe.") +
    '<div class="stack"><section class="panel"><h2>Mode data</h2><p class="sub">Pilih simulasi untuk demonstrasi atau impor data sensor yang telah direkam.</p><div class="form-row"><button id="returnDemo" class="primary">Mulai ulang simulasi</button><button id="importBtn" class="secondary">Impor CSV / JSON</button><button id="connectApi" class="secondary">Hubungkan API lokal</button></div><div class="notice">API lokal hanya berfungsi saat proyek ZIP dijalankan pada laptop tim. Situs online tidak mengakses jaringan lokal perangkat.</div></section><section class="panel"><h2>Format data sensor</h2><p class="sub">CSV dengan tajuk berikut, atau JSON berbentuk array. Timestamp ISO 8601 dianjurkan.</p><pre>' +
    keys.join(",") +
    '</pre><button class="secondary" id="templateBtn">Unduh template CSV</button><p class="sub">Nilai kosong disimpan sebagai data tidak tersedia. Kelembapan diharapkan berupa persentase yang telah dikalibrasi.</p></section><section class="panel"><h2>Jalankan di laptop tim</h2><p class="sub">Unduh proyek HTML/CSS/JS dan server Python lokal dengan SQLite, tanpa library Python tambahan. Jalankan perintah berikut dari folder hasil ekstraksi.</p><pre>python3 server.py\n# Buka http://localhost:8000</pre><a class="primary" style="display:inline-block;text-decoration:none" href="geo-shield-local.zip" download>Unduh sumber dashboard & server</a><p class="sub">Gateway mengirim POST JSON ke /api/readings pada alamat IP laptop. API belum diautentikasi; gunakan hanya di jaringan pengujian yang dipercaya.</p></section></div>'
  );
}
const views = {
  overview,
  thermal,
  hydro,
  weather,
  alerts,
  history,
  device,
  settings,
};
function render() {
  let v = $("#view");
  v.innerHTML = views[page]();
  $("#crumb").textContent = names[page];
  $$("nav button").forEach((x) =>
    x.classList.toggle("active", x.dataset.page === page),
  );
  let p = $("#sourcePill");
  p.classList.toggle("real", mode !== "demo");
  p.innerHTML =
    '<span class="dot"></span>' +
    (mode === "demo"
      ? "Mode simulasi"
      : mode === "api"
        ? sourceName
        : "Data impor");
  $("#alertBadge").textContent = risks().filter((x) =>
    ["warn", "danger", "unknown"].includes(x.type),
  ).length;
  $$("[data-range]").forEach(
    (x) =>
      (x.onclick = () => {
        range = +x.dataset.range;
        render();
      }),
  );
  $("#scenario")?.addEventListener("change", (e) => resetDemo(e.target.value));
  $("#play")?.addEventListener("click", () => {
    playing = !playing;
    render();
  });
  $("#returnDemo")?.addEventListener("click", () => resetDemo("postfire"));
  $("#importBtn")?.addEventListener("click", () => $("#fileInput").click());
  $("#exportBtn")?.addEventListener("click", exportCsv);
  $("#templateBtn")?.addEventListener("click", () =>
    download("geoshield_template.csv", keys.join(",") + "\n"),
  );
  $("#connectApi")?.addEventListener("click", connectApi);
  requestAnimationFrame(drawAll);
}
function plot(id, series, unit) {
  let c = $("#" + id);
  if (!c) return;
  let rect = c.getBoundingClientRect(),
    dpr = devicePixelRatio || 1,
    w = Math.max(220, rect.width),
    h = rect.height;
  c.width = w * dpr;
  c.height = h * dpr;
  let ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  let l = 43,
    r = 14,
    t = 12,
    b = 33,
    pw = w - l - r,
    ph = h - t - b;
  let last = +new Date(latest().timestamp),
    set = rows.filter((x) => +new Date(x.timestamp) >= last - range * 3600000);
  if (!set.length) return;
  let vals = set
    .flatMap((x) => series.map((s) => num(x[s[0]])))
    .filter((x) => x !== null);
  if (!vals.length) {
    ctx.fillStyle = "#60766e";
    ctx.fillText("Data tidak tersedia", l, h / 2);
    return;
  }
  let max = Math.max(...vals),
    min = Math.min(...vals),
    pad = Math.max((max - min) * 0.13, 1);
  let yMin = Math.max(0, Math.floor((min - pad) / 5) * 5),
    yMax = Math.ceil((max + pad) / 5) * 5;
  if (yMax === yMin) yMax += 5;
  let firstTime = Date.parse(set[0].timestamp);
  let lastTime = Date.parse(set.at(-1).timestamp);
  let duration = lastTime - firstTime;

  let X = (i) =>
      duration > 0
        ? l + ((Date.parse(set[i].timestamp) - firstTime) * pw) / duration
        : l + pw / 2,
    Y = (n) => t + ph - ((n - yMin) * ph) / (yMax - yMin);
  ctx.font = "12px system-ui";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i++) {
    let n = yMin + ((yMax - yMin) * i) / 4,
      y = Y(n);
    ctx.strokeStyle =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--line")
        .trim() || "#e6ece7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(l, y);
    ctx.lineTo(w - r, y);
    ctx.stroke();
    ctx.fillStyle =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--muted")
        .trim() || "#73877c";
    ctx.fillText(fmt(n, 0), l - 7, y);
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let ticks = Math.min(4, Math.max(1, Math.floor(pw / 100)));

  let formatter = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    ...(duration < 240000 ? { second: "2-digit" } : {}),
    timeZone: "Asia/Jakarta",
  });

  for (let i = 0; i <= (duration > 0 ? ticks : 0); i++) {
    let ratio = duration > 0 ? i / ticks : 0.5;
    let stamp = firstTime + duration * ratio;

    ctx.fillStyle =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--muted")
        .trim() || "#73877c";

    ctx.fillText(formatter.format(new Date(stamp)), l + pw * ratio, h - b + 11);
  }
  series.forEach(([k, col]) => {
    ctx.beginPath();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    let active = false;
    set.forEach((z, i) => {
      let n = num(z[k]);
      if (n === null) {
        active = false;
        return;
      }
      if (!active) {
        ctx.moveTo(X(i), Y(n));
        active = true;
      } else ctx.lineTo(X(i), Y(n));
    });
    ctx.stroke();
    let n = num(set.at(-1)[k]);
    if (n !== null) {
      ctx.beginPath();
      ctx.fillStyle = col;
      ctx.arc(X(set.length - 1), Y(n), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}
function drawAll() {
  plot(
    "temp",
    [
      ["temperature_5cm", themeColor("--temp5", "#c4763b")],
      ["temperature_25cm", themeColor("--temp25", "#367b61")],
    ],
    "°C",
  );
  plot(
    "moisture",
    [
      ["moisture_5cm", themeColor("--moist5", "#347c67")],
      ["moisture_25cm", themeColor("--moist25", "#6488ad")],
    ],
    "%",
  );
  plot("water", [["water_level_cm", themeColor("--water", "#508198")]], "cm");
  plot(
    "rain",
    [["rain_mm_h", themeColor("--rain", themeColor("--water", "#508198"))]],
    "mm/j",
  );
}
function toast(m) {
  let t = $("#toast");
  t.textContent = m;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 3200);
}
function download(filename, data) {
  let url = URL.createObjectURL(
    new Blob([data], { type: "text/csv;charset=utf-8" }),
  );
  let a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function exportCsv() {
  const quote = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';

  let dataset = "impor";

  if (mode === "demo") {
    dataset = "simulasi";
  } else if (mode === "api") {
    dataset = sourceName === "API pengujian" ? "test" : "sensor";
  }

  const csv =
    keys.join(",") +
    "\n" +
    rows.map((r) => keys.map((k) => quote(r[k])).join(",")).join("\n");

  download(`geoshield_${dataset}_data.csv`, csv);

  toast("CSV berhasil diekspor.");
}
function parseCsv(text) {
  let lines = [],
    row = [],
    val = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        val += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(val);
      val = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(val);
      if (row.some((x) => x.trim())) lines.push(row);
      row = [];
      val = "";
    } else val += c;
  }
  row.push(val);
  if (row.some((x) => x.trim())) lines.push(row);
  let hdr = lines.shift() || [];
  return lines.map((r) =>
    Object.fromEntries(
      hdr.map((k, i) => [k.trim().replace(/^\uFEFF/, ""), r[i] ?? ""]),
    ),
  );
}
function normalize(data) {
  if (!Array.isArray(data)) throw Error("JSON harus berupa array.");
  let bool = (v) =>
    v === true || ["true", "1", "on"].includes(String(v).toLowerCase())
      ? true
      : v === false || ["false", "0", "off"].includes(String(v).toLowerCase())
        ? false
        : null;
  return data
    .map((r) => {
      let stamp = new Date(r.timestamp);
      if (!r.timestamp || isNaN(+stamp)) return null;
      let out = { timestamp: stamp.toISOString() };
      keys
        .slice(1)
        .forEach(
          (k) =>
            (out[k] =
              k === "cloud"
                ? String(r[k] || "")
                : k.startsWith("float")
                  ? bool(r[k])
                  : num(r[k])),
        );
      return out;
    })
    .filter(Boolean)
    .sort((a, b) => +new Date(a.timestamp) - +new Date(b.timestamp))
    .slice(-5000);
}
$("#fileInput").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  try {
    let t = await f.text();
    let data = normalize(
      f.name.toLowerCase().endsWith(".json") ? JSON.parse(t) : parseCsv(t),
    );
    if (!data.length) throw Error("Tidak ada rekaman dengan timestamp valid.");
    rows = data;
    mode = "import";
    sourceName = f.name;
    playing = false;
    stopApi();
    page = "overview";
    render();
    toast(data.length + " rekaman diimpor.");
  } catch (err) {
    toast("Impor gagal: " + err.message);
  } finally {
    e.target.value = "";
  }
};
function stopApi() {
  clearInterval(apiTimer);
  apiTimer = null;
}
async function pollApi() {
  const infoResponse = await fetch("/api/info", {
    cache: "no-store",
  });

  if (!infoResponse.ok) {
    throw Error("Informasi dataset tidak tersedia");
  }

  const info = await infoResponse.json();

  if (!["test", "sensor"].includes(info.dataset)) {
    throw Error("Jenis dataset tidak dikenal");
  }

  const response = await fetch("/api/readings", {
    cache: "no-store",
  });

  if (!response.ok) {
    throw Error("API tidak tersedia");
  }

  rows = normalize(await response.json());
  mode = "api";
  playing = false;

  sourceName = info.dataset === "test" ? "API pengujian" : "API sensor";

  render();
}
async function connectApi() {
  try {
    await pollApi();
    stopApi();
    apiTimer = setInterval(
      () =>
        pollApi().catch(() => {
          stopApi();
          toast("Koneksi API terputus. Data terakhir tersimpan di layar.");
        }),
      5000,
    );
    toast("API lokal terhubung.");
  } catch (e) {
    toast(e.message + ". Jalankan proyek lokal dan kirim data gateway.");
  }
}
$$("nav button").forEach(
  (b) =>
    (b.onclick = () => {
      page = b.dataset.page;
      $("#sidebar").classList.remove("open");
      render();
      window.scrollTo(0, 0);
    }),
);
$("#menuBtn").onclick = () => $("#sidebar").classList.toggle("open");
$("#downloadTop").onclick = exportCsv;
window.addEventListener("resize", () => requestAnimationFrame(drawAll));
setInterval(() => {
  if (!playing || mode !== "demo") return;
  let next = demoPoint(
    new Date(+new Date(latest().timestamp) + 1800000),
    step++,
    scenario,
  );
  rows.push(next);
  if (rows.length > 144) rows.shift();
  render();
}, 2500);
resetDemo();
