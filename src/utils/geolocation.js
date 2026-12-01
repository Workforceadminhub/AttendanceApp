/** Why the device could not give a location. */
export const LOCATION_ERROR = {
  PERMISSION_DENIED: "PERMISSION_DENIED",
  POSITION_UNAVAILABLE: "POSITION_UNAVAILABLE",
  TIMEOUT: "TIMEOUT",
  UNSUPPORTED: "UNSUPPORTED",
};

function locationError(code) {
  const error = new Error(`Location failed: ${code}`);
  error.locationCode = code;
  return error;
}

/** The LOCATION_ERROR code on an error thrown by getCurrentLocation, if any. */
export const getLocationErrorCode = (error) => error?.locationCode ?? null;

/**
 * One fresh, high-accuracy reading from the device. Never cached, never
 * stored: the caller sends it with the request and drops it.
 */
export async function getCurrentLocation({ timeout = 15000 } = {}) {
  if (process.env.REACT_APP_USE_MOCKS === "true") {
    const { mockLocation } = await import("../mocks/location");
    const mocked = await mockLocation();
    if (mocked) return mocked;
  }
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    throw locationError(LOCATION_ERROR.UNSUPPORTED);
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) =>
        resolve({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMeters: coords.accuracy,
          capturedAt: new Date(timestamp).toISOString(),
        }),
      (error) => {
        if (error.code === 1) reject(locationError(LOCATION_ERROR.PERMISSION_DENIED));
        else if (error.code === 3) reject(locationError(LOCATION_ERROR.TIMEOUT));
        else reject(locationError(LOCATION_ERROR.POSITION_UNAVAILABLE));
      },
      { enableHighAccuracy: true, timeout, maximumAge: 0 }
    );
  });
}
