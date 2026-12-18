"""
Makes data/india.js (a simplified outline of India) from the Natural Earth
"India point of view" country borders file (public domain).

Download ne_10m_admin_0_countries_ind.geojson from
https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
and run:
    python3 tools/make_india_outline.py ne_10m_admin_0_countries_ind.geojson
"""

import json
import sys

TOLERANCE = 0.03  # degrees, bigger = simpler outline


def perpendicular_distance(p, a, b):
    if a == b:
        return ((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2) ** 0.5
    num = abs((b[1] - a[1]) * p[0] - (b[0] - a[0]) * p[1] + b[0] * a[1] - b[1] * a[0])
    den = ((b[1] - a[1]) ** 2 + (b[0] - a[0]) ** 2) ** 0.5
    return num / den


def simplify(points, tol):
    # Douglas-Peucker line simplification
    if len(points) < 3:
        return points
    max_d, index = 0, 0
    for i in range(1, len(points) - 1):
        d = perpendicular_distance(points[i], points[0], points[-1])
        if d > max_d:
            max_d, index = d, i
    if max_d > tol:
        left = simplify(points[:index + 1], tol)
        right = simplify(points[index:], tol)
        return left[:-1] + right
    return [points[0], points[-1]]


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)

    india = next(f for f in data["features"] if f["properties"].get("ADM0_A3") == "IND")
    rings = []
    for polygon in india["geometry"]["coordinates"]:
        outer = polygon[0]
        small = simplify(outer, TOLERANCE)
        if len(small) >= 4:
            rings.append([[round(x, 2), round(y, 2)] for x, y in small])

    with open("data/india.js", "w", encoding="utf-8") as f:
        f.write("// Outline of India from Natural Earth (public domain), simplified.\n")
        f.write("const INDIA_OUTLINE = ")
        json.dump(rings, f, separators=(",", ":"))
        f.write(";\n")

    print(len(rings), "shapes,", sum(len(r) for r in rings), "points")


if __name__ == "__main__":
    main()
