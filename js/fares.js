// Fare tables for each metro, by distance travelled.
// Each slab is [up to km, fare in rupees]. The last slab uses Infinity.
// Fares are normal token / QR ticket prices on weekdays.
// "exact: false" means the table could not be fully checked and is a rough estimate.

// Mumbai Lines 2A, 2B, 7, 9 (MMMOCL) and Line 3 (MMRCL) share one fare chart
const MUMBAI_SLABS = [[3, 10], [12, 20], [18, 30], [24, 40], [30, 50], [36, 60], [42, 70], [Infinity, 80]];

const FARE_TABLES = {
  "Delhi Metro": {
    // revised 25 Aug 2025
    exact: true,
    slabs: [[2, 11], [5, 21], [12, 32], [21, 43], [32, 54], [Infinity, 64]]
  },
  "Delhi Metro Airport Express Line": {
    exact: false,
    slabs: [[2, 11], [5, 22], [10, 33], [15, 44], [20, 55], [25, 65], [Infinity, 75]]
  },
  "Noida Metro": {
    exact: false,
    slabs: [[2, 10], [5, 20], [10, 30], [20, 40], [Infinity, 50]]
  },
  "Rapid Metro Gurgaon": {
    exact: false,
    slabs: [[3, 20], [Infinity, 30]]
  },
  "Namo Bharat": {
    // standard coach, about Rs 2.7 per km, minimum Rs 20
    exact: false,
    perKm: 2.7,
    min: 20
  },
  "Namma Metro": {
    // 5% revision from 9 Feb 2026
    exact: true,
    slabs: [[2, 11], [4, 21], [6, 32], [8, 42], [10, 53], [15, 63], [20, 74], [25, 84], [Infinity, 95]]
  },
  "Mumbai Metro One": {
    // Line 1, Versova to Ghatkopar
    exact: true,
    slabs: [[2, 10], [5, 20], [12, 30], [Infinity, 40]]
  },
  "Mumbai Metro Lines 2A, 2B, 7, 9": { exact: true, slabs: MUMBAI_SLABS },
  "Mumbai Metro Line 3": { exact: true, slabs: MUMBAI_SLABS },
  "Hyderabad Metro": {
    // chart from 24 May 2025
    exact: true,
    slabs: [[2, 11], [4, 17], [6, 28], [9, 37], [12, 47], [15, 51], [18, 56], [21, 61], [24, 65], [Infinity, 69]]
  },
  "Kolkata Metro": {
    exact: false,
    slabs: [[2, 5], [5, 10], [8, 15], [10, 20], [13, 25], [18, 30], [22, 35], [Infinity, 40]]
  },
  "Chennai Metro": {
    exact: true,
    slabs: [[2, 10], [5, 20], [12, 30], [21, 40], [Infinity, 50]]
  },
  "Ahmedabad Metro": {
    exact: false,
    slabs: [[2.5, 5], [7.5, 10], [12.5, 15], [17.5, 20], [22.5, 25], [27.5, 30], [32.5, 35], [Infinity, 40]]
  },
  "Pune Metro": {
    exact: false,
    slabs: [[2, 10], [4, 15], [8, 20], [12, 25], [18, 30], [Infinity, 35]]
  },
  "Nagpur Metro": {
    exact: false,
    slabs: [[2, 10], [4, 15], [6, 20], [10, 25], [Infinity, 30]]
  },
  "Kochi Metro": {
    exact: true,
    slabs: [[2, 10], [5, 20], [10, 30], [15, 40], [20, 50], [Infinity, 60]]
  },
  "Lucknow Metro": {
    exact: false,
    slabs: [[1.5, 10], [3, 15], [6, 20], [10, 30], [15, 40], [20, 50], [Infinity, 60]]
  },
  "Navi Mumbai Metro": {
    exact: false,
    slabs: [[2, 10], [4, 15], [6, 20], [8, 25], [10, 30], [Infinity, 40]]
  },
  "Other": {
    // used for newer metros where no full chart was found
    exact: false,
    slabs: [[2, 10], [5, 20], [12, 30], [Infinity, 40]]
  }
};

// Which fare table a line uses. Lines with different operators need a new ticket.
function fareSystem(line) {
  const net = line.network;
  if (net === "Delhi Metro") return line.name === "Airport Express Line" ? "Delhi Metro Airport Express Line" : net;
  if (net === "RapidX") return "Namo Bharat";
  if (net === "Mumbai Metro") return line.name === "Line 1" ? "Mumbai Metro One"
    : line.name === "Line 3" ? "Mumbai Metro Line 3" : "Mumbai Metro Lines 2A, 2B, 7, 9";
  return net;
}

// the fare table for a fare system, or the general one if none was found
function fareTable(system) {
  return FARE_TABLES[system] || FARE_TABLES["Other"];
}

function fareForKm(system, km) {
  const table = fareTable(system);
  if (table.perKm) {
    return Math.max(table.min, Math.round(km * table.perKm / 5) * 5);
  }
  for (let i = 0; i < table.slabs.length; i++) {
    if (km <= table.slabs[i][0]) return table.slabs[i][1];
  }
  return 0;
}

// Work out the fare for a list of steps.
// Rides on the same fare system, one after another without walking out,
// share one ticket. Walking out or changing operator needs a new ticket.
// Returns { total, tickets: [{ system, km, fare, firstStep }], exact }
function routeFare(city, steps) {
  const tickets = [];
  let cur = null;

  steps.forEach(function (s, idx) {
    if (s.type === "walk") {
      cur = null;
      return;
    }
    const system = fareSystem(city.lines[s.line]);
    let km = 0;
    for (let i = 1; i < s.stations.length; i++) {
      km += distanceMetres(city.stations[s.stations[i - 1]], city.stations[s.stations[i]]) / 1000;
    }
    if (cur && cur.system === system) {
      cur.km += km;
    } else {
      cur = { system: system, km: km, firstStep: idx };
      tickets.push(cur);
    }
  });

  let total = 0, exact = true;
  tickets.forEach(function (t) {
    t.fare = fareForKm(t.system, t.km);
    total += t.fare;
    if (!fareTable(t.system).exact) exact = false;
  });
  return { total: total, tickets: tickets, exact: exact };
}
