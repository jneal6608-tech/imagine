/** Pick a short place name from a Nominatim reverse-geocode response. */
export interface NominatimResult {
  name?: string;
  category?: string;
  type?: string;
  addresstype?: string;
  address?: Record<string, string | undefined>;
}

const SKIP_NAME_CATEGORIES = new Set(['highway', 'place', 'boundary', 'landuse']);

export function shortPlaceName(r: NominatimResult | null | undefined): string | undefined {
  if (!r) return undefined;
  const a = r.address ?? {};
  const name = r.name?.trim();
  if (name && !SKIP_NAME_CATEGORIES.has(r.category ?? '')) {
    if (r.category === 'amenity' && r.type === 'parking' && !/lot|parking|garage/i.test(name)) return `${name} lot`;
    return name;
  }
  const road = a.road || a.pedestrian || a.footway || a.path || a.cycleway;
  if (road) return abbreviateRoad(road);
  return a.neighbourhood || a.quarter || a.suburb || a.hamlet || a.village || a.town || a.city || name || undefined;
}

const ROAD_ABBR: [RegExp, string][] = [
  [/\bStreet$/i, 'St'],
  [/\bAvenue$/i, 'Ave'],
  [/\bRoad$/i, 'Rd'],
  [/\bBoulevard$/i, 'Blvd'],
  [/\bDrive$/i, 'Dr'],
  [/\bLane$/i, 'Ln'],
  [/\bCourt$/i, 'Ct'],
  [/\bPlace$/i, 'Pl'],
  [/\bHighway$/i, 'Hwy'],
  [/\bParkway$/i, 'Pkwy'],
];

export function abbreviateRoad(road: string): string {
  for (const [re, abbr] of ROAD_ABBR) if (re.test(road)) return road.replace(re, abbr);
  return road;
}
