'use strict';

const os = require('os');
const fs = require('fs');
const { execSync } = require('child_process');

// ─── helpers ────────────────────────────────────────────────────────────────

function run(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', timeout: 3000 }).trim();
  } catch {
    return '';
  }
}

function fmtBytes(bytes) {
  if (bytes === 0) return '0B';
  const units = ['B', 'Ki', 'Mi', 'Gi', 'Ti'];
  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024));
  const val = (bytes / Math.pow(1024, i)).toFixed(1);
  return `${val}${units[i]}`;
}

// ─── CPU ────────────────────────────────────────────────────────────────────

let _prevCpu = null;

function readCpuStat() {
  try {
    const line = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0];
    const parts = line.split(/\s+/).slice(1).map(Number);
    const idle = parts[3] + (parts[4] || 0);
    const total = parts.reduce((a, b) => a + b, 0);
    return { idle, total };
  } catch {
    return null;
  }
}

function getCpuUsage() {
  const cur = readCpuStat();
  if (!cur || !_prevCpu) {
    _prevCpu = cur;
    return 0;
  }
  const dIdle = cur.idle - _prevCpu.idle;
  const dTotal = cur.total - _prevCpu.total;
  _prevCpu = cur;
  if (dTotal === 0) return 0;
  return Math.round((1 - dIdle / dTotal) * 100);
}

function getCpu() {
  const load = os.loadavg().map(v => Math.round(v * 100) / 100);
  return {
    usage: getCpuUsage(),
    cores: os.cpus().length,
    load,
  };
}

// ─── RAM ────────────────────────────────────────────────────────────────────

function getRam() {
  try {
    const raw = fs.readFileSync('/proc/meminfo', 'utf8');
    const get = key => {
      const m = raw.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'));
      return m ? parseInt(m[1]) * 1024 : 0;
    };
    const total = get('MemTotal');
    const free = get('MemFree');
    const shared = get('Shmem');
    const buffers = get('Buffers');
    const cached = get('Cached') + get('SReclaimable') - get('Shmem');
    const buffCache = buffers + cached;
    const available = get('MemAvailable');
    const used = total - free - buffCache;

    const swapTotal = get('SwapTotal');
    const swapFree = get('SwapFree');
    const swapUsed = swapTotal - swapFree;

    return {
      ram: {
        total: fmtBytes(total),
        used: fmtBytes(used),
        free: fmtBytes(free),
        shared: fmtBytes(shared),
        buffCache: fmtBytes(buffCache),
        available: fmtBytes(available),
        usedPercent: total ? Math.round((used / total) * 100) : 0,
      },
      swap: {
        total: fmtBytes(swapTotal),
        used: fmtBytes(swapUsed),
        free: fmtBytes(swapFree),
      },
    };
  } catch {
    const total = os.totalmem();
    const free = os.freemem();
    const used = total - free;
    return {
      ram: {
        total: fmtBytes(total), used: fmtBytes(used), free: fmtBytes(free),
        shared: '0B', buffCache: '0B', available: fmtBytes(free),
        usedPercent: Math.round((used / total) * 100),
      },
      swap: { total: '0B', used: '0B', free: '0B' },
    };
  }
}

// ─── Storage ─────────────────────────────────────────────────────────────────

function parseDf(mountpoint) {
  try {
    const out = run(`df -h ${mountpoint} --output=size,used,avail`);
    const lines = out.split('\n').filter(l => l.trim() && !l.startsWith('Size'));
    if (!lines.length) return null;
    const [total, used, free] = lines[0].trim().split(/\s+/);
    return { total, used, free };
  } catch {
    return null;
  }
}

function getStorage() {
  const rom = parseDf('/') || { total: 'N/A', used: 'N/A', free: 'N/A' };

  // detect SD card - common paths
  let sdcard = null;
  const sdPaths = ['/mnt/sdcard', '/mnt/sd', '/sdcard', '/media/sd'];
  for (const p of sdPaths) {
    if (fs.existsSync(p)) {
      sdcard = parseDf(p);
      break;
    }
  }
  // fallback: check block devices for mmcblk1
  if (!sdcard) {
    try {
      const lsblk = run("lsblk -J -o NAME,MOUNTPOINT,SIZE,FSUSED 2>/dev/null");
      const data = JSON.parse(lsblk);
      const blk = (data.blockdevices || []).find(d => d.name && d.name.startsWith('mmcblk1'));
      if (blk && blk.mountpoint) sdcard = parseDf(blk.mountpoint);
    } catch {}
  }

  return {
    rom,
    sdcard: sdcard || { total: 'N/A', used: 'N/A', free: 'N/A', status: 'not found' },
  };
}

// ─── Network speed ──────────────────────────────────────────────────────────

let _prevNet = {};

function readNetStat(iface) {
  try {
    const rx = parseInt(fs.readFileSync(`/sys/class/net/${iface}/statistics/rx_bytes`, 'utf8'));
    const tx = parseInt(fs.readFileSync(`/sys/class/net/${iface}/statistics/tx_bytes`, 'utf8'));
    return { rx, tx, ts: Date.now() };
  } catch {
    return null;
  }
}

function calcSpeed(iface) {
  const cur = readNetStat(iface);
  const prev = _prevNet[iface];
  _prevNet[iface] = cur;
  if (!cur || !prev) return { rx: '0B/s', tx: '0B/s' };
  const dt = (cur.ts - prev.ts) / 1000;
  if (dt <= 0) return { rx: '0B/s', tx: '0B/s' };
  const rx = fmtBytes(Math.round((cur.rx - prev.rx) / dt)) + '/s';
  const tx = fmtBytes(Math.round((cur.tx - prev.tx) / dt)) + '/s';
  return { rx, tx };
}

function ifaceStatus(iface) {
  try {
    const state = fs.readFileSync(`/sys/class/net/${iface}/operstate`, 'utf8').trim();
    return state === 'up' ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

function getIfaceIp(iface) {
  try {
    const nics = os.networkInterfaces();
    const addrs = nics[iface] || [];
    const ipv4 = addrs.find(a => a.family === 'IPv4');
    return ipv4 ? ipv4.address : 'N/A';
  } catch {
    return 'N/A';
  }
}

function getWifi() {
  // try iwconfig
  let ssid = 'N/A', signal = 'N/A';
  const iw = run('iwconfig 2>/dev/null');
  if (iw) {
    const ssidM = iw.match(/ESSID:"([^"]+)"/);
    if (ssidM) ssid = ssidM[1];
    const sigM = iw.match(/Signal level=(-?\d+\s*dBm)/);
    if (sigM) signal = sigM[1];
  }

  // detect wifi interface
  let wifiIface = null;
  try {
    const nets = fs.readdirSync('/sys/class/net');
    wifiIface = nets.find(n => n.startsWith('wl')) || nets.find(n => n === 'wlan0');
  } catch {}

  if (!wifiIface) {
    return { status: 'down', ssid: 'N/A', signal: 'N/A', ip: 'N/A', rx: '0B/s', tx: '0B/s' };
  }

  const status = ifaceStatus(wifiIface);
  const ip = getIfaceIp(wifiIface);
  const speed = calcSpeed(wifiIface);
  return { status, ssid, signal, ip, ...speed };
}

function getEthernet() {
  let ethIface = null;
  try {
    const nets = fs.readdirSync('/sys/class/net');
    ethIface = nets.find(n => n.startsWith('eth') || n.startsWith('en') || n === 'eth0');
  } catch {}

  if (!ethIface) {
    return { status: 'down', ip: 'N/A', rx: '0B/s', tx: '0B/s' };
  }

  const status = ifaceStatus(ethIface);
  const ip = getIfaceIp(ethIface);
  const speed = calcSpeed(ethIface);
  return { status, ip, ...speed };
}

// ─── Temperature ────────────────────────────────────────────────────────────

function getTemperature() {
  // Raspberry Pi / SBC
  const vcg = run('vcgencmd measure_temp 2>/dev/null');
  if (vcg) {
    const m = vcg.match(/temp=([\d.]+)/);
    if (m) return { cpu: `${m[1]}°C` };
  }

  // generic thermal zones
  try {
    const zones = fs.readdirSync('/sys/class/thermal').filter(d => d.startsWith('thermal_zone'));
    for (const z of zones) {
      const type = run(`cat /sys/class/thermal/${z}/type`);
      const temp = parseInt(run(`cat /sys/class/thermal/${z}/temp`));
      if (!isNaN(temp) && temp > 0) {
        return { cpu: `${(temp / 1000).toFixed(1)}°C`, zone: type };
      }
    }
  } catch {}

  // hwmon fallback
  const hwmon = run("cat /sys/class/hwmon/hwmon*/temp1_input 2>/dev/null | head -1");
  if (hwmon) {
    const t = parseInt(hwmon);
    if (!isNaN(t)) return { cpu: `${(t / 1000).toFixed(1)}°C` };
  }

  return { cpu: 'N/A' };
}

// ─── Main collect ────────────────────────────────────────────────────────────

function collect() {
  const { ram, swap } = getRam();
  const storage = getStorage();

  return {
    timestamp: new Date().toISOString(),
    cpu: getCpu(),
    ram,
    swap,
    storage,
    network: {
      ethernet: getEthernet(),
      wifi: getWifi(),
    },
    temperature: getTemperature(),
  };
}

module.exports = { collect };
