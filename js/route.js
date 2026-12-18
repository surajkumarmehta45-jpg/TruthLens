// Route finding for one city.
// Each "node" in the graph is a station on a particular line, written as "station|line".
// That way changing lines at a station can have its own cost.

const CHANGE_MINUTES = 5;   // time added for changing lines
const WALK_SPEED = 70;      // metres per minute
const STOP_MINUTES = 0.5;   // time the train waits at each station

function distanceMetres(a, b) {
  const x = (b.lon - a.lon) * Math.PI / 180 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
  const y = (b.lat - a.lat) * Math.PI / 180;
  return 6371000 * Math.sqrt(x * x + y * y);
}

function lineSpeed(line) {
  // Namo Bharat (RRTS) trains are much faster than normal metro
  return line.name.indexOf("Namo Bharat") >= 0 ? 80 : 34; // km per hour
}

// Build the graph once for a city
function buildGraph(city) {
  const adj = {};
  const linesAt = city.stations.map(function () { return []; });

  function addEdge(from, to, minutes, type) {
    if (!adj[from]) adj[from] = [];
    adj[from].push({ to: to, minutes: minutes, type: type });
  }

  // rides between stations next to each other on a line
  city.lines.forEach(function (line, li) {
    const speed = lineSpeed(line);
    line.services.forEach(function (stops) {
      for (let i = 0; i < stops.length; i++) {
        if (!linesAt[stops[i]].includes(li)) linesAt[stops[i]].push(li);
        if (i === stops.length - 1) continue;
        const a = stops[i], b = stops[i + 1];
        const km = distanceMetres(city.stations[a], city.stations[b]) / 1000;
        const minutes = km / speed * 60 + STOP_MINUTES;
        addEdge(a + "|" + li, b + "|" + li, minutes, "ride");
        addEdge(b + "|" + li, a + "|" + li, minutes, "ride");
      }
    });
  });

  // changing line inside the same station
  linesAt.forEach(function (lines, s) {
    lines.forEach(function (l1) {
      lines.forEach(function (l2) {
        if (l1 !== l2) addEdge(s + "|" + l1, s + "|" + l2, CHANGE_MINUTES, "change");
      });
    });
  });

  // walking between two nearby stations
  city.walk.forEach(function (w) {
    const a = w[0], b = w[1], metres = w[2];
    const minutes = metres / WALK_SPEED + CHANGE_MINUTES;
    linesAt[a].forEach(function (la) {
      linesAt[b].forEach(function (lb) {
        addEdge(a + "|" + la, b + "|" + lb, minutes, "walk");
        addEdge(b + "|" + lb, a + "|" + la, minutes, "walk");
      });
    });
  });

  return { adj: adj, linesAt: linesAt };
}

// Dijkstra's shortest path. Returns { minutes, path: [{station, line}] } or null
function findRoute(graph, from, to) {
  const dist = {};
  const prev = {};
  const done = {};
  const queue = [];

  graph.linesAt[from].forEach(function (l) {
    const key = from + "|" + l;
    dist[key] = 0;
    queue.push(key);
  });

  let endKey = null;
  while (queue.length > 0) {
    // take the node with the smallest distance
    let best = 0;
    for (let i = 1; i < queue.length; i++) {
      if (dist[queue[i]] < dist[queue[best]]) best = i;
    }
    const key = queue.splice(best, 1)[0];
    if (done[key]) continue;
    done[key] = true;

    if (parseInt(key) === to) {
      endKey = key;
      break;
    }

    (graph.adj[key] || []).forEach(function (edge) {
      const d = dist[key] + edge.minutes;
      if (dist[edge.to] === undefined || d < dist[edge.to]) {
        dist[edge.to] = d;
        prev[edge.to] = key;
        queue.push(edge.to);
      }
    });
  }

  if (endKey === null) return null;

  const path = [];
  let k = endKey;
  while (k !== undefined) {
    const parts = k.split("|");
    path.unshift({ station: parseInt(parts[0]), line: parseInt(parts[1]) });
    k = prev[k];
  }
  return { minutes: dist[endKey], path: path };
}

// Split one ride on a line into parts that a single train covers,
// and find the end station ("towards") for each part.
function splitRide(line, stations) {
  const services = [];
  line.services.forEach(function (s) {
    services.push(s);
    services.push(s.slice().reverse());
  });

  const parts = [];
  let start = 0;
  while (start < stations.length - 1) {
    let best = null, bestCount = 0;
    services.forEach(function (s) {
      // a loop line can pass the same station twice, so try every place it appears
      for (let idx = s.indexOf(stations[start]); idx >= 0; idx = s.indexOf(stations[start], idx + 1)) {
        let count = 0;
        while (start + count + 1 < stations.length && s[idx + count + 1] === stations[start + count + 1]) {
          count++;
        }
        if (count > bestCount || (count === bestCount && count > 0 && s.length > best.length)) {
          best = s;
          bestCount = count;
        }
      }
    });
    if (!best) break;
    parts.push({
      stations: stations.slice(start, start + bestCount + 1),
      towards: best[best.length - 1]
    });
    start += bestCount;
  }
  return parts;
}

// Turn the path into simple steps for the directions list
function makeSteps(city, path) {
  const steps = [];
  let i = 0;
  while (i < path.length) {
    const cur = path[i];
    const next = path[i + 1];
    if (!next) break;

    if (next.station === cur.station) {
      // change line at the same station (handled when the next ride starts)
      i++;
      continue;
    }

    if (next.line !== cur.line) {
      steps.push({ type: "walk", from: cur.station, to: next.station });
      i++;
      continue;
    }

    // collect all stations on this ride
    const rideStations = [cur.station];
    let j = i + 1;
    while (j < path.length && path[j].line === cur.line && path[j].station !== path[j - 1].station) {
      rideStations.push(path[j].station);
      j++;
    }
    splitRide(city.lines[cur.line], rideStations).forEach(function (part) {
      steps.push({ type: "ride", line: cur.line, stations: part.stations, towards: part.towards });
    });
    i = j - 1;
  }
  return steps;
}
