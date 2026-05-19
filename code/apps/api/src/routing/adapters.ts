import type { AddressSuggestion, GeocoderAdapter, GeocodeResult, GeoPoint, RouteCalculation, RouteProfile, RoutingAdapter } from "./types.ts";

type KnownAddress = {
  aliases: string[];
  normalizedText: string;
  lat: number;
  lon: number;
};

const knownAddresses: KnownAddress[] = [
  { aliases: ["москва", "moscow"], normalizedText: "Москва", lat: 55.7558, lon: 37.6173 },
  { aliases: ["санкт-петербург", "петербург", "спб", "saint petersburg"], normalizedText: "Санкт-Петербург", lat: 59.9343, lon: 30.3351 },
  { aliases: ["тверь"], normalizedText: "Тверь", lat: 56.8587, lon: 35.9176 },
  { aliases: ["казань"], normalizedText: "Казань", lat: 55.7961, lon: 49.1064 },
  { aliases: ["нижний новгород"], normalizedText: "Нижний Новгород", lat: 56.3269, lon: 44.0059 },
  { aliases: ["екатеринбург"], normalizedText: "Екатеринбург", lat: 56.8389, lon: 60.6057 },
  { aliases: ["новосибирск"], normalizedText: "Новосибирск", lat: 55.0084, lon: 82.9357 },
  { aliases: ["краснодар"], normalizedText: "Краснодар", lat: 45.0355, lon: 38.9753 },
  { aliases: ["ростов-на-дону", "ростов"], normalizedText: "Ростов-на-Дону", lat: 47.2225, lon: 39.7188 }
];

export class LocalGeocoderAdapter implements GeocoderAdapter {
  async suggest(query: string): Promise<AddressSuggestion[]> {
    const normalizedQuery = normalize(query);
    if (normalizedQuery.length < 2) return [];
    return knownAddresses
      .filter((address) => address.aliases.some((alias) => alias.includes(normalizedQuery) || normalizedQuery.includes(alias)))
      .slice(0, 5)
      .map((address) => ({
        label: address.normalizedText,
        normalizedText: address.normalizedText,
        lat: address.lat,
        lon: address.lon,
        confidence: 0.92,
        source: "local_geocoder"
      }));
  }

  async geocode(query: string): Promise<GeocodeResult> {
    const normalizedQuery = normalize(query);
    const known = knownAddresses.find((address) => address.aliases.some((alias) => normalizedQuery.includes(alias)));
    if (known) {
      return {
        query,
        normalizedText: known.normalizedText,
        lat: known.lat,
        lon: known.lon,
        confidence: 0.94,
        source: "local_geocoder",
        requiresConfirmation: false
      };
    }

    const fallback = approximatePoint(normalizedQuery);
    return {
      query,
      normalizedText: query.trim(),
      lat: fallback.lat,
      lon: fallback.lon,
      confidence: 0.42,
      source: "local_geocoder",
      requiresConfirmation: true
    };
  }
}

export class LocalRoutingAdapter implements RoutingAdapter {
  async calculate(points: GeoPoint[], profile: RouteProfile = {}): Promise<RouteCalculation> {
    if (points.length < 2) throw new Error("Route calculation requires at least two points");
    const distanceKm = round1(calculatePolylineDistanceKm(points) * roadFactor(profile));
    const averageSpeedKmH = profile.averageSpeedKmH ?? (profile.vehicleType === "car" ? 75 : 62);
    const durationMin = Math.max(1, Math.round((distanceKm / averageSpeedKmH) * 60));
    return {
      distanceKm,
      durationMin,
      geometry: densify(points),
      provider: "local_router",
      algorithmVersion: "local-haversine-v1"
    };
  }
}

export function calculatePolylineDistanceKm(points: GeoPoint[]) {
  let distance = 0;
  for (let index = 1; index < points.length; index += 1) {
    distance += haversineKm(points[index - 1], points[index]);
  }
  return distance;
}

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/ё/g, "е");
}

function approximatePoint(value: string): GeoPoint {
  const seed = [...value].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return {
    lat: round4(55.75 + ((seed % 180) - 90) / 1000),
    lon: round4(37.61 + (((seed * 7) % 220) - 110) / 1000)
  };
}

function roadFactor(profile: RouteProfile) {
  let factor = 1.22;
  if (profile.avoidTolls) factor += 0.04;
  if ((profile.grossWeightKg ?? 0) > 20000) factor += 0.03;
  if ((profile.heightM ?? 0) > 4) factor += 0.02;
  return factor;
}

function densify(points: GeoPoint[]) {
  const geometry: GeoPoint[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    geometry.push(from);
    geometry.push({
      lat: round4((from.lat + to.lat) / 2),
      lon: round4((from.lon + to.lon) / 2)
    });
  }
  geometry.push(points[points.length - 1]);
  return geometry;
}

function haversineKm(a: GeoPoint, b: GeoPoint) {
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const latA = toRad(a.lat);
  const latB = toRad(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(latA) * Math.cos(latB) * sinLon * sinLon;
  return 2 * earthRadiusKm * Math.asin(Math.sqrt(h));
}

function toRad(value: number) {
  return (value * Math.PI) / 180;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function round4(value: number) {
  return Math.round(value * 10000) / 10000;
}
