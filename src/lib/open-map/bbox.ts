/**
 * Bounding boxes and distances on WGS 84. Pure functions, no dependencies.
 */

export interface LngLat {
  lng: number;
  lat: number;
}

/** west, south, east, north in degrees. west < east, south < north. */
export interface Bbox {
  west: number;
  south: number;
  east: number;
  north: number;
}

const EARTH_RADIUS_KM = 6371;
const KM_PER_DEGREE_LAT = 111.32;

export function isValidLat(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 90;
}

export function isValidLng(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 180;
}

/** Parse "west,south,east,north". Null for anything that is not a real box. */
export function parseBbox(raw: string | null | undefined): Bbox | null {
  if (!raw) {
    return null;
  }
  const parts = raw.split(',').map(part => part.trim());
  if (parts.length !== 4 || parts.some(part => part === '')) {
    return null;
  }
  const [west, south, east, north] = parts.map(Number);
  if (!isValidLng(west) || !isValidLng(east) || !isValidLat(south) || !isValidLat(north)) {
    return null;
  }
  // An inverted box is a mistake, not a box that wraps the antimeridian.
  if (west >= east || south >= north) {
    return null;
  }
  return { west, south, east, north };
}

export function formatBbox(bbox: Bbox, digits = 4): string {
  return [bbox.west, bbox.south, bbox.east, bbox.north].map(n => n.toFixed(digits)).join(',');
}

/** Keep a box inside the world, e.g. a map view that shows past the edge. */
export function clampBbox(bbox: Bbox): Bbox {
  return {
    west: Math.max(-180, Math.min(180, bbox.west)),
    south: Math.max(-90, Math.min(90, bbox.south)),
    east: Math.max(-180, Math.min(180, bbox.east)),
    north: Math.max(-90, Math.min(90, bbox.north)),
  };
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: LngLat, b: LngLat): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The longer side of the box, in kilometres. */
export function bboxSpanKm(bbox: Bbox): number {
  const midLat = (bbox.south + bbox.north) / 2;
  const width = haversineKm({ lng: bbox.west, lat: midLat }, { lng: bbox.east, lat: midLat });
  const height = (bbox.north - bbox.south) * KM_PER_DEGREE_LAT;
  // Past half the globe the great circle goes the short way round; the
  // degrees say how wide the box really is.
  const widthByDegrees =
    (bbox.east - bbox.west) * KM_PER_DEGREE_LAT * Math.cos((midLat * Math.PI) / 180);
  return Math.max(width, widthByDegrees, height);
}

/** The box that holds a circle of `radiusKm` around a point. */
export function bboxAround(center: LngLat, radiusKm: number): Bbox {
  const dLat = radiusKm / KM_PER_DEGREE_LAT;
  const cos = Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  const dLng = radiusKm / (KM_PER_DEGREE_LAT * cos);
  return clampBbox({
    west: center.lng - dLng,
    south: center.lat - dLat,
    east: center.lng + dLng,
    north: center.lat + dLat,
  });
}

export function bboxContains(bbox: Bbox, point: LngLat): boolean {
  return (
    point.lng >= bbox.west &&
    point.lng <= bbox.east &&
    point.lat >= bbox.south &&
    point.lat <= bbox.north
  );
}
