export interface Place {
  n: string;
  lat: number;
  lon: number;
  c: string;
}

export const NORTH: Place = { n: 'Nordpolen', lat: 89.9, lon: 0, c: 'Verkstedet – påfyll av gaver' };

export const CITIES: Place[] = (
  [
    ['Longyearbyen', 78.22, 15.65, 'Svalbard'], ['Tromsø', 69.65, 18.96, 'Troms'], ['Bodø', 67.28, 14.40, 'Nordland'],
    ['Trondheim', 63.43, 10.40, 'Trøndelag'], ['Ålesund', 62.47, 6.15, 'Møre og Romsdal'], ['Bergen', 60.39, 5.32, 'Vestland'],
    ['Stavanger', 58.97, 5.73, 'Rogaland'], ['Oslo', 59.91, 10.75, 'Oslo'], ['Stockholm', 59.33, 18.07, 'Sverige'],
    ['Helsingfors', 60.17, 24.94, 'Finland'], ['København', 55.68, 12.57, 'Danmark'], ['Berlin', 52.52, 13.40, 'Tyskland'],
    ['Amsterdam', 52.37, 4.90, 'Nederland'], ['London', 51.51, -0.13, 'Storbritannia'], ['Paris', 48.86, 2.35, 'Frankrike'],
    ['Roma', 41.90, 12.50, 'Italia'], ['Madrid', 40.42, -3.70, 'Spania'], ['Reykjavík', 64.15, -21.94, 'Island'],
    ['Nuuk', 64.18, -51.69, 'Grønland'], ['New York', 40.71, -74.01, 'USA'], ['Montreal', 45.50, -73.57, 'Canada'],
    ['Kairo', 30.04, 31.24, 'Egypt'], ['Moskva', 55.76, 37.62, 'Russland'], ['Tokyo', 35.68, 139.69, 'Japan'],
    ['Rio de Janeiro', -22.91, -43.17, 'Brasil'], ['Sydney', -33.87, 151.21, 'Australia'], ['Kapp', -33.92, 18.42, 'Sør-Afrika'],
    ['Anchorage', 61.22, -149.90, 'Alaska']
  ] as const
).map(([n, lat, lon, c]) => ({ n, lat, lon, c }));
