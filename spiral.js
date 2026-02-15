// spiral.js — robust version for spiral2.svg
// Requires the SVG to be INLINED in index.html and contain:
// <path id="spiralPath" class="st0" d="..."/>

const SEGMENTS = 1440; // 1 per minute
const START_OFFSET_MINUTES = 0;

const COLOR_FUTURE = "#E6E6E6"; // light gray
const COLOR_SLEEP  = "#565656"; // dark gray

function minuteTempFromHourly(hourlyTempsF, minuteIndex) {
  const h = Math.floor(minuteIndex / 60);
  const t = (minuteIndex % 60) / 60;
  const a = hourlyTempsF[h] ?? hourlyTempsF[Math.min(h, 23)];
  const b = hourlyTempsF[Math.min(h + 1, 23)] ?? a;
  return a + (b - a) * t;
}

function parseHHMM(str) {
  const [hh, mm] = str.split(":").map(Number);
  return (hh * 60 + mm) % 1440;
}

function minutesSinceMidnight(d = new Date()) {
  return d.getHours() * 60 + d.getMinutes();
}

function normalizeMinutes(min) {
  return (min + 1440) % 1440;
}

function tempToColor(tempF) {
  const minT = 20;
  const maxT = 95;
  const t = Math.max(0, Math.min(1, (tempF - minT) / (maxT - minT)));

  // blue (cold) -> green -> yellow -> red (hot)
  const stops = [
    { t: 0.00, h: 205, s: 85, l: 55 }, // blue
    { t: 0.45, h: 160, s: 75, l: 50 }, // green-teal
    { t: 0.70, h: 55,  s: 90, l: 55 }, // yellow
    { t: 1.00, h: 10,  s: 90, l: 55 }, // red
  ];

  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i].t && t <= stops[i + 1].t) {
      a = stops[i]; b = stops[i + 1];
      break;
    }
  }

  const u = (t - a.t) / (b.t - a.t);
  const h = a.h + (b.h - a.h) * u;
  const s = a.s + (b.s - a.s) * u;
  const l = a.l + (b.l - a.l) * u;

  return `hsl(${h}, ${s}%, ${l}%)`;
}


function minuteIsAsleep(minute, bedMin, wakeMin) {
  if (bedMin === wakeMin) return false;

  if (bedMin < wakeMin) {
    return minute >= bedMin && minute < wakeMin;
  }

  // sleep wraps midnight
  return minute >= bedMin || minute < wakeMin;
}

function renderSpiral({
  hourlyTempsF,
  bedtimeHHMM,
  wakeTimeHHMM,
  now = new Date(),
} = {}) {
  const basePath = document.querySelector("#spiralPath");
  if (!basePath) {
    throw new Error("Could not find #spiralPath. Make sure the SVG is pasted inline in index.html.");
  }

  const svg = basePath.closest("svg");
  if (!svg) throw new Error("Could not find parent <svg> for #spiralPath.");

  // Remove previous render
  svg.querySelectorAll(".seg").forEach(n => n.remove());
  svg.querySelectorAll(".now-marker").forEach(n => n.remove());

  // Hide base path (keep it for length math)
  basePath.setAttribute("visibility", "hidden");

  const totalLen = basePath.getTotalLength();
  const segLen = totalLen / SEGMENTS;

  const nowMin = normalizeMinutes(minutesSinceMidnight(now) + START_OFFSET_MINUTES);

  const bedMin = normalizeMinutes(parseHHMM(bedtimeHHMM) + START_OFFSET_MINUTES);
  const wakeMin = normalizeMinutes(parseHHMM(wakeTimeHHMM) + START_OFFSET_MINUTES);

  // Pull stroke-width from original class/CSS so segments remain thick
  const computed = getComputedStyle(basePath);
  const strokeWidth = computed.strokeWidth || "55px";

function makeSeg(m, stroke) {
  const seg = basePath.cloneNode(true);
  seg.removeAttribute("id");
  seg.removeAttribute("class");
  seg.setAttribute("class", "seg");
  seg.setAttribute("visibility", "visible");

  seg.setAttribute("fill", "none");
  seg.setAttribute("stroke-linecap", "round");
  seg.setAttribute("stroke-linejoin", "round");
  seg.setAttribute("stroke-miterlimit", "10");
  seg.setAttribute("stroke-width", strokeWidth);

  const start = m * segLen;
  seg.setAttribute("stroke-dasharray", `${segLen} ${totalLen}`);
  seg.setAttribute("stroke-dashoffset", `${-start}`);
  seg.setAttribute("stroke", stroke);

  return seg;
}

// 1) FUTURE (bottom layer)
for (let m = 0; m < SEGMENTS; m++) {
  if (m > nowMin) svg.appendChild(makeSeg(m, COLOR_FUTURE));
}

// 2) SLEEP (middle layer)
for (let m = 0; m <= nowMin; m++) {
  if (minuteIsAsleep(m, bedMin, wakeMin)) svg.appendChild(makeSeg(m, COLOR_SLEEP));
}

// 3) AWAKE TEMP (top layer)
for (let m = 0; m <= nowMin; m++) {
  if (!minuteIsAsleep(m, bedMin, wakeMin)) {
    const temp = minuteTempFromHourly(hourlyTempsF, m);
    svg.appendChild(makeSeg(m, tempToColor(temp)));
  }
}

// Now marker (MATCHES SEGMENT TIME MAPPING)
const posLen = nowMin * segLen;                 // same mapping as segments
const pt = basePath.getPointAtLength(posLen);

const marker = document.createElementNS("http://www.w3.org/2000/svg", "circle");
marker.setAttribute("class", "now-marker");
marker.setAttribute("cx", String(pt.x));
marker.setAttribute("cy", String(pt.y));
marker.setAttribute("r", "8");
marker.setAttribute("fill", "#111");
svg.appendChild(marker);

  // Debug counts (super helpful)
  console.log("Rendered segments:", svg.querySelectorAll(".seg").length, "nowMin:", nowMin);
}


// Fetch real hourly temps and render spiral
async function loadWeatherAndRender() {
  const pos = await new Promise(resolve =>
    navigator.geolocation.getCurrentPosition(
      resolve,
      () => resolve({ coords: { latitude: 40.44, longitude: -79.99 } })
    )
  );

  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;

  // CHANGE THIS LINE to use your backend
  const res = await fetch(`http://localhost:5050/api/hourly?lat=${lat}&lon=${lon}&days=1&unit=fahrenheit`);
  const data = await res.json();
  const hourlyTemps = data.hourly_temps;

  renderSpiral({
    hourlyTempsF: hourlyTemps,
    bedtimeHHMM: "23:30",
    wakeTimeHHMM: "07:15",
  });
}

window.addEventListener("DOMContentLoaded", loadWeatherAndRender);
