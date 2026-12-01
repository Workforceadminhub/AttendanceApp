import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCATION_ERROR, getCurrentLocation } from "./geolocation";

function stubGeolocation(getCurrentPosition) {
  vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
}

afterEach(() => vi.unstubAllGlobals());

describe("getCurrentLocation", () => {
  it("asks for one fresh high-accuracy reading and returns it", async () => {
    const getCurrentPosition = vi.fn((ok) =>
      ok({ coords: { latitude: 6.5, longitude: 3.4, accuracy: 9 }, timestamp: Date.UTC(2026, 11, 6, 8) })
    );
    stubGeolocation(getCurrentPosition);

    await expect(getCurrentLocation()).resolves.toEqual({
      latitude: 6.5,
      longitude: 3.4,
      accuracyMeters: 9,
      capturedAt: "2026-12-06T08:00:00.000Z",
    });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, maximumAge: 0 });
  });

  it.each([
    [1, LOCATION_ERROR.PERMISSION_DENIED],
    [2, LOCATION_ERROR.POSITION_UNAVAILABLE],
    [3, LOCATION_ERROR.TIMEOUT],
  ])("maps browser error %i", async (code, locationCode) => {
    stubGeolocation((_ok, fail) => fail({ code }));
    await expect(getCurrentLocation()).rejects.toMatchObject({ locationCode });
  });

  it("reports a browser with no geolocation", async () => {
    vi.stubGlobal("navigator", {});
    await expect(getCurrentLocation()).rejects.toMatchObject({ locationCode: LOCATION_ERROR.UNSUPPORTED });
  });
});
