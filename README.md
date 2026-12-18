# MetroMarg

MetroMarg is a metro route guide for Indian cities. Pick your city, your boarding station and your destination, and it tells you step by step which line to take, which direction (platform) to board, where to change lines and where to get off.

It covers 18 cities: Delhi NCR, Mumbai, Bengaluru, Hyderabad, Kolkata, Chennai, Ahmedabad, Pune, Nagpur, Kochi, Lucknow, Indore, Kanpur, Navi Mumbai, Jaipur, Bhopal, Agra and Patna.

## Features

- Map of India with all metro cities, click a city to open it
- Step by step directions: line, direction ("towards ..."), number of stops, interchanges
- Walking links between nearby stations (for example D. N. Nagar and Andheri West in Mumbai)
- Estimated travel time, number of stops and number of changes
- Fare for the trip, with a separate ticket shown when you change to a different operator
- City metro map drawn from real station locations, with your route highlighted
- Zoom and drag on the map, click stations to choose them
- "Use my location" finds your nearest metro station
- Works offline once downloaded, no server or database needed

## How to run

Download or clone the repo and open `index.html` in a browser.

"Use my location" only works when the page is opened from a web server (for example GitHub Pages), not from a local file.

## How the route is found

Every station is stored with the lines that stop there, in the order the trains run. This makes a graph:

- each station on a line is a node
- two stations next to each other on a line are joined by an edge, with a cost equal to the travel time
- changing line inside a station costs 5 minutes
- walking to a nearby station costs the walking time plus 5 minutes

Dijkstra's shortest path algorithm finds the path with the lowest total time. Because changing costs extra, routes with fewer changes are preferred.

The "towards" station is the last station of the train's route in your direction. This is what is written on the platform signboards.

Travel time is estimated from distance (about 34 km/h average for metro, 80 km/h for Namo Bharat), plus half a minute at each station.

## How the fare is worked out

Most Indian metros charge by distance in slabs, for example Delhi Metro charges Rs 11 up to 2 km, Rs 21 up to 5 km, Rs 32 up to 12 km and so on. `js/fares.js` has one slab table per metro.

The app adds up the distance of each ride along the line. Rides with the same operator share one ticket. If the route walks out of the station or moves to a different operator (for example Mumbai Line 1 to Line 3, or Delhi Metro to Namo Bharat), a new ticket is counted.

The fare shown is for a normal token or QR ticket on a weekday. Smart cards, Sundays and holidays are often cheaper.

## Files

```
index.html               page layout
css/style.css            styling
js/route.js              graph and route finding
js/fares.js              fare tables and fare calculation
js/maps.js               India map and city map drawing
js/app.js                page logic
data/metro.js            stations and lines for all cities
data/india.js            outline of India
tools/build_data.py      downloads metro data from OpenStreetMap and makes data/metro.js
tools/make_india_outline.py   makes data/india.js
```

## Updating the data

```
python3 tools/build_data.py
```

This downloads the latest metro lines from OpenStreetMap (Overpass API) and rebuilds `data/metro.js`.

## Limitations

- Platform numbers are not included because they are different at every station. The app tells you the direction instead.
- Travel times are estimates, not official timings.
- Lines under construction are not included.
- Fares are estimates. Operators measure distance in their own way and change fares from time to time. Fare charts for some smaller and newer metros could not be fully checked, and the app says so when it uses one of them.

## Future scope

- Smart card and Sunday fares
- First and last train timings
- Hindi and other Indian languages
- Station facilities like parking, lifts and exits

## Data sources

- Metro lines and stations: (c) OpenStreetMap contributors, available under the Open Database License (ODbL)
- India outline: Natural Earth (public domain)

## Tech used

HTML, CSS, JavaScript, Python (for preparing the data)
