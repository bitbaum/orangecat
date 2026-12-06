/**
 * Screen-space grid clustering. Points that fall in the same cell of a grid
 * drawn over the map at the current zoom become one cluster, placed at the
 * weighted centre of its members. A few hundred points at a time, so a grid
 * is enough and the result is the same on every run.
 */

import type { LngLat } from './bbox';

export interface ClusterInput extends LngLat {
  id: string;
  /** Already a group of this many (a count the server sent). Default 1. */
  count?: number;
  /** Decides the pin's look; a cluster of mixed kinds has none. */
  kind?: string;
  label?: string;
}

export interface ClusterOutput extends LngLat {
  /** The member's id for a single point; a stable cell key for a cluster. */
  id: string;
  count: number;
  /** Set when the output is exactly one input point. */
  pointId: string | null;
  kind: string | null;
  label: string | null;
}

const TILE_SIZE = 512;
const MAX_MERCATOR_LAT = 85.0511;

/** World pixel position at a zoom level (Web Mercator). */
export function projectToWorld(point: LngLat, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const lat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, point.lat));
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((point.lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export interface ClusterOptions {
  zoom: number;
  /** Grid cell size in CSS pixels. */
  cellPx?: number;
  /** At or above this zoom nothing is merged. */
  maxClusterZoom?: number;
}

export function clusterPoints(
  points: readonly ClusterInput[],
  { zoom, cellPx = 72, maxClusterZoom = 17 }: ClusterOptions
): ClusterOutput[] {
  const gridZoom = Math.floor(zoom);
  const merge = gridZoom < maxClusterZoom;
  const cells = new Map<string, ClusterInput[]>();
  for (const point of points) {
    const { x, y } = projectToWorld(point, gridZoom);
    const key = merge
      ? `${gridZoom}:${Math.floor(x / cellPx)}:${Math.floor(y / cellPx)}`
      : point.id;
    const cell = cells.get(key);
    if (cell) {
      cell.push(point);
    } else {
      cells.set(key, [point]);
    }
  }
  const out: ClusterOutput[] = [];
  for (const [key, members] of cells) {
    const first = members[0];
    if (!first) {
      continue;
    }
    const single = members.length === 1 && (first.count ?? 1) === 1;
    if (single) {
      out.push({
        id: first.id,
        lng: first.lng,
        lat: first.lat,
        count: 1,
        pointId: first.id,
        kind: first.kind ?? null,
        label: first.label ?? null,
      });
      continue;
    }
    let count = 0;
    let lng = 0;
    let lat = 0;
    for (const member of members) {
      const weight = member.count ?? 1;
      count += weight;
      lng += member.lng * weight;
      lat += member.lat * weight;
    }
    out.push({
      id: `cluster:${key}`,
      lng: lng / count,
      lat: lat / count,
      count,
      pointId: null,
      kind: null,
      label: null,
    });
  }
  return out;
}

/** "1.2k" above a thousand, so a cluster's label stays inside its circle. */
export function formatClusterCount(count: number): string {
  if (count < 1000) {
    return String(count);
  }
  const thousands = count / 1000;
  return `${thousands >= 10 ? Math.round(thousands) : Math.round(thousands * 10) / 10}k`;
}
