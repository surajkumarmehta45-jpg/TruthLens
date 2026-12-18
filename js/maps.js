// Drawing the India map and the city metro maps as SVG.

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------- India map ----------

const INDIA_W = 400;
// a few labels would overlap, so move them a bit
const LABEL_OFFSET = {
  "Mumbai": [-8, -4, "end"],
  "Navi Mumbai": [9, 0],
  "Pune": [-8, 12, "end"],
  "Jaipur": [-8, 4, "end"],
  "Agra": [-6, 12, "end"],
  "Kanpur": [6, 14],
  "Ahmedabad": [-8, 4, "end"],
  "Bhopal": [0, -8, "middle"],
  "Indore": [0, 16, "middle"],
  "Bengaluru": [-9, 4, "end"],
  "Kochi": [-8, 4, "end"]
};

function indiaProjection() {
  let minLon = 999, maxLon = -999, minLat = 999, maxLat = -999;
  INDIA_OUTLINE.forEach(function (ring) {
    ring.forEach(function (p) {
      minLon = Math.min(minLon, p[0]); maxLon = Math.max(maxLon, p[0]);
      minLat = Math.min(minLat, p[1]); maxLat = Math.max(maxLat, p[1]);
    });
  });
  const k = Math.cos(22 * Math.PI / 180);
  const scale = INDIA_W / ((maxLon - minLon) * k);
  return {
    width: INDIA_W,
    height: Math.round((maxLat - minLat) * scale),
    x: function (lon) { return (lon - minLon) * k * scale; },
    y: function (lat) { return (maxLat - lat) * scale; }
  };
}

function drawIndia(svg, cities, selected, onPick) {
  const p = indiaProjection();
  const pad = 10;
  svg.setAttribute("viewBox", (-pad) + " " + (-pad) + " " + (p.width + pad * 2) + " " + (p.height + pad * 2));

  let html = "";
  INDIA_OUTLINE.forEach(function (ring) {
    const d = ring.map(function (pt, i) {
      return (i === 0 ? "M" : "L") + p.x(pt[0]).toFixed(1) + "," + p.y(pt[1]).toFixed(1);
    }).join("") + "Z";
    html += '<path d="' + d + '" fill="#eef2e6" stroke="#8a9a7a" stroke-width="1"/>';
  });

  cities.forEach(function (c, i) {
    const x = p.x(c.lon), y = p.y(c.lat);
    const r = 3 + Math.sqrt(c.stations.length) / 3;
    const isSel = c.name === selected;
    const off = LABEL_OFFSET[c.name] || [8, 4, "start"];
    html += '<g class="city-dot" data-i="' + i + '" style="cursor:pointer">' +
      '<title>' + escapeHtml(c.name) + ": " + c.stations.length + ' stations</title>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + (isSel ? "#ff9933" : "#0b3d7a") +
      '" stroke="#fff" stroke-width="1.5"/>' +
      '<text x="' + (x + off[0]) + '" y="' + (y + off[1]) + '" text-anchor="' + (off[2] || "start") +
      '" font-size="' + (isSel ? 13 : 10) + '" font-weight="' + (isSel ? "bold" : "normal") +
      '" fill="#222" stroke="#fff" stroke-width="3" paint-order="stroke">' + escapeHtml(c.name) + '</text>' +
      '</g>';
  });

  svg.innerHTML = html;
  svg.querySelectorAll(".city-dot").forEach(function (g) {
    g.addEventListener("click", function () { onPick(parseInt(g.getAttribute("data-i"))); });
  });
}

// ---------- city map ----------

const MAP_W = 900;

// station position in map units (1 unit is about 1 metre)
function cityPoints(city) {
  const lat0 = city.lat * Math.PI / 180;
  return city.stations.map(function (s) {
    return {
      x: s.lon * Math.PI / 180 * Math.cos(lat0) * 6371000,
      y: -s.lat * Math.PI / 180 * 6371000
    };
  });
}

const MAP_RATIO = 1.5; // width / height of the city map

// a view that shows all the given stations: { cx, cy, w } in map units
function fitView(city, stationList) {
  const pts = cityPoints(city);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  stationList.forEach(function (i) {
    minX = Math.min(minX, pts[i].x); maxX = Math.max(maxX, pts[i].x);
    minY = Math.min(minY, pts[i].y); maxY = Math.max(maxY, pts[i].y);
  });
  const w = Math.max(maxX - minX, (maxY - minY) * MAP_RATIO, 3000) * 1.15;
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: w };
}

// route = { steps, from, to } or null
function drawCity(svg, city, graph, route, view, onStationClick) {
  const pts = cityPoints(city);

  const w = view.w, h = view.w / MAP_RATIO;
  const vx = view.cx - w / 2, vy = view.cy - h / 2;
  svg.setAttribute("viewBox", vx + " " + vy + " " + w + " " + h);

  const u = w / MAP_W; // one screen pixel (roughly) in map units
  const faded = route ? 0.18 : 1;
  let html = "";

  // all lines
  city.lines.forEach(function (line) {
    line.services.forEach(function (stops) {
      const d = stops.map(function (s) { return pts[s].x + "," + pts[s].y; }).join(" ");
      html += '<polyline points="' + d + '" fill="none" stroke="' + line.color + '" stroke-width="' + (4 * u) +
        '" stroke-linejoin="round" stroke-linecap="round" opacity="' + faded + '"/>';
    });
  });

  // walking links
  city.walk.forEach(function (wl) {
    html += '<line x1="' + pts[wl[0]].x + '" y1="' + pts[wl[0]].y + '" x2="' + pts[wl[1]].x + '" y2="' + pts[wl[1]].y +
      '" stroke="#777" stroke-width="' + (2 * u) + '" stroke-dasharray="' + (3 * u) + '" opacity="' + faded + '"/>';
  });

  // the route on top
  const onRoute = {};
  const labels = {};
  if (route) {
    route.steps.forEach(function (s) {
      if (s.type === "ride") {
        const color = city.lines[s.line].color;
        const d = s.stations.map(function (i) { return pts[i].x + "," + pts[i].y; }).join(" ");
        html += '<polyline points="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + (8 * u) +
          '" stroke-linejoin="round" stroke-linecap="round"/>';
        s.stations.forEach(function (i) { onRoute[i] = color; });
        labels[s.stations[0]] = true;
        labels[s.stations[s.stations.length - 1]] = true;
      } else {
        html += '<line x1="' + pts[s.from].x + '" y1="' + pts[s.from].y + '" x2="' + pts[s.to].x + '" y2="' + pts[s.to].y +
          '" stroke="#444" stroke-width="' + (3 * u) + '" stroke-dasharray="' + (4 * u) + '"/>';
        onRoute[s.from] = onRoute[s.from] || "#444";
        onRoute[s.to] = onRoute[s.to] || "#444";
        labels[s.from] = true;
        labels[s.to] = true;
      }
    });
  }

  // more names are shown as you zoom in (w is the map width in metres)
  const minor = {};
  city.lines.forEach(function (line) {
    line.services.forEach(function (s) { minor[s[0]] = true; minor[s[s.length - 1]] = true; });
  });
  if (w < 40000) {
    graph.linesAt.forEach(function (ls, i) { if (ls.length > 1) minor[i] = true; });
  }
  if (w < 12000) {
    city.stations.forEach(function (_, i) { minor[i] = true; });
  }
  if (route && w >= 12000) {
    // keep the route map clean when zoomed out
    Object.keys(minor).forEach(function (k) { delete minor[k]; });
  }

  // station dots
  city.stations.forEach(function (st, i) {
    const big = graph.linesAt[i].length > 1;
    let r = (big ? 4 : 2.6) * u;
    let stroke = "#555", op = faded, fill = "#fff", sw = 1.2 * u;
    if (onRoute[i]) { r = 4.5 * u; stroke = onRoute[i]; op = 1; sw = 2 * u; }
    if (route && i === route.from) { r = 8 * u; fill = "#138808"; stroke = "#fff"; }
    if (route && i === route.to) { r = 8 * u; fill = "#c62828"; stroke = "#fff"; }
    html += '<circle class="stn" data-i="' + i + '" cx="' + pts[i].x + '" cy="' + pts[i].y + '" r="' + r +
      '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" opacity="' + (op < 1 ? 0.5 : 1) + '">' +
      '<title>' + escapeHtml(st.name) + '</title></circle>';
  });

  // labels (route stations are bigger and drawn last so they stay on top)
  function label(i, size, bold, color) {
    // labels near the right edge go on the left side of the dot
    const leftSide = pts[i].x > vx + w * 0.75;
    return '<text x="' + (pts[i].x + (leftSide ? -7 : 7) * u) + '" y="' + (pts[i].y - 5 * u) +
      '" text-anchor="' + (leftSide ? "end" : "start") + '" font-size="' + (size * u) +
      '" font-weight="' + (bold ? "bold" : "normal") + '" fill="' + color + '" stroke="#fff" stroke-width="' + (3 * u) +
      '" paint-order="stroke" pointer-events="none">' + escapeHtml(city.stations[i].name) + '</text>';
  }
  Object.keys(minor).forEach(function (k) {
    if (!labels[k]) html += label(parseInt(k), 10, false, route ? "#777" : "#333");
  });
  Object.keys(labels).forEach(function (k) {
    html += label(parseInt(k), 13, true, "#111");
  });

  svg.innerHTML = html;
  svg.querySelectorAll(".stn").forEach(function (c) {
    c.addEventListener("click", function () { onStationClick(parseInt(c.getAttribute("data-i"))); });
  });
}
