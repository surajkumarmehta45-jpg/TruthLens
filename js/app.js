// Page logic: choosing city and stations, showing the route.

const citySelect = document.getElementById("citySelect");
const fromSelect = document.getElementById("fromSelect");
const toSelect = document.getElementById("toSelect");
const formMsg = document.getElementById("formMsg");
const cityMap = document.getElementById("cityMap");
const routeMapBtn = document.getElementById("routeMapBtn");

// cities in A to Z order
const cities = METRO_DATA.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });

let city = null;
let graph = null;
let currentRoute = null;
let view = null;      // part of the city map on screen
let fullView = null;  // view that shows the whole city

function shortLineName(name) {
  return name.replace(" Line", "");
}

// ---------- city and station lists ----------

function fillCities() {
  cities.forEach(function (c, i) {
    const opt = document.createElement("option");
    opt.value = i;
    opt.textContent = c.name + " (" + c.lines.length + (c.lines.length > 1 ? " lines)" : " line)");
    citySelect.appendChild(opt);
  });
  document.getElementById("cityCount").textContent =
    cities.length + " cities with a running metro. Click a dot to pick a city.";
}

function fillStations() {
  const order = city.stations.map(function (_, i) { return i; });
  order.sort(function (a, b) { return city.stations[a].name.localeCompare(city.stations[b].name); });

  [fromSelect, toSelect].forEach(function (sel, n) {
    sel.innerHTML = '<option value="">' + (n === 0 ? "Select boarding station" : "Select destination station") + "</option>";
    order.forEach(function (i) {
      const lines = graph.linesAt[i].map(function (l) { return shortLineName(city.lines[l].name); });
      const opt = document.createElement("option");
      opt.value = i;
      opt.textContent = city.stations[i].name + " (" + lines.join(", ") + ")";
      sel.appendChild(opt);
    });
  });
}

function fillLineList() {
  const list = document.getElementById("lineList");
  list.innerHTML = "";
  city.lines.forEach(function (line) {
    // the longest service shows the two ends of the line
    let longest = line.services[0];
    line.services.forEach(function (s) { if (s.length > longest.length) longest = s; });
    const count = {};
    line.services.forEach(function (s) { s.forEach(function (i) { count[i] = true; }); });

    const li = document.createElement("li");
    li.innerHTML = '<span class="swatch" style="background:' + line.color + '"></span>' +
      "<b>" + escapeHtml(line.name) + "</b> <small>" +
      escapeHtml(city.stations[longest[0]].name) + " to " +
      escapeHtml(city.stations[longest[longest.length - 1]].name) + ", " +
      Object.keys(count).length + " stations</small>";
    list.appendChild(li);
  });
}

function selectCity(index) {
  city = cities[index];
  graph = buildGraph(city);
  citySelect.value = index;
  currentRoute = null;

  fillStations();
  fillLineList();
  document.getElementById("mapTitle").textContent = city.name + " metro map";
  document.getElementById("result").classList.add("hidden");
  routeMapBtn.classList.add("hidden");
  fullView = fitView(city, city.stations.map(function (_, i) { return i; }));
  view = fitView(city, mainArea());
  formMsg.textContent = "Tip: you can also click stations on the city map below.";

  drawIndia(document.getElementById("indiaMap"), cities, city.name, selectCity);
  redrawCityMap();
}

// stations within 25 km of the middle of the city, so far away lines
// (like Meerut in Delhi NCR) do not make the first view too small
function mainArea() {
  const lats = city.stations.map(function (s) { return s.lat; }).sort();
  const lons = city.stations.map(function (s) { return s.lon; }).sort();
  const mid = { lat: lats[Math.floor(lats.length / 2)], lon: lons[Math.floor(lons.length / 2)] };
  const list = [];
  city.stations.forEach(function (s, i) {
    if (distanceMetres(mid, s) < 25000) list.push(i);
  });
  return list;
}

function redrawCityMap() {
  drawCity(cityMap, city, graph, currentRoute, view, stationClicked);
}

function showRouteArea() {
  let list = [];
  currentRoute.steps.forEach(function (s) {
    if (s.type === "ride") list = list.concat(s.stations);
    else list.push(s.from, s.to);
  });
  view = fitView(city, list);
  redrawCityMap();
}

function zoomMap(factor) {
  view.w = Math.min(Math.max(view.w * factor, 2000), fullView.w * 1.5);
  redrawCityMap();
}

// clicking a station on the map fills From first, then To
function stationClicked(i) {
  if (dragMoved) return;
  if (fromSelect.value === "" || (fromSelect.value !== "" && toSelect.value !== "")) {
    fromSelect.value = i;
    toSelect.value = "";
    formMsg.textContent = "Boarding station set to " + city.stations[i].name + ". Now pick the destination.";
  } else {
    toSelect.value = i;
    showRoute();
  }
}

// ---------- showing the route ----------

function lineTag(line) {
  return '<span class="line-tag" style="background:' + line.color + '">' + escapeHtml(line.name) + "</span>";
}

// "the Blue Line" but just "Line 3"
function theLine(line) {
  return (/Line/.test(line.name) && !/^Line/.test(line.name) ? "the " : "") + escapeHtml(line.name);
}

function stationName(i) {
  return "<b>" + escapeHtml(city.stations[i].name) + "</b>";
}

// "Ticket: about Rs 32 (8.4 km on Delhi Metro)"
function ticketText(t, isFirst) {
  return (isFirst ? "Ticket" : "New ticket needed") + ": about <b>&#8377;" + t.fare + "</b> (" +
    t.km.toFixed(1) + " km on " + escapeHtml(t.system) + ")";
}

function fareNote(fare) {
  let text = "Fares are for a normal token or QR ticket on a weekday. Smart cards and Sundays are often cheaper.";
  if (fare.tickets.length > 1) {
    text += " This trip uses " + fare.tickets.length + " different operators, so you pay each one separately.";
  }
  if (!fare.exact) {
    text += " The fare chart for part of this trip could not be fully checked, so treat it as a rough estimate.";
  }
  return text;
}

function showRoute() {
  const from = parseInt(fromSelect.value);
  const to = parseInt(toSelect.value);

  if (isNaN(from) || isNaN(to)) {
    formMsg.textContent = "Please select both stations.";
    return;
  }
  if (from === to) {
    formMsg.textContent = "Boarding and destination station are the same.";
    return;
  }

  const result = findRoute(graph, from, to);
  if (!result) {
    formMsg.textContent = "Sorry, these two stations are not connected by metro.";
    return;
  }
  formMsg.textContent = "";

  const steps = makeSteps(city, result.path);
  currentRoute = { steps: steps, from: from, to: to };

  // summary
  let stops = 0, rides = 0;
  steps.forEach(function (s) {
    if (s.type === "ride") {
      stops += s.stations.length - 1;
      rides++;
    }
  });
  const changes = rides - 1;
  const fare = routeFare(city, steps);
  const ticketAt = {};
  fare.tickets.forEach(function (t) { ticketAt[t.firstStep] = t; });
  document.getElementById("summary").innerHTML =
    "About <b>" + Math.round(result.minutes) + " min</b> &middot; " +
    stops + (stops === 1 ? " stop" : " stops") + " &middot; " +
    (changes === 0 ? "no change" : changes + (changes === 1 ? " change" : " changes")) +
    " &middot; Fare about <b>&#8377;" + fare.total + "</b>";
  document.getElementById("fareNote").textContent = fareNote(fare);

  // steps
  const ol = document.getElementById("steps");
  let html = '<li class="start"><p>Start at ' + stationName(from) + " metro station.</p></li>";
  let prevRide = null;

  steps.forEach(function (s, idx) {
    if (s.type === "walk") {
      const m = distanceMetres(city.stations[s.from], city.stations[s.to]);
      html += '<li class="walk"><p><b>Walk</b> from ' + stationName(s.from) + " to " + stationName(s.to) +
        " station, about " + Math.round(m / 10) * 10 + " m. Follow the signs for the connecting walkway.</p></li>";
      prevRide = null;
      return;
    }

    const line = city.lines[s.line];
    const first = s.stations[0];
    const last = s.stations[s.stations.length - 1];
    const n = s.stations.length - 1;

    if (prevRide && prevRide.line !== s.line) {
      html += '<li class="change"><p><b>Change line</b> at ' + stationName(first) +
        ". Follow the signs for " + theLine(line) + ".</p></li>";
    } else if (prevRide && prevRide.line === s.line) {
      html += '<li class="change"><p><b>Change train</b> at ' + stationName(first) + ". Stay on " +
        theLine(line) + " but take a train going the other way or on the other branch.</p></li>";
    }

    const middle = s.stations.slice(1, -1).map(function (i) { return escapeHtml(city.stations[i].name); });
    html += '<li style="border-left-color:' + line.color + '">' +
      "<p>" + lineTag(line) + "</p>" +
      (ticketAt[idx] ? '<p class="ticket">' + ticketText(ticketAt[idx], ticketAt[idx] === fare.tickets[0]) + "</p>" : "") +
      "<p>Board at " + stationName(first) + ", platform for trains <b>towards " +
      escapeHtml(city.stations[s.towards].name) + "</b>.</p>" +
      "<p>Ride " + n + (n === 1 ? " stop" : " stops") + " and get off at " + stationName(last) + ".</p>" +
      (middle.length > 0
        ? "<details><summary>Show stations on the way</summary>" + middle.join(", ") + "</details>"
        : "") +
      "</li>";
    prevRide = s;
  });

  html += '<li class="end"><p>You have reached ' + stationName(to) + ". Use the exit signs to leave the station.</p></li>";
  ol.innerHTML = html;

  document.getElementById("result").classList.remove("hidden");
  routeMapBtn.classList.remove("hidden");
  showRouteArea();
  document.getElementById("result").scrollIntoView({ behavior: "smooth" });
}

// ---------- my location ----------

function useMyLocation() {
  if (!navigator.geolocation) {
    formMsg.textContent = "Your browser does not support location.";
    return;
  }
  formMsg.textContent = "Finding your location...";
  navigator.geolocation.getCurrentPosition(function (pos) {
    const me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    let best = null;
    cities.forEach(function (c, ci) {
      c.stations.forEach(function (s, si) {
        const d = distanceMetres(me, s);
        if (!best || d < best.d) best = { d: d, ci: ci, si: si };
      });
    });
    if (best.d > 30000) {
      formMsg.textContent = "No metro station found near you (nearest is " + Math.round(best.d / 1000) + " km away).";
      return;
    }
    selectCity(best.ci);
    fromSelect.value = best.si;
    formMsg.textContent = "Nearest station: " + city.stations[best.si].name + ", about " +
      (best.d < 1000 ? Math.round(best.d) + " m" : (best.d / 1000).toFixed(1) + " km") + " away.";
  }, function () {
    formMsg.textContent = "Could not get your location. Please allow location access.";
  });
}

// ---------- events ----------

citySelect.addEventListener("change", function () { selectCity(parseInt(citySelect.value)); });
document.getElementById("findBtn").addEventListener("click", showRoute);
document.getElementById("locateBtn").addEventListener("click", useMyLocation);
document.getElementById("swapBtn").addEventListener("click", function () {
  const f = fromSelect.value;
  fromSelect.value = toSelect.value;
  toSelect.value = f;
});
// map controls
document.getElementById("zoomInBtn").addEventListener("click", function () { zoomMap(1 / 1.5); });
document.getElementById("zoomOutBtn").addEventListener("click", function () { zoomMap(1.5); });
document.getElementById("fullMapBtn").addEventListener("click", function () {
  view = Object.assign({}, fullView);
  redrawCityMap();
});
routeMapBtn.addEventListener("click", showRouteArea);

// drag the map to move it
let drag = null;
let dragMoved = false;
cityMap.addEventListener("pointerdown", function (e) {
  drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
  dragMoved = false;
});
window.addEventListener("pointermove", function (e) {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true;
  if (!dragMoved) return;
  const scale = view.w / cityMap.clientWidth; // map units per pixel
  view.cx = drag.cx - dx * scale;
  view.cy = drag.cy - dy * scale;
  redrawCityMap();
});
window.addEventListener("pointerup", function () {
  drag = null;
  setTimeout(function () { dragMoved = false; }, 0);
});

// pinch on a trackpad or ctrl + mouse wheel to zoom
cityMap.addEventListener("wheel", function (e) {
  if (!e.ctrlKey) return;
  e.preventDefault();
  zoomMap(e.deltaY > 0 ? 1.15 : 1 / 1.15);
}, { passive: false });

// start with Delhi NCR
fillCities();
selectCity(cities.findIndex(function (c) { return c.name === "Delhi NCR"; }));
