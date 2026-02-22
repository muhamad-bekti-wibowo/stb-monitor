'use strict';

const express = require('express');
const { collect } = require('./monitor');

const app = express();
const PORT = process.env.PORT || 3000;
const INTERVAL = 5000; // ms

// ─── State ───────────────────────────────────────────────────────────────────

let latestData = null;

async function refresh() {
  try {
    latestData = collect();
  } catch (err) {
    console.error('Monitor error:', err.message);
  }
}

// initial + periodic
refresh();
setInterval(refresh, INTERVAL);

// ─── API ─────────────────────────────────────────────────────────────────────

app.get('/api/status', (req, res) => {
  if (!latestData) return res.status(503).json({ error: 'Not ready' });
  res.json(latestData);
});

// ─── HTML helpers ────────────────────────────────────────────────────────────

function statusBadge(status) {
  const up = status === 'up' || status === 'Up';
  return `<span class="badge ${up ? 'badge-up' : 'badge-down'}">${up ? '▲ UP' : '▼ DOWN'}</span>`;
}

function card(title, icon, content) {
  return `
  <div class="card">
    <div class="card-header"><span class="icon">${icon}</span>${title}</div>
    <div class="card-body">${content}</div>
  </div>`;
}

function row(label, value, highlight = false) {
  return `<div class="row-item${highlight ? ' highlight' : ''}"><span class="label">${label}</span><span class="value">${value}</span></div>`;
}

function progressBar(pct) {
  const color = pct > 85 ? '#ef4444' : pct > 60 ? '#f59e0b' : '#22c55e';
  return `<div class="progress-wrap"><div class="progress-bar" style="width:${pct}%;background:${color}"></div><span class="progress-label">${pct}%</span></div>`;
}

// ─── Dashboard HTML ──────────────────────────────────────────────────────────

function renderHtml(data) {
  const d = data;
  const cpuPct = d.cpu.usage;
  const tempVal = parseFloat(d.temperature.cpu) || 0;
  const tempColor = tempVal > 75 ? '#ef4444' : tempVal > 55 ? '#f59e0b' : '#22c55e';

  const cpuCard = card('CPU', '🖥️', `
    ${row('Usage', progressBar(cpuPct))}
    ${row('Cores', d.cpu.cores)}
    ${row('Load Avg', d.cpu.load.join(' | '))}
  `);

  const ramCard = card('Memory', '💾', `
    <div class="mem-line">Mem: ${d.ram.total} &nbsp; ${d.ram.used} &nbsp; ${d.ram.free} &nbsp; ${d.ram.shared} &nbsp; ${d.ram.buffCache} &nbsp; ${d.ram.available}</div>
    <div class="mem-labels">Total &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Used &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Free &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Shared &nbsp; Buff/Cache &nbsp; Available</div>
    ${progressBar(d.ram.usedPercent)}
    <div class="mem-line" style="margin-top:8px">Swap: ${d.swap.total} &nbsp; ${d.swap.used} &nbsp; ${d.swap.free}</div>
    <div class="mem-labels">Total &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Used &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Free</div>
  `);

  const storageCard = card('Storage', '💿', `
    <div class="section-label">ROM / Flash</div>
    ${row('Total', d.storage.rom.total)}
    ${row('Used', d.storage.rom.used)}
    ${row('Free', d.storage.rom.free)}
    <div class="section-label" style="margin-top:10px">SD Card</div>
    ${d.storage.sdcard.status === 'not found'
      ? '<div class="na">SD card not detected</div>'
      : `${row('Total', d.storage.sdcard.total)}${row('Used', d.storage.sdcard.used)}${row('Free', d.storage.sdcard.free)}`
    }
  `);

  const eth = d.network.ethernet;
  const wifi = d.network.wifi;
  const netCard = card('Network', '🌐', `
    <div class="section-label">Ethernet ${statusBadge(eth.status)}</div>
    ${row('IP', eth.ip)}
    ${row('RX', eth.rx)}
    ${row('TX', eth.tx)}
    <div class="section-label" style="margin-top:10px">WiFi ${statusBadge(wifi.status)}</div>
    ${row('SSID', wifi.ssid)}
    ${row('Signal', wifi.signal)}
    ${row('IP', wifi.ip)}
    ${row('RX', wifi.rx)}
    ${row('TX', wifi.tx)}
  `);

  const tempCard = card('Temperature', '🌡️', `
    <div class="temp-display" style="color:${tempColor}">${d.temperature.cpu}</div>
    ${d.temperature.zone ? `<div class="na">Zone: ${d.temperature.zone}</div>` : ''}
  `);

  const ts = new Date(d.timestamp).toLocaleString();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>STB Monitor</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', system-ui, sans-serif; background: #0f172a; color: #e2e8f0; min-height: 100vh; }

    header {
      background: linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%);
      border-bottom: 1px solid #1e40af;
      padding: 16px 24px;
      display: flex; align-items: center; justify-content: space-between;
    }
    header h1 { font-size: 1.4rem; font-weight: 700; color: #60a5fa; letter-spacing: 1px; }
    .header-right { font-size: 0.78rem; color: #64748b; text-align: right; }
    .live-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #22c55e; margin-right: 6px; animation: pulse 1.5s infinite; }
    @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.3} }

    main { padding: 20px; max-width: 1400px; margin: 0 auto; }

    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; margin-bottom: 20px; }

    .card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      overflow: hidden;
    }
    .card-header {
      background: #0f172a;
      padding: 10px 16px;
      font-weight: 600;
      font-size: 0.9rem;
      color: #94a3b8;
      border-bottom: 1px solid #334155;
      display: flex; align-items: center; gap: 8px;
    }
    .icon { font-size: 1rem; }
    .card-body { padding: 14px 16px; }

    .row-item { display: flex; justify-content: space-between; align-items: center; padding: 4px 0; font-size: 0.85rem; border-bottom: 1px solid #1e293b; }
    .row-item:last-child { border-bottom: none; }
    .label { color: #64748b; }
    .value { color: #e2e8f0; font-family: monospace; }
    .highlight .value { color: #60a5fa; font-weight: 600; }

    .progress-wrap { position: relative; background: #0f172a; border-radius: 6px; height: 20px; overflow: hidden; width: 100%; }
    .progress-bar { height: 100%; transition: width 0.5s, background 0.5s; border-radius: 6px; }
    .progress-label { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); font-size: 0.75rem; font-weight: 600; color: #fff; }

    .mem-line { font-family: monospace; font-size: 0.82rem; color: #a5f3fc; word-break: break-all; line-height: 1.6; }
    .mem-labels { font-size: 0.68rem; color: #475569; font-family: monospace; margin-bottom: 6px; }

    .section-label { font-size: 0.75rem; font-weight: 700; color: #60a5fa; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px; display: flex; align-items: center; gap: 6px; }

    .badge { padding: 2px 8px; border-radius: 9999px; font-size: 0.68rem; font-weight: 700; }
    .badge-up { background: #14532d; color: #4ade80; }
    .badge-down { background: #450a0a; color: #f87171; }

    .temp-display { font-size: 3rem; font-weight: 800; text-align: center; padding: 16px 0; font-family: monospace; }
    .na { color: #475569; font-size: 0.8rem; text-align: center; padding: 6px 0; }

    /* Charts section */
    .charts-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 16px; margin-bottom: 20px; }
    .chart-card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 16px; }
    .chart-title { font-size: 0.85rem; font-weight: 600; color: #94a3b8; margin-bottom: 12px; }
    canvas { width: 100% !important; }

    footer { text-align: center; color: #334155; font-size: 0.75rem; padding: 16px; }
  </style>
</head>
<body>

<header>
  <h1>📡 STB Monitor</h1>
  <div class="header-right">
    <div><span class="live-dot"></span>Auto-update setiap 5 detik</div>
    <div id="ts">Last update: ${ts}</div>
  </div>
</header>

<main>
  <div class="grid" id="cards">
    ${cpuCard}
    ${ramCard}
    ${storageCard}
    ${netCard}
    ${tempCard}
  </div>

  <div class="charts-grid">
    <div class="chart-card">
      <div class="chart-title">📊 CPU Usage (%)</div>
      <canvas id="chartCpu" height="120"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-title">📊 RAM Usage (%)</div>
      <canvas id="chartRam" height="120"></canvas>
    </div>
    <div class="chart-card">
      <div class="chart-title">📊 Temperature (°C)</div>
      <canvas id="chartTemp" height="120"></canvas>
    </div>
  </div>
</main>

<footer>STB Monitor &copy; ${new Date().getFullYear()} — Node.js + Express</footer>

<script>
const MAX_POINTS = 50;
const labels = [];
const cpuData = [], ramData = [], tempData = [];

function makeChart(id, label, color, data) {
  const ctx = document.getElementById(id).getContext('2d');
  return new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label,
        data,
        borderColor: color,
        backgroundColor: color + '22',
        borderWidth: 2,
        pointRadius: 0,
        fill: true,
        tension: 0.4,
      }]
    },
    options: {
      responsive: true,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#475569', maxTicksLimit: 6, font: { size: 10 } }, grid: { color: '#1e293b' } },
        y: { min: 0, ticks: { color: '#475569', font: { size: 10 } }, grid: { color: '#334155' } }
      }
    }
  });
}

const chartCpu  = makeChart('chartCpu',  'CPU %',   '#60a5fa', cpuData);
const chartRam  = makeChart('chartRam',  'RAM %',   '#a78bfa', ramData);
const chartTemp = makeChart('chartTemp', 'Temp °C', '#f97316', tempData);

function pushPoint(arr, val) {
  arr.push(val);
  if (arr.length > MAX_POINTS) arr.shift();
}

function updateCharts(cpu, ram, temp) {
  const t = new Date().toLocaleTimeString();
  labels.push(t);
  if (labels.length > MAX_POINTS) labels.shift();

  pushPoint(cpuData, cpu);
  pushPoint(ramData, ram);
  pushPoint(tempData, temp);

  chartCpu.update('none');
  chartRam.update('none');
  chartTemp.update('none');
}

// initial data point from server-rendered values
updateCharts(${cpuPct}, ${d.ram.usedPercent}, ${tempVal.toFixed(1)});

// polling
setInterval(async () => {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) return;
    const d = await res.json();

    // update timestamp
    document.getElementById('ts').textContent = 'Last update: ' + new Date(d.timestamp).toLocaleString();

    const cpuPct = d.cpu.usage;
    const ramPct = d.ram.usedPercent;
    const tempC  = parseFloat(d.temperature.cpu) || 0;

    updateCharts(cpuPct, ramPct, tempC);

    // Full page re-render via fetch of HTML would be heavy;
    // instead update specific DOM values
    updateDOM(d);
  } catch (e) {
    console.error('Poll error', e);
  }
}, 5000);

function updateDOM(d) {
  // helper
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  const setHTML = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };

  // Re-fetch and replace entire cards section
  fetch('/?partial=1')
    .then(r => r.text())
    .then(html => {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const newCards = doc.getElementById('cards');
      if (newCards) document.getElementById('cards').innerHTML = newCards.innerHTML;
    })
    .catch(() => {});
}
</script>

</body>
</html>`;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

app.get('/', (req, res) => {
  if (!latestData) return res.status(503).send('<h2>Collecting data, please wait...</h2>');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderHtml(latestData));
});

// ─── Start ───────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`STB Monitor running on http://0.0.0.0:${PORT}`);
});
