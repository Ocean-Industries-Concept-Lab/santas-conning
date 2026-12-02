export interface Place {
  n: string;
  lat: number;
  lon: number;
  c: string;
}

export const NORTH: Place = { n: 'North Pole', lat: 89.9, lon: 0, c: 'The workshop – more gifts' };

export const CITIES: Place[] = (
  [
    ['Longyearbyen', 78.22, 15.65, 'Svalbard'], ['Tromsø', 69.65, 18.96, 'Troms'], ['Bodø', 67.28, 14.40, 'Nordland'],
    ['Trondheim', 63.43, 10.40, 'Trøndelag'], ['Ålesund', 62.47, 6.15, 'Møre og Romsdal'], ['Bergen', 60.39, 5.32, 'Vestland'],
    ['Stavanger', 58.97, 5.73, 'Rogaland'], ['Oslo', 59.91, 10.75, 'Oslo'], ['Stockholm', 59.33, 18.07, 'Sweden'],
    ['Helsinki', 60.17, 24.94, 'Finland'], ['Copenhagen', 55.68, 12.57, 'Denmark'], ['Berlin', 52.52, 13.40, 'Germany'],
    ['Amsterdam', 52.37, 4.90, 'Netherlands'], ['London', 51.51, -0.13, 'United Kingdom'], ['Paris', 48.86, 2.35, 'France'],
    ['Rome', 41.90, 12.50, 'Italy'], ['Madrid', 40.42, -3.70, 'Spain'], ['Reykjavík', 64.15, -21.94, 'Iceland'],
    ['Nuuk', 64.18, -51.69, 'Greenland'], ['New York', 40.71, -74.01, 'USA'], ['Montreal', 45.50, -73.57, 'Canada'],
    ['Cairo', 30.04, 31.24, 'Egypt'], ['Moscow', 55.76, 37.62, 'Russia'], ['Tokyo', 35.68, 139.69, 'Japan'],
    ['Rio de Janeiro', -22.91, -43.17, 'Brazil'], ['Sydney', -33.87, 151.21, 'Australia'], ['Cape Town', -33.92, 18.42, 'South Africa'],
    ['Anchorage', 61.22, -149.90, 'Alaska']
  ] as const
).map(([n, lat, lon, c]) => ({ n, lat, lon, c }));
