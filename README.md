# 📡 STB Monitor

Aplikasi monitoring kondisi Set Top Box (STB) berbasis Node.js + Express.  
Semua tampilan di-generate langsung dari backend — **tanpa React, Vue, Angular, atau build system apapun**.

---

## 🚀 Cara Menjalankan

### Prasyarat
- Docker & Docker Compose terinstall

### Jalankan dengan Docker Compose

```bash
git clone <repo-url> stb-monitor
cd stb-monitor
docker compose up -d
```

Buka browser: **http://localhost:3000**

---

## 📊 Fitur

| Fitur | Detail |
|---|---|
| CPU | Usage %, Load Average, Jumlah Core |
| RAM | Total, Used, Free, Shared, Buff/Cache, Available |
| Swap | Total, Used, Free |
| Storage ROM | Total, Used, Free dari partisi `/` |
| Storage SD Card | Auto-detect, Total, Used, Free |
| Network Ethernet | Status Up/Down, IP, RX/TX Speed |
| Network WiFi | Status, SSID, Signal, IP, RX/TX Speed |
| Temperature | CPU temperature °C dari thermal zone / vcgencmd |
| Grafik Realtime | CPU, RAM, Temperature — 50 data terakhir (Chart.js CDN) |

---

## 🔌 Endpoint

| Endpoint | Deskripsi |
|---|---|
| `http://localhost:3000/` | Dashboard HTML monitoring |
| `http://localhost:3000/api/status` | Output JSON lengkap |

### Contoh output `/api/status`

```json
{
  "timestamp": "2024-01-15T10:30:00.000Z",
  "cpu": {
    "usage": 23,
    "cores": 4,
    "load": [0.32, 0.40, 0.55]
  },
  "ram": {
    "total": "1.9Gi",
    "used": "304Mi",
    "free": "325Mi",
    "shared": "3.3Mi",
    "buffCache": "1.3Gi",
    "available": "1.6Gi",
    "usedPercent": 16
  },
  "swap": {
    "total": "957Mi",
    "used": "0B",
    "free": "957Mi"
  },
  "storage": {
    "rom": { "total": "16G", "used": "4.0G", "free": "12G" },
    "sdcard": { "total": "32G", "used": "10G", "free": "22G" }
  },
  "network": {
    "ethernet": { "status": "up", "ip": "192.168.1.10", "rx": "120KiB/s", "tx": "30KiB/s" },
    "wifi": { "status": "up", "ssid": "MyWifi", "signal": "-50 dBm", "ip": "192.168.1.12", "rx": "0B/s", "tx": "0B/s" }
  },
  "temperature": { "cpu": "48.5°C" }
}
```

---

## 🗂️ Struktur Project

```
stb-monitor/
├── docker-compose.yml   # Docker Compose config
├── Dockerfile           # Multi-stage Docker build
├── package.json         # Dependencies (Express saja)
├── server.js            # Express server + HTML generation
├── monitor.js           # Data collection dari sistem Linux
└── README.md
```

---

## ⚙️ Konfigurasi

Edit variabel environment di `docker-compose.yml`:

| Variable | Default | Deskripsi |
|---|---|---|
| `PORT` | `3000` | Port HTTP server |
| `NODE_ENV` | `production` | Environment |

---

## 🛠️ Menjalankan Tanpa Docker

```bash
npm install
npm start
```

---

## 📦 Dependencies

- **Express** `^4.18` — HTTP server
- **Chart.js** (CDN) — Grafik realtime di browser
- Node.js built-in: `os`, `fs`, `child_process`

RAM usage: ~20-30 MB | CPU: <1% idle

---

## 🔧 Kustomisasi

- **Interval update**: Ubah `INTERVAL` di `server.js` (default `5000` ms)
- **Tambah metrik**: Edit fungsi di `monitor.js`
- **Ubah tampilan**: Edit fungsi `renderHtml()` di `server.js`
- **Jumlah data grafik**: Ubah `MAX_POINTS` di `server.js` (default `50`)
