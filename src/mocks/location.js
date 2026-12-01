import { getMockState, getScenario } from "./scenarios";

/**
 * Placeholder geofence for the mocks. The real centre, radius and accuracy
 * limit are backend settings (radius and limit are still open with the PM).
 */
export const MOCK_GEOFENCE = {
  latitude: 6.5531,
  longitude: 3.3884,
  radiusMeters: 150,
  maxAccuracyMeters: 100,
};

/** The geofence in force: what the settings screen last saved, or the placeholder. */
export const getGeofence = () => getMockState("settings")?.geofence ?? MOCK_GEOFENCE;

const METERS_PER_DEGREE_LAT = 111_320;

/** Great-circle distance in metres between two { latitude, longitude } points. */
export function distanceBetween(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function reading(metersNorth, accuracyMeters) {
  const centre = getGeofence();
  return {
    latitude: centre.latitude + metersNorth / METERS_PER_DEGREE_LAT,
    longitude: centre.longitude,
    accuracyMeters,
    capturedAt: new Date().toISOString(),
  };
}

function deviceError(code) {
  const error = new Error(`Location failed: ${code}`);
  error.locationCode = code;
  return error;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Stands in for the device GPS. Returns null for the "device" scenario so
 * the real browser location is used.
 */
export async function mockLocation({ latency = 600 } = {}) {
  const { location } = getScenario();
  if (location === "device") return null;
  if (latency > 0) await wait(latency);
  if (location === "denied") throw deviceError("PERMISSION_DENIED");
  if (location === "unavailable") throw deviceError("POSITION_UNAVAILABLE");
  if (location === "timeout") throw deviceError("TIMEOUT");
  const { radiusMeters, maxAccuracyMeters } = getGeofence();
  if (location === "outside") return reading(radiusMeters + 1070, 14);
  if (location === "low_accuracy") return reading(radiusMeters / 5, maxAccuracyMeters + 80);
  return reading(radiusMeters / 5, Math.min(12, maxAccuracyMeters));
}
