"""
Builds data/metro.js from OpenStreetMap metro routes in India.

Usage:
    python3 tools/build_data.py            # downloads fresh data from Overpass API
    python3 tools/build_data.py osm.json   # uses a file you already downloaded

Data (c) OpenStreetMap contributors, ODbL.
"""

import json
import math
import re
import sys
import urllib.parse
import urllib.request

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
QUERY = """
[out:json][timeout:240];
area["ISO3166-1"="IN"][admin_level=2]->.in;
rel(area.in)["route"~"^(subway|light_rail|monorail)$"]->.r;
.r out body;
node(r.r)->.n;
.n out body;
"""

# which network belongs to which city
CITY_OF_NETWORK = {
    "Delhi Metro": "Delhi NCR",
    "Noida Metro": "Delhi NCR",
    "Rapid Metro Gurgaon": "Delhi NCR",
    "RapidX": "Delhi NCR",
    "Meerut Metro": "Delhi NCR",
    "Mumbai Metro": "Mumbai",
    "Navi Mumbai Metro": "Navi Mumbai",
    "Namma Metro": "Bengaluru",
    "Chennai Metro": "Chennai",
    "Kolkata Metro": "Kolkata",
    "Hyderabad Metro": "Hyderabad",
    "Ahmedabad Metro": "Ahmedabad",
    "Pune Metro": "Pune",
    "Nagpur Metro": "Nagpur",
    "Jaipur Metro": "Jaipur",
    "Kochi Metro": "Kochi",
    "Lucknow Metro": "Lucknow",
    "Kanpur Metro": "Kanpur",
    "Agra Metro": "Agra",
    "Indore Metro": "Indore",
    "Patna Metro": "Patna",
    "Bhoj Metro": "Bhopal",
}

# line names that need a nicer label
LINE_RENAME = {
    "Kochi Metro Phase I": "Line 1",
    "Rapid MetroRail Gurgaon": "Rapid Metro Gurgaon",
    "Delhi–Meerut RRTS": "Namo Bharat (RRTS)",
    "Metro 1": "Line 1",
    "Metro Yellow Line": "Yellow Line",
}

# special labels by (network, ref)
LINE_BY_REF = {
    ("Delhi Metro", "4"): "Blue Line (Vaishali branch)",
    ("Meerut Metro", "1"): "Meerut Metro",
    ("Mumbai Metro", "2"): "Line 2A",
}

# some colours in OSM are words, and pure yellow is hard to read on white
COLOUR_FIX = {
    "blue": "#1f5fbf", "red": "#d32f2f", "green": "#2e8b3d", "yellow": "#e0b400",
    "aqua": "#14a3b8", "orange": "#f07c00", "purple": "#7b3fa0", "violet": "#6a3d9a",
    "pink": "#e0588f", "gray": "#7a7f87", "grey": "#7a7f87",
    "#ffdf00": "#e0b400", "#ffff00": "#e0b400", "#ffd700": "#d4a800",
    "#7fffd4": "#14a3b8",
}

# stations that are a short walk apart but have different names
WALK_LINKS = [
    ("Delhi NCR", "Noida Sector 52", "Noida Sector 51"),
    ("Delhi NCR", "New Delhi", "New Delhi Airport Express Terminal"),
    ("Delhi NCR", "Sarai Kale Khan - Nizamuddin", "Sarai Kale Khan"),
    ("Delhi NCR", "Dhaula Kuan", "Durgabai Deshmukh South Campus"),
    ("Mumbai", "D. N. Nagar", "Andheri (West)"),
    ("Mumbai", "Western Express Highway", "Gundavali"),
]

SKIP_WORDS = ["(u/c)"]


def download():
    data = urllib.parse.urlencode({"data": QUERY}).encode()
    req = urllib.request.Request(OVERPASS_URL, data=data,
                                 headers={"User-Agent": "metromarg-data-builder"})
    with urllib.request.urlopen(req, timeout=300) as res:
        return json.load(res)


def clean_station_name(name):
    # remove things like "(Blue Line)", "(Line 1)", "[Line 2]", "(eastbound)"
    name = re.sub(r"\s*[\(\[][^\)\]]*(line|bound)\b[^\)\]]*[\)\]]\s*$", "", name, flags=re.I)
    return name.strip()


def key_of(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def line_name(tags):
    net = tags.get("network", "")
    ref = tags.get("ref", "")
    if (net, ref) in LINE_BY_REF:
        return LINE_BY_REF[(net, ref)]
    base = re.split(r"\s*\(|:", tags.get("name", ""))[0].strip()
    return LINE_RENAME.get(base, base)


def fix_colour(c):
    c = (c or "").strip()
    return COLOUR_FIX.get(c.lower(), c) or "#7a7f87"


def distance_m(a, b):
    x = math.radians(b[1] - a[1]) * math.cos(math.radians((a[0] + b[0]) / 2))
    y = math.radians(b[0] - a[0])
    return 6371000 * math.hypot(x, y)


def build(osm):
    nodes = {e["id"]: e for e in osm["elements"] if e["type"] == "node"}
    cities = {}

    for rel in osm["elements"]:
        if rel["type"] != "relation":
            continue
        tags = rel.get("tags", {})
        net = tags.get("network", "")
        if net not in CITY_OF_NETWORK:
            continue
        if any(w in tags.get("name", "") for w in SKIP_WORDS):
            continue

        stops = []
        for m in rel["members"]:
            if m["type"] != "node" or not m["role"].startswith("stop"):
                continue
            n = nodes.get(m["ref"])
            if not n:
                continue
            t = n.get("tags", {})
            name = t.get("name:en") or t.get("name")
            if not name:
                continue
            name = clean_station_name(name)
            if stops and stops[-1][0] == name:
                continue
            stops.append((name, n["lat"], n["lon"]))
        if len(stops) < 2:
            continue

        city = cities.setdefault(CITY_OF_NETWORK[net], {"stations": [], "lines": {}})
        lname = line_name(tags)
        lid = net + "|" + lname
        line = city["lines"].setdefault(lid, {
            "name": lname, "network": net,
            "color": fix_colour(tags.get("colour")), "services": [],
        })

        ids = []
        for name, lat, lon in stops:
            ids.append(find_or_add_station(city["stations"], name, lat, lon))
        if ids not in line["services"]:
            line["services"].append(ids)

    out = []
    for cname, city in cities.items():
        walk = []
        for wc, a, b in WALK_LINKS:
            if wc != cname:
                continue
            ia = find_station(city["stations"], a)
            ib = find_station(city["stations"], b)
            if ia is None or ib is None:
                print("warning: walk link not found:", cname, a, b)
                continue
            sa, sb = city["stations"][ia], city["stations"][ib]
            walk.append([ia, ib, round(distance_m((sa["lat"], sa["lon"]), (sb["lat"], sb["lon"])))])

        stations = city["stations"]
        lat = sum(s["lat"] for s in stations) / len(stations)
        lon = sum(s["lon"] for s in stations) / len(stations)
        lines = sorted(city["lines"].values(), key=lambda l: l["name"])
        out.append({
            "name": cname,
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            "stations": [{"name": s["name"], "lat": round(s["lat"], 5), "lon": round(s["lon"], 5)}
                         for s in stations],
            "lines": lines,
            "walk": walk,
        })

    out.sort(key=lambda c: -len(c["stations"]))
    return out


def find_station(stations, name):
    k = key_of(clean_station_name(name))
    for i, s in enumerate(stations):
        if key_of(s["name"]) == k:
            return i
    return None


def find_or_add_station(stations, name, lat, lon):
    # same name within 1.5 km is the same station (each line has its own stop node)
    k = key_of(name)
    for i, s in enumerate(stations):
        if key_of(s["name"]) == k and distance_m((s["lat"], s["lon"]), (lat, lon)) < 1500:
            return i
    stations.append({"name": name, "lat": lat, "lon": lon})
    return len(stations) - 1


def main():
    if len(sys.argv) > 1:
        with open(sys.argv[1], encoding="utf-8") as f:
            osm = json.load(f)
    else:
        print("Downloading from Overpass API...")
        osm = download()

    cities = build(osm)
    with open("data/metro.js", "w", encoding="utf-8") as f:
        f.write("// Metro data from OpenStreetMap (c) OpenStreetMap contributors, ODbL.\n")
        f.write("// Made by tools/build_data.py\n")
        f.write("const METRO_DATA = ")
        json.dump(cities, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    for c in cities:
        print(f'{c["name"]}: {len(c["lines"])} lines, {len(c["stations"])} stations')


if __name__ == "__main__":
    main()
