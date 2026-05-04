// ─── Spot Storage ─────────────────────────────────────────────────────────────
// Spot shape: { id, name, lat, lng }
// All Tahiti/French Polynesia spots are non-NOAA — uses Open-Meteo + SHOM harmonic tides

let SAVED_SPOTS = [];
let ACTIVE = null;
let pendingSpots = [];

const DEFAULT_SPOTS = [
  { id: 'teahupoo', name: 'Teahupo\'o',   lat: -17.8553, lng: -149.2811 },
  { id: 'papara',   name: 'Papara',         lat: -17.7333, lng: -149.5500 },
  { id: 'maraa',    name: 'Maraa',           lat: -17.7417, lng: -149.6167 },
  { id: 'temae',    name: 'Temae, Moorea',   lat: -17.4897, lng: -149.7628 },
];

function loadSpots() {
  try {
    const raw = localStorage.getItem('tahiti_spots_v1');
    SAVED_SPOTS = raw ? JSON.parse(raw) : DEFAULT_SPOTS;
  } catch(e) { SAVED_SPOTS = DEFAULT_SPOTS; }
}

function saveSpots() {
  localStorage.setItem('tahiti_spots_v1', JSON.stringify(SAVED_SPOTS));
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

function LAT() { return ACTIVE?.lat; }
function LNG() { return ACTIVE?.lng; }

// ─── Nominatim Geocoding ──────────────────────────────────────────────────────
async function searchPlaces(query) {
  const url = `https://nominatim.openstreetmap.org/search`
    + `?format=json&q=${encodeURIComponent(query)}&limit=5&addressdetails=1`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
  if (!res.ok) throw new Error('Search failed');
  return res.json();
}

function formatSpotName(result) {
  const parts = result.display_name.split(', ');
  if (parts.length >= 2) return `${parts[0]}, ${parts[1]}`;
  return parts[0];
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ─── Onboarding / Spot Editor ─────────────────────────────────────────────────
let _searchResults = [];
let _searchTimer = null;
let _isEditMode = false;

function openSpotEditor(editMode) {
  _isEditMode = !!editMode;
  pendingSpots = [...SAVED_SPOTS];

  document.getElementById('onboarding-title').textContent = editMode ? 'Edit Spots' : 'Te Moana';
  document.getElementById('onboarding-sub').textContent  = editMode
    ? 'Manage your local surf spots'
    : 'Add up to 4 of your Polynesian surf spots';
  document.getElementById('start-btn').textContent = editMode ? 'Save Changes →' : 'Start Surfing →';
  document.getElementById('start-btn').disabled = pendingSpots.length === 0;
  document.getElementById('spot-search').value = '';
  document.getElementById('search-results').innerHTML = '';
  document.getElementById('search-status').textContent = '';

  renderEditorSpots();
  document.getElementById('onboarding').style.display = 'flex';
}

function finishOnboarding() {
  if (pendingSpots.length === 0) return;
  SAVED_SPOTS = [...pendingSpots];
  saveSpots();

  if (!SAVED_SPOTS.find(s => s.id === ACTIVE?.id)) {
    ACTIVE = SAVED_SPOTS[0];
  }
  localStorage.setItem('tahiti_active_spot', ACTIVE.id);

  document.getElementById('onboarding').style.display = 'none';
  renderLocationPills();
  updateSubtitle();
  refreshAll();
}

function onSearchInput(val) {
  clearTimeout(_searchTimer);
  const status  = document.getElementById('search-status');
  const results = document.getElementById('search-results');

  if (val.length < 2) {
    results.innerHTML = '';
    status.textContent = '';
    return;
  }

  status.textContent = 'Searching…';
  results.innerHTML = '';

  _searchTimer = setTimeout(async () => {
    try {
      const data = await searchPlaces(val);
      _searchResults = data;
      if (!data.length) { status.textContent = 'No results found'; return; }
      status.textContent = '';
      if (pendingSpots.length >= 4) {
        status.textContent = 'Maximum 4 spots reached';
        return;
      }
      results.innerHTML = data.map((r, i) => `
        <button class="search-result-btn" onclick="addSpotFromResult(${i})">
          <span class="search-result-icon">📍</span>
          <span class="search-result-text">${escapeHtml(r.display_name.split(', ').slice(0, 3).join(', '))}</span>
        </button>
      `).join('');
    } catch(e) {
      status.textContent = 'Search error — check connection';
    }
  }, 350);
}

async function addSpotFromResult(idx) {
  const result = _searchResults[idx];
  if (!result || pendingSpots.length >= 4) return;

  const lat  = parseFloat(result.lat);
  const lng  = parseFloat(result.lon);
  const name = formatSpotName(result);

  document.getElementById('search-results').innerHTML =
    `<div class="search-adding"><span class="search-adding-spinner"></span> Adding <strong>${escapeHtml(name)}</strong>…</div>`;
  document.getElementById('search-status').textContent = '';
  document.getElementById('spot-search').value = '';

  pendingSpots.push({ id: genId(), name, lat, lng });

  document.getElementById('search-results').innerHTML = '';
  renderEditorSpots();
  document.getElementById('start-btn').disabled = false;
}

function removePendingSpot(i) {
  pendingSpots.splice(i, 1);
  renderEditorSpots();
  document.getElementById('start-btn').disabled = pendingSpots.length === 0;
}

function renderEditorSpots() {
  const section = document.getElementById('added-spots-section');
  const list    = document.getElementById('added-spots-list');

  if (!pendingSpots.length) { section.style.display = 'none'; return; }

  section.style.display = 'block';
  const remaining = 4 - pendingSpots.length;
  const hint = remaining > 0
    ? `${remaining} more spot${remaining !== 1 ? 's' : ''} can be added`
    : 'Maximum 4 spots reached';

  list.innerHTML = pendingSpots.map((s, i) => `
    <div class="added-spot-item">
      <span class="added-spot-flag">🌺</span>
      <div class="added-spot-info">
        <span class="added-spot-name">${escapeHtml(s.name)}</span>
        <span class="added-spot-meta">${Math.abs(s.lat).toFixed(2)}°${s.lat < 0 ? 'S' : 'N'} · Waves &amp; wind</span>
      </div>
      <button class="remove-spot-btn" onclick="removePendingSpot(${i})">×</button>
    </div>
  `).join('') + `<div class="spots-hint">${hint}</div>`;
}

// ─── Location Pills ───────────────────────────────────────────────────────────
function renderLocationPills() {
  const container = document.getElementById('location-selector');
  if (!container) return;
  container.innerHTML = SAVED_SPOTS.map(s => `
    <button class="loc-btn${s.id === ACTIVE?.id ? ' active' : ''}"
            data-id="${s.id}"
            onclick="setLocation('${s.id}')">${escapeHtml(s.name)}</button>
  `).join('') + `<button class="loc-btn edit-btn" onclick="openSpotEditor(true)">✎ Edit</button>`;
}

function setLocation(id) {
  const spot = SAVED_SPOTS.find(s => s.id === id);
  if (!spot) return;
  ACTIVE = spot;
  localStorage.setItem('tahiti_active_spot', id);
  renderLocationPills();
  updateSubtitle();
  refreshAll();
}

function updateSubtitle() {
  const sub = document.getElementById('location-subtitle');
  if (!sub || !ACTIVE) return;
  const ns = ACTIVE.lat >= 0 ? 'N' : 'S';
  const ew = ACTIVE.lng  < 0 ? 'W' : 'E';
  sub.textContent = `${ACTIVE.name} · ${Math.abs(ACTIVE.lat).toFixed(2)}°${ns} ${Math.abs(ACTIVE.lng).toFixed(2)}°${ew}`;
}

// ─── Utilities ────────────────────────────────────────────────────────────────
function mpsToKnots(mps) { return mps * 1.94384; }
function metersToFeet(m) { return m * 3.28084; }

function degToCompass(deg) {
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(deg / 22.5) % 16];
}

function windClass(knots) {
  if (knots < 5)  return ['wind-calm',   'Calm'];
  if (knots < 11) return ['wind-light',  'Light'];
  if (knots < 17) return ['wind-mod',    'Moderate'];
  if (knots < 22) return ['wind-fresh',  'Fresh'];
  if (knots < 34) return ['wind-strong', 'Strong'];
  return ['wind-gale', 'Gale'];
}

function fmtTime(date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function setHTML(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function setBadge(id, label, color, bg) {
  const el = document.getElementById(id);
  if (el) { el.textContent = label; el.style.color = color; el.style.background = bg; }
}

function loadingHTML() {
  return '<div class="loading"><div class="loading-dot"></div><div class="loading-dot"></div><div class="loading-dot"></div></div>';
}

function errorHTML(msg) {
  return `<div class="error-msg">⚠ ${msg}</div>`;
}

// ─── 1. Wave Observations (Open-Meteo Marine) ─────────────────────────────────
async function loadBuoy() {
  try {
    const currentVars = 'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period';
    const hourlyVars  = 'sea_surface_temperature';
    const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${LAT()}&longitude=${LNG()}`
      + `&current=${currentVars}&hourly=${hourlyVars}`
      + `&length_unit=imperial&timezone=auto&forecast_days=1`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();

    const c = d.current;
    const wvhtFt = c.wave_height?.toFixed(1) ?? '—';
    const dpd    = c.wave_period?.toFixed(0) ?? '—';
    const mwd    = c.wave_direction ?? null;
    const dirStr = mwd !== null ? degToCompass(mwd) : '—';
    const swHt   = c.swell_wave_height?.toFixed(1) ?? '—';
    const swPer  = c.swell_wave_period?.toFixed(0) ?? '—';
    const swDir  = c.swell_wave_direction ?? null;

    const now = new Date();
    const hours = d.hourly.time;
    let sstC = null;
    for (let i = 0; i < hours.length; i++) {
      if (new Date(hours[i]) <= now) sstC = d.hourly.sea_surface_temperature[i];
    }
    const sstF = sstC !== null && sstC !== undefined ? (sstC * 9/5 + 32).toFixed(0) : '—';

    setHTML('buoy-body', `
      <div class="stat-row">
        <span class="stat-value" style="color:#00d4aa">${wvhtFt}</span>
        ${wvhtFt !== '—' ? '<span class="stat-unit">ft</span>' : ''}
      </div>
      <div class="stat-label">Significant Wave Height</div>
      <div class="stats-grid">
        <div class="stat-cell">
          <div class="label">Period</div>
          <div class="value">${dpd}<span style="font-size:12px;color:var(--text-muted)">s</span></div>
        </div>
        <div class="stat-cell">
          <div class="label">Swell</div>
          <div class="value">${swHt}<span style="font-size:12px;color:var(--text-muted)">ft</span></div>
          <div class="sub">${swPer}s · ${swDir !== null ? degToCompass(swDir) : '—'}</div>
        </div>
        <div class="stat-cell">
          <div class="label">Direction</div>
          <div class="value small">${dirStr}</div>
          <div class="sub">${mwd !== null ? mwd + '°' : ''}</div>
        </div>
        <div class="stat-cell">
          <div class="label">Water Temp</div>
          <div class="value">${sstF}<span style="font-size:12px;color:var(--text-muted)">${sstF !== '—' ? '°F' : ''}</span></div>
          <div class="sub">${sstC !== null && sstC !== undefined ? sstC.toFixed(1) + '°C' : ''}</div>
        </div>
      </div>
      <div class="buoy-source"><a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noopener" class="src-link">Open-Meteo Marine API ↗</a></div>
    `);
  } catch (e) {
    setHTML('buoy-body', errorHTML('Wave data unavailable: ' + e.message));
  }
}

// ─── Swell chart canvas helpers ───────────────────────────────────────────────
function drawSwellChart(canvas, pts, hlIdx) {
  const DPR = window.devicePixelRatio || 1;
  const W   = canvas.clientWidth || 320;
  const H   = 110;
  canvas.width  = W * DPR;
  canvas.height = H * DPR;
  const ctx = canvas.getContext('2d');
  ctx.scale(DPR, DPR);

  const PL = 32, PR = 6, PT = 10, PB = 18;
  const cW = W - PL - PR, cH = H - PT - PB;

  const maxV  = Math.max(...pts.map(p => p.wvHt), 1);
  const tStart = pts[0].t.getTime();
  const tEnd   = pts[pts.length - 1].t.getTime();
  const tRange = tEnd - tStart;
  const tx = t => PL + ((t.getTime() - tStart) / tRange) * cW;
  const ty = v => PT + (1 - v / maxV) * cH;

  ctx.clearRect(0, 0, W, H);

  const yStep = maxV <= 4 ? 1 : maxV <= 8 ? 2 : 3;
  ctx.font = '8px monospace';
  for (let v = 0; v <= maxV; v += yStep) {
    const y = ty(v);
    ctx.strokeStyle = '#1a2e45'; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(PL, y); ctx.lineTo(W - PR, y); ctx.stroke();
    ctx.fillStyle = '#607d8b';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(String(v), PL - 3, y);
  }

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  for (const p of pts) {
    if (p.t.getHours() % 6 === 0) {
      const x = tx(p.t);
      const label = p.t.getHours() === 0
        ? p.t.toLocaleDateString([], { weekday: 'short' })
        : p.t.getHours() + 'h';
      ctx.strokeStyle = '#1a2e45'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(x, PT); ctx.lineTo(x, PT + cH); ctx.stroke();
      ctx.fillStyle = '#607d8b';
      ctx.fillText(label, x, H - 3);
    }
  }

  ctx.beginPath();
  ctx.moveTo(tx(pts[0].t), ty(0));
  for (const p of pts) ctx.lineTo(tx(p.t), ty(p.wvHt));
  ctx.lineTo(tx(pts[pts.length - 1].t), ty(0));
  ctx.closePath();
  ctx.fillStyle = 'rgba(30,144,255,0.15)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(tx(pts[0].t), ty(pts[0].wvHt));
  for (const p of pts) ctx.lineTo(tx(p.t), ty(p.wvHt));
  ctx.strokeStyle = '#1e90ff'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
  ctx.setLineDash([]); ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(tx(pts[0].t), ty(pts[0].swHt));
  for (const p of pts) ctx.lineTo(tx(p.t), ty(p.swHt));
  ctx.strokeStyle = '#00d4aa'; ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 2]); ctx.stroke();
  ctx.setLineDash([]);

  const nowX = Math.max(PL, Math.min(W - PR, tx(pts[0].t)));
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(nowX, PT); ctx.lineTo(nowX, PT + cH); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.font = '7px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('NOW', nowX, PT - 1);

  if (hlIdx !== null && hlIdx >= 0 && hlIdx < pts.length) {
    const p  = pts[hlIdx];
    const hx = tx(p.t);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(hx, PT); ctx.lineTo(hx, PT + cH); ctx.stroke();

    ctx.beginPath(); ctx.arc(hx, ty(p.wvHt), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#1e90ff'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();

    ctx.beginPath(); ctx.arc(hx, ty(p.swHt), 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#00d4aa'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
  }
}

function setupSwellChart(pts) {
  const canvas = document.getElementById('swell-chart-canvas');
  const tip    = document.getElementById('swell-chart-tip');
  if (!canvas || !tip) return;

  const PL = 32, PR = 6;
  const tStart = pts[0].t.getTime();
  const tEnd   = pts[pts.length - 1].t.getTime();
  const tRange = tEnd - tStart;

  function idxFromClientX(clientX) {
    const rect = canvas.getBoundingClientRect();
    const cW   = rect.width - PL - PR;
    const frac = Math.max(0, Math.min(1, (clientX - rect.left - PL) / cW));
    const tgt  = tStart + frac * tRange;
    let best = 0, bestD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.abs(pts[i].t.getTime() - tgt);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function showTip(clientX) {
    const i = idxFromClientX(clientX);
    const p = pts[i];
    drawSwellChart(canvas, pts, i);

    const rect  = canvas.getBoundingClientRect();
    const cW    = rect.width - PL - PR;
    const dotX  = PL + ((p.t.getTime() - tStart) / tRange) * cW;
    const tipW  = tip.offsetWidth || 140;
    tip.style.left = (dotX > cW / 2 ? Math.max(0, dotX - tipW - 8) : dotX + 10) + 'px';

    tip.innerHTML = `
      <div style="font-size:10px;color:#00d4aa;font-family:monospace;margin-bottom:3px">
        ${fmtTime(p.t)} ${p.t.toLocaleDateString([], { weekday: 'short' })}
      </div>
      <div style="font-size:12px;color:#1e90ff;font-family:monospace">
        Wave <b>${p.wvHt.toFixed(1)} ft</b> · ${p.per.toFixed(0)}s
      </div>
      <div style="font-size:11px;color:#00d4aa;font-family:monospace">
        Swell <b>${p.swHt.toFixed(1)} ft</b> · ${degToCompass(p.swDir)}
      </div>`;
    tip.style.display = 'block';
  }

  function hideTip() {
    tip.style.display = 'none';
    drawSwellChart(canvas, pts, null);
  }

  drawSwellChart(canvas, pts, null);

  canvas.addEventListener('touchstart', e => { e.preventDefault(); showTip(e.touches[0].clientX); }, { passive: false });
  canvas.addEventListener('touchmove',  e => { e.preventDefault(); showTip(e.touches[0].clientX); }, { passive: false });
  canvas.addEventListener('touchend',   hideTip);
  canvas.addEventListener('mousemove',  e => showTip(e.clientX));
  canvas.addEventListener('mouseleave', hideTip);
}

// ─── Swell breakdown (Surfline-style stacked rows) ────────────────────────────
function swellBreakdownHTML(swells) {
  const sorted = [...swells]
    .filter(s => s.ht !== null && s.ht !== undefined && s.ht > 0)
    .sort((a, b) => b.per - a.per); // longest period first (groundswell → windswell)

  if (!sorted.length) return '';

  const rows = sorted.map((s, i) => {
    const rotDeg = (s.dir + 180) % 360;
    return `
      <div style="display:flex;align-items:center;gap:10px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
        <span style="font-size:${i === 0 ? '16px' : '14px'};font-weight:${i === 0 ? '700' : '500'};color:var(--text-primary);font-family:monospace;min-width:52px">${s.ht.toFixed(1)}ft</span>
        <span style="font-size:${i === 0 ? '14px' : '13px'};color:var(--text-secondary);font-family:monospace;min-width:30px">${Math.round(s.per)}s</span>
        <span style="display:inline-block;transform:rotate(${rotDeg}deg);font-size:14px;line-height:1;color:#1e90ff">↑</span>
        <span style="font-size:13px;color:var(--text-secondary);font-family:monospace;min-width:36px">${degToCompass(s.dir)}</span>
        <span style="font-size:12px;color:var(--text-muted);font-family:monospace">${Math.round(s.dir)}°</span>
      </div>`;
  }).join('');

  return `
    <div style="margin-bottom:12px">
      <div style="font-size:9px;color:var(--text-muted);text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;font-family:monospace">Swell</div>
      ${rows}
    </div>`;
}

// ─── 2. Open-Meteo Marine (Swell Forecast) ────────────────────────────────────
async function loadSwell() {
  try {
    const url = `https://marine-api.open-meteo.com/v1/marine?latitude=${LAT()}&longitude=${LNG()}`
      + `&hourly=wave_height,wave_period,wave_direction,wind_wave_height,wind_wave_direction,wind_wave_period,swell_wave_height,swell_wave_period,swell_wave_direction,swell_wave_height_2,swell_wave_period_2,swell_wave_direction_2,swell_wave_height_3,swell_wave_period_3,swell_wave_direction_3`
      + `&wind_speed_unit=kn&length_unit=imperial&timezone=auto&forecast_days=2&models=best_match`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();

    const now = new Date();
    const hours = d.hourly.time;
    let idx = 0;
    for (let i = 0; i < hours.length; i++) {
      if (new Date(hours[i]) <= now) idx = i;
    }

    const wvHt  = d.hourly.wave_height[idx];
    const wvPer = d.hourly.wave_period[idx];
    const wvDir = d.hourly.wave_direction[idx];
    const swHt  = d.hourly.swell_wave_height[idx];
    const swPer = d.hourly.swell_wave_period[idx];
    const swDir = d.hourly.swell_wave_direction[idx];
    const sw2Ht  = d.hourly.swell_wave_height_2?.[idx] ?? null;
    const sw2Per = d.hourly.swell_wave_period_2?.[idx] ?? null;
    const sw2Dir = d.hourly.swell_wave_direction_2?.[idx] ?? null;
    const sw3Ht  = d.hourly.swell_wave_height_3?.[idx] ?? null;
    const sw3Per = d.hourly.swell_wave_period_3?.[idx] ?? null;
    const sw3Dir = d.hourly.swell_wave_direction_3?.[idx] ?? null;
    const wwHt  = d.hourly.wind_wave_height[idx];
    const wwPer = d.hourly.wind_wave_period[idx];
    const wwDir = d.hourly.wind_wave_direction[idx];

    const dirStr   = degToCompass(wvDir);

    const pts = [];
    for (let i = idx; i < hours.length && pts.length < 48; i++) {
      pts.push({
        t:    new Date(hours[i]),
        wvHt: d.hourly.wave_height[i] ?? 0,
        swHt: d.hourly.swell_wave_height[i] ?? 0,
        per:  d.hourly.wave_period[i] ?? 0,
        dir:  d.hourly.wave_direction[i] ?? 0,
        swDir: d.hourly.swell_wave_direction[i] ?? 0,
      });
    }

    const dirSamples = [];
    for (let i = 0; i < pts.length && dirSamples.length < 8; i++) {
      if (i === 0 || pts[i].t.getHours() % 3 === 0) dirSamples.push(pts[i]);
    }
    const dirRows = dirSamples.map(p => `
      <div style="display:flex;flex-direction:column;align-items:center;gap:2px;flex:1">
        <span style="font-size:9px;color:var(--text-muted);font-family:monospace">${fmtTime(p.t).replace(':00','')}</span>
        <span style="display:inline-block;transform:rotate(${p.dir + 180}deg);font-size:14px;line-height:1;color:#1e90ff">↑</span>
        <span style="font-size:9px;font-family:monospace;color:var(--text-muted)">${degToCompass(p.dir)}</span>
        <span style="font-size:10px;font-weight:bold;font-family:monospace;color:#1e90ff">${p.wvHt.toFixed(1)}</span>
        <span style="font-size:9px;font-family:monospace;color:#00d4aa">${p.per.toFixed(0)}s</span>
      </div>`).join('');

    const dirTable = `<div style="font-size:9px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;font-family:monospace">Swell Outlook · ft &amp; period</div>
      <div style="display:flex;justify-content:space-between;padding:6px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border);margin-bottom:8px">${dirRows}</div>`;

    const legend = `<div style="display:flex;gap:14px;margin-bottom:6px;font-size:10px;color:var(--text-muted);font-family:monospace">
      <span><span style="display:inline-block;width:16px;height:2px;background:#1e90ff;vertical-align:middle;margin-right:4px"></span>Wave (ft)</span>
      <span><span style="display:inline-block;width:16px;height:0;border-top:1.5px dashed #00d4aa;vertical-align:middle;margin-right:4px"></span>Swell (ft)</span>
    </div>`;

    setHTML('swell-body', `
      <div class="swell-compass">
        <div class="compass-rose" title="${wvDir}°">
          <span style="display:inline-block;transform:rotate(${wvDir + 180}deg);font-size:22px">↑</span>
        </div>
        <div>
          <div class="stat-row">
            <span class="stat-value" style="color:#1e90ff">${wvHt?.toFixed(1) ?? '—'}</span>
            <span class="stat-unit">ft</span>
          </div>
          <div class="stat-label">${wvPer?.toFixed(0) ?? '—'}s period · from ${dirStr} (${wvDir}°)</div>
        </div>
      </div>
      ${swellBreakdownHTML([
        { ht: swHt,  per: swPer,  dir: swDir  },
        { ht: sw2Ht, per: sw2Per, dir: sw2Dir },
        { ht: sw3Ht, per: sw3Per, dir: sw3Dir },
        { ht: wwHt,  per: wwPer,  dir: wwDir  },
      ])}
      <div class="divider"></div>
      ${legend}
      <div style="position:relative;margin-bottom:10px">
        <canvas id="swell-chart-canvas" height="110" style="width:100%;height:110px;display:block;touch-action:none;cursor:crosshair"></canvas>
        <div id="swell-chart-tip" style="display:none;position:absolute;top:6px;left:0;background:rgba(10,22,40,0.92);border:1px solid rgba(30,144,255,0.4);border-radius:6px;padding:6px 9px;pointer-events:none;min-width:130px;max-width:160px"></div>
      </div>
      ${dirTable}
      <div class="buoy-source" style="margin-top:6px"><a href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noopener" class="src-link">Open-Meteo Marine API ↗</a></div>
    `);
    setupSwellChart(pts);
  } catch (e) {
    setHTML('swell-body', errorHTML('Swell data unavailable: ' + e.message));
  }
}

// ─── 3. Open-Meteo Weather (Wind) ─────────────────────────────────────────────
async function loadWeather() {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT()}&longitude=${LNG()}`
      + `&hourly=wind_speed_10m,wind_gusts_10m,wind_direction_10m`
      + `&wind_speed_unit=kn&timezone=auto&forecast_days=2`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();

    const now = new Date();
    const hours = d.hourly.time;
    let idx = 0;
    for (let i = 0; i < hours.length; i++) {
      if (new Date(hours[i]) <= now) idx = i;
    }

    renderWind(d.hourly.wind_speed_10m[idx], d.hourly.wind_gusts_10m[idx], d.hourly.wind_direction_10m[idx]);
    renderWindForecast(d.hourly, idx);
  } catch (e) {
    setHTML('wind-body', errorHTML('Wind data unavailable: ' + e.message));
    setHTML('wind-forecast-body', errorHTML('Wind forecast unavailable'));
  }
}

function renderWindForecast(hourly, currentIdx) {
  const times  = hourly.time;
  const speeds = hourly.wind_speed_10m;
  const gusts  = hourly.wind_gusts_10m;
  const dirs   = hourly.wind_direction_10m;

  const pts = [];
  for (let i = currentIdx; i < times.length && pts.length < 48; i++) {
    pts.push({ t: new Date(times[i]), spd: speeds[i] ?? 0, gst: gusts[i] ?? 0, dir: dirs[i] ?? 0 });
  }
  if (pts.length < 2) { setHTML('wind-forecast-body', errorHTML('Not enough forecast data')); return; }

  const W = 320, H = 100, PL = 32, PR = 6, PT = 8, PB = 18;
  const cW = W - PL - PR, cH = H - PT - PB;

  const allVals = [...pts.map(p => p.spd), ...pts.map(p => p.gst)];
  const maxV = Math.max(...allVals, 5);
  const tStart = pts[0].t.getTime();
  const tEnd   = pts[pts.length - 1].t.getTime();
  const tRange = tEnd - tStart;

  const tx = t => PL + ((t.getTime() - tStart) / tRange) * cW;
  const ty = v => PT + (1 - v / maxV) * cH;

  const speedPts = pts.map(p => `${tx(p.t).toFixed(1)},${ty(p.spd).toFixed(1)}`).join(' ');
  const areaPath = `M${tx(pts[0].t).toFixed(1)},${ty(0).toFixed(1)} `
    + pts.map(p => `L${tx(p.t).toFixed(1)},${ty(p.spd).toFixed(1)}`).join(' ')
    + ` L${tx(pts[pts.length-1].t).toFixed(1)},${ty(0).toFixed(1)} Z`;
  const gustPts = pts.map(p => `${tx(p.t).toFixed(1)},${ty(p.gst).toFixed(1)}`).join(' ');

  const yStep = maxV <= 10 ? 5 : maxV <= 20 ? 10 : 15;
  let yLabels = '';
  for (let v = 0; v <= maxV; v += yStep) {
    yLabels += `<text x="${PL - 3}" y="${ty(v).toFixed(1)}" text-anchor="end" dominant-baseline="middle" fill="#607d8b" font-size="8" font-family="monospace">${v}</text>`;
    yLabels += `<line x1="${PL}" y1="${ty(v).toFixed(1)}" x2="${W - PR}" y2="${ty(v).toFixed(1)}" stroke="#1a2e45" stroke-width="0.5"/>`;
  }

  let xLabels = '';
  const now = new Date();
  for (const p of pts) {
    if (p.t.getHours() % 6 === 0) {
      const x = tx(p.t).toFixed(1);
      const label = p.t.getHours() === 0
        ? p.t.toLocaleDateString([], { weekday: 'short' })
        : p.t.getHours() + 'h';
      xLabels += `<line x1="${x}" y1="${PT}" x2="${x}" y2="${PT + cH}" stroke="#1a2e45" stroke-width="0.5"/>`;
      xLabels += `<text x="${x}" y="${H - 3}" text-anchor="middle" fill="#607d8b" font-size="8" font-family="monospace">${label}</text>`;
    }
  }

  const nowX = Math.max(PL, Math.min(W - PR, tx(now))).toFixed(1);
  const nowLine = `<line x1="${nowX}" y1="${PT}" x2="${nowX}" y2="${PT + cH}" stroke="rgba(255,255,255,0.2)" stroke-width="1" stroke-dasharray="3,3"/>
    <text x="${nowX}" y="${PT - 1}" text-anchor="middle" fill="rgba(255,255,255,0.3)" font-size="7" font-family="monospace">NOW</text>`;

  const svg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;margin-bottom:10px">
    ${yLabels}${xLabels}${nowLine}
    <path d="${areaPath}" fill="rgba(0,200,83,0.15)"/>
    <polyline points="${speedPts}" fill="none" stroke="#00c853" stroke-width="1.5" stroke-linejoin="round"/>
    <polyline points="${gustPts}"  fill="none" stroke="#ffeb3b" stroke-width="1"   stroke-linejoin="round" stroke-dasharray="3,2"/>
  </svg>`;

  const legend = `<div style="display:flex;gap:14px;margin-bottom:8px;font-size:10px;color:var(--text-muted);font-family:monospace">
    <span><span style="display:inline-block;width:16px;height:2px;background:#00c853;vertical-align:middle;margin-right:4px"></span>Speed</span>
    <span><span style="display:inline-block;width:16px;height:1px;background:#ffeb3b;vertical-align:middle;margin-right:4px;border-top:1px dashed #ffeb3b"></span>Gusts</span>
  </div>`;

  const dirSamples = [];
  for (let i = 0; i < pts.length && dirSamples.length < 8; i++) {
    if (i === 0 || pts[i].t.getHours() % 3 === 0) dirSamples.push(pts[i]);
  }

  const dirRows = dirSamples.map(p => {
    const spdColor = p.spd < 10 ? '#00c853' : p.spd < 20 ? '#1e90ff' : p.spd < 30 ? '#ffeb3b' : '#f44336';
    return `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;flex:1">
      <span style="font-size:9px;color:var(--text-muted);font-family:monospace">${fmtTime(p.t).replace(':00','')}</span>
      <span style="display:inline-block;transform:rotate(${p.dir + 180}deg);font-size:14px;line-height:1;color:#00c853">↑</span>
      <span style="font-size:9px;font-family:monospace;color:var(--text-muted)">${degToCompass(p.dir)}</span>
      <span style="font-size:10px;font-weight:bold;font-family:monospace;color:${spdColor}">${p.spd.toFixed(0)}</span>
    </div>`;
  }).join('');

  const dirTable = `<div style="font-size:9px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px;font-family:monospace">Direction Outlook · kts</div>
    <div style="display:flex;justify-content:space-between;padding:6px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border);margin-bottom:8px">${dirRows}</div>`;

  setHTML('wind-forecast-body', legend + svg + dirTable
    + `<div class="buoy-source"><a href="https://open-meteo.com/en/docs" target="_blank" rel="noopener" class="src-link">Open-Meteo Weather API ↗</a></div>`);
}

function renderWind(speedKts, gustKts, dir) {
  const [cls, desc] = windClass(speedKts);
  const dirStr = degToCompass(dir);

  const badgeColors = {
    'wind-calm':   ['#00c853', 'rgba(0,200,83,0.15)'],
    'wind-light':  ['#69f0ae', 'rgba(105,240,174,0.15)'],
    'wind-mod':    ['#ffeb3b', 'rgba(255,235,59,0.15)'],
    'wind-fresh':  ['#ff9800', 'rgba(255,152,0,0.15)'],
    'wind-strong': ['#f44336', 'rgba(244,67,54,0.15)'],
    'wind-gale':   ['#b71c1c', 'rgba(183,28,28,0.15)'],
  };
  const [bc, bb] = badgeColors[cls];
  setBadge('wind-badge', desc.toUpperCase(), bc, bb);

  setHTML('wind-body', `
    <div class="wind-dir-display">
      <div class="wind-arrow-circle">
        <span class="wind-arrow" style="transform:rotate(${dir + 180}deg)">↑</span>
      </div>
      <div class="wind-info">
        <div class="speed-row">
          <span class="speed ${cls}">${speedKts?.toFixed(0) ?? '—'}</span>
          <span class="unit">kts</span>
        </div>
        <div class="desc">from ${dirStr} (${dir}°) · Gusts ${gustKts?.toFixed(0) ?? '—'} kts</div>
      </div>
    </div>
    <div class="stats-grid-3">
      <div class="stat-cell">
        <div class="label">Speed</div>
        <div class="value small ${cls}">${speedKts?.toFixed(0) ?? '—'} kts</div>
        <div class="sub">${(speedKts * 1.15078)?.toFixed(0)} mph</div>
      </div>
      <div class="stat-cell">
        <div class="label">Gusts</div>
        <div class="value small">${gustKts?.toFixed(0) ?? '—'} kts</div>
      </div>
      <div class="stat-cell">
        <div class="label">From</div>
        <div class="value small">${dirStr}</div>
        <div class="sub">${dir}°</div>
      </div>
    </div>
    <div class="buoy-source" style="margin-top:6px"><a href="https://open-meteo.com/en/docs" target="_blank" rel="noopener" class="src-link">Open-Meteo Weather API ↗</a></div>
  `);
}

// ─── 4. Harmonic Tide Prediction — Papeete Reference (SHOM Constituents) ──────
// Tahiti has small mixed tides (~0.3–0.45m range). This uses classical harmonic
// analysis constituents from SHOM (Service Hydrographique et Océanographique de
// la Marine) for Papeete. Predictions are approximate (±10–15 min, ±3 cm).
// All spots on Tahiti use the same Papeete reference; Moorea ~2 min offset.

const TAHITI_CONSTITUENTS = [
  // { name, speed (°/hr), H (m), V0+u (°), g (phase lag °) }
  // V0+u computed at J2000.0 epoch (2000-01-01T12:00:00 UTC)
  // M2:  V0 = 2*(h_sun - s) = 2*(280.47 - 218.32) = 124.3°
  { name: 'M2', speed: 28.9841042, H: 0.079, V0: 124.3, g: 219 },
  // S2:  V0 = 0° (by definition)
  { name: 'S2', speed: 30.0000000, H: 0.053, V0:   0.0, g: 233 },
  // N2:  V0 = 2*(h_sun-s) + s - p = 124.3 + 218.32 - 83.35 = 259.3° → 259.3-360=-100.7
  { name: 'N2', speed: 28.4397295, H: 0.017, V0: 259.3, g: 195 },
  // K1:  V0 = h_sun + 90° = 280.47 + 90 = 10.47° (mod 360)
  { name: 'K1', speed: 15.0410686, H: 0.100, V0:  10.5, g: 194 },
  // O1:  V0 = h_sun - 2*s - 90° = 280.47 - 436.63 - 90 = -246.2° → 113.8°
  { name: 'O1', speed: 13.9430356, H: 0.055, V0: 113.8, g: 176 },
  // P1:  V0 = -h_sun + 90° = -280.47 + 90 = 169.5° (mod 360)
  { name: 'P1', speed: 14.9589314, H: 0.031, V0: 169.5, g: 194 },
  // K2:  V0 = 2*h_sun = 2*280.47 = 200.9° (mod 360)
  { name: 'K2', speed: 30.0821373, H: 0.014, V0: 200.9, g: 233 },
  // M4:  V0 = 2*M2_V0 = 248.6°
  { name: 'M4', speed: 57.9682084, H: 0.009, V0: 248.6, g:  60 },
];

// Mean water level above MLLW (chart datum) for Papeete, in meters
const TAHITI_Z0 = 0.19;

// J2000.0 epoch: 2000-01-01T12:00:00 UTC
const J2000_MS = 946728000000;

function tahitiTideHeight(dateMs) {
  // Hours since J2000.0
  const t = (dateMs - J2000_MS) / 3600000;
  let h = TAHITI_Z0;
  const DEG = Math.PI / 180;
  for (const c of TAHITI_CONSTITUENTS) {
    const arg = (c.speed * t + c.V0 - c.g) * DEG;
    h += c.H * Math.cos(arg);
  }
  return h; // meters above MLLW
}

// Find extrema in a height time series (returns array of { t, h, type: 'H'|'L' })
function findTideExtrema(pts) {
  const extrema = [];
  for (let i = 1; i < pts.length - 1; i++) {
    if (pts[i].h >= pts[i-1].h && pts[i].h >= pts[i+1].h) {
      extrema.push({ t: pts[i].t, h: pts[i].h, type: 'H' });
    } else if (pts[i].h <= pts[i-1].h && pts[i].h <= pts[i+1].h) {
      extrema.push({ t: pts[i].t, h: pts[i].h, type: 'L' });
    }
  }
  return extrema;
}

function loadTides() {
  try {
    const now = new Date();

    // Generate 30-minute resolution points for 24h window (6h back → 18h forward)
    const tStart = new Date(now.getTime() - 6 * 3600000);
    const tEnd   = new Date(now.getTime() + 18 * 3600000);
    const STEP   = 30 * 60000; // 30 min in ms

    const pts = [];
    for (let ms = tStart.getTime(); ms <= tEnd.getTime(); ms += STEP) {
      pts.push({ t: new Date(ms), h: tahitiTideHeight(ms) });
    }

    const nowH   = tahitiTideHeight(now.getTime());
    const nowHft = (nowH * 3.28084).toFixed(2);

    // Convert all pts to feet for display
    const ptsft = pts.map(p => ({ t: p.t, h: p.h * 3.28084 }));

    const extrema = findTideExtrema(pts); // still find extrema in meters, convert below
    const nextExtrema = extrema.filter(e => e.t > now);
    const trend = nextExtrema.length > 0
      ? (nextExtrema[0].type === 'H' ? '↑ Rising' : '↓ Falling')
      : '';

    // ── SVG tide chart (in feet) ────────────────────────────────────────────
    const W = 320, H = 110, PL = 30, PR = 8, PT = 12, PB = 20;
    const chartW = W - PL - PR, chartH = H - PT - PB;

    const allH  = ptsft.map(p => p.h);
    const minV  = Math.min(...allH) - 0.1;
    const maxV  = Math.max(...allH) + 0.1;
    const tRange = tEnd - tStart;

    const tx = t => PL + ((t - tStart) / tRange) * chartW;
    const ty = v => PT + (1 - (v - minV) / (maxV - minV)) * chartH;

    const ptArr = ptsft.map(p => [tx(p.t), ty(p.h)]);
    let pathD = `M ${ptArr[0][0].toFixed(1)},${ptArr[0][1].toFixed(1)}`;
    for (let i = 1; i < ptArr.length; i++) {
      const cpx = (ptArr[i-1][0] + ptArr[i][0]) / 2;
      pathD += ` C ${cpx.toFixed(1)},${ptArr[i-1][1].toFixed(1)} ${cpx.toFixed(1)},${ptArr[i][1].toFixed(1)} ${ptArr[i][0].toFixed(1)},${ptArr[i][1].toFixed(1)}`;
    }

    const fillD = pathD
      + ` L ${ptArr[ptArr.length-1][0].toFixed(1)},${(PT + chartH).toFixed(1)}`
      + ` L ${ptArr[0][0].toFixed(1)},${(PT + chartH).toFixed(1)} Z`;

    const nowX  = tx(now).toFixed(1);
    const nowY  = ty(nowH * 3.28084).toFixed(1);

    // Event markers (high/low, labeled in feet)
    const eventMarkers = extrema.map(e => {
      const eft  = e.h * 3.28084;
      const ex   = tx(e.t).toFixed(1);
      const ey   = ty(eft).toFixed(1);
      const isHigh = e.type === 'H';
      const color = isHigh ? '#9b6dff' : '#1e90ff';
      const labelY = isHigh ? (parseFloat(ey) - 8).toFixed(1) : (parseFloat(ey) + 14).toFixed(1);
      return `
        <circle cx="${ex}" cy="${ey}" r="3.5" fill="${color}" stroke="#0f1f3d" stroke-width="1.5"/>
        <text x="${ex}" y="${labelY}" text-anchor="middle" font-size="8" fill="${color}" font-weight="600">${eft.toFixed(2)}ft</text>`;
    }).join('');

    // X-axis labels every 6 hours
    let xLabels = '';
    for (let h2 = 0; h2 <= 24; h2 += 6) {
      const t2 = new Date(tStart.getTime() + h2 * 3600000);
      const x  = tx(t2).toFixed(1);
      const lbl = t2.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true }).replace(' ', '');
      xLabels += `<text x="${x}" y="${(H - 4).toFixed(1)}" text-anchor="middle" font-size="8" fill="#4a7a96">${lbl}</text>`;
    }

    // Y-axis labels (feet)
    const yMid = (minV + maxV) / 2;
    const yLabels = [minV + 0.1, yMid, maxV - 0.1].map(v => {
      const y = ty(v).toFixed(1);
      return `<text x="${(PL - 3).toFixed(1)}" y="${y}" text-anchor="end" dominant-baseline="middle" font-size="8" fill="#4a7a96">${v.toFixed(1)}</text>`;
    }).join('');

    const svg = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;overflow:visible">
        <defs>
          <linearGradient id="tideFillTahiti" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#1e90ff" stop-opacity="0.25"/>
            <stop offset="100%" stop-color="#1e90ff" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <path d="${fillD}" fill="url(#tideFillTahiti)"/>
        <path d="${pathD}" fill="none" stroke="#1e90ff" stroke-width="2" stroke-linejoin="round"/>
        <line x1="${nowX}" y1="${PT}" x2="${nowX}" y2="${PT + chartH}" stroke="#00d4aa" stroke-width="1.5" stroke-dasharray="3,3"/>
        <circle cx="${nowX}" cy="${nowY}" r="4" fill="#00d4aa" stroke="#0f1f3d" stroke-width="1.5"/>
        <text x="${nowX}" y="${(parseFloat(nowY) - 8).toFixed(1)}" text-anchor="middle" font-size="8" fill="#00d4aa" font-weight="700">${nowHft}ft</text>
        ${eventMarkers}
        ${xLabels}
        ${yLabels}
      </svg>`;

    // Today's tide schedule
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd   = new Date(todayStart.getTime() + 24 * 3600000);

    // Generate finer resolution for extrema accuracy
    const finePts = [];
    for (let ms = todayStart.getTime(); ms <= todayEnd.getTime(); ms += 10 * 60000) {
      finePts.push({ t: new Date(ms), h: tahitiTideHeight(ms) });
    }
    const todayExtrema = findTideExtrema(finePts);

    const scheduleHTML = todayExtrema.map(e => {
      const isHigh = e.type === 'H';
      const eft = (e.h * 3.28084).toFixed(2);
      return `
        <div class="tide-event">
          <span class="type-badge ${isHigh ? 'high' : 'low'}">${isHigh ? 'High' : 'Low'}</span>
          <span class="time">${fmtTime(e.t)}</span>
          <span class="height">${eft} ft</span>
        </div>`;
    }).join('');

    setHTML('tides-body', `
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px">
        <span style="font-size:22px;font-weight:700;color:#1e90ff">${nowHft}<span style="font-size:12px;color:var(--text-muted)"> ft</span></span>
        <span style="font-size:12px;color:var(--text-secondary)">${trend}</span>
      </div>
      ${svg}
      <div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin:10px 0 5px">Today's Schedule</div>
      <div class="tide-schedule">${scheduleHTML || '<div class="error-msg">No events computed</div>'}</div>
      <div class="buoy-source" style="margin-top:8px">
        <span style="color:var(--text-muted);font-size:10px">Approx · Papeete harmonic model (SHOM) · </span>
        <a href="https://maree.shom.fr/" target="_blank" rel="noopener" class="src-link">Official SHOM tides ↗</a>
      </div>
    `);
  } catch (e) {
    setHTML('tides-body', errorHTML('Tide prediction error: ' + e.message));
  }
}

// ─── Refresh all ──────────────────────────────────────────────────────────────
async function refreshAll() {
  if (!ACTIVE) return;

  const btn = document.getElementById('refreshBtn');
  btn.classList.add('spinning');
  setHTML('lastUpdated', 'Updating…');

  setHTML('buoy-body',          loadingHTML());
  setHTML('swell-body',         loadingHTML());
  setHTML('wind-body',          loadingHTML());
  setHTML('wind-forecast-body', loadingHTML());
  setHTML('tides-body',         loadingHTML());

  // Tides are synchronous (local computation) — run immediately
  loadTides();

  await Promise.allSettled([
    loadBuoy(),
    loadSwell(),
    loadWeather(),
  ]);

  btn.classList.remove('spinning');
  setHTML('lastUpdated', `Updated ${fmtTime(new Date())}`);
}

// ─── Init ─────────────────────────────────────────────────────────────────────
loadSpots();

if (SAVED_SPOTS.length === 0) {
  openSpotEditor(false);
} else {
  const savedActiveId = localStorage.getItem('tahiti_active_spot');
  ACTIVE = SAVED_SPOTS.find(s => s.id === savedActiveId) || SAVED_SPOTS[0];
  renderLocationPills();
  updateSubtitle();
  refreshAll();
}

// Auto-refresh every 10 minutes
setInterval(refreshAll, 10 * 60 * 1000);
