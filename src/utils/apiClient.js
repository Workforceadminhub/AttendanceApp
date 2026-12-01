import axios from "axios";
import { clearAuthTokens, getAccessToken } from "./authSession";
import { authErrorMessage } from "./safeMessages";
import { redactSensitive } from "./redactSensitive";

if (!process.env.REACT_APP_BASE_URL) {
  throw new Error("REACT_APP_BASE_URL environment variable is required but not set.");
}
export const API_BASE_URL = process.env.REACT_APP_BASE_URL;

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

const PUBLIC_PATHS = [
  "/",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/set-password",
  "/activate",
  "/leadership-registration",
  "/awakening",
  "/wb26",
  "/workers-ball/invite",
  "/wb26/invite",
  "/scan/wb26",
  "/workers-ball/scan",
  "/wb26/scan",
  "/verify",
  "/new/worker",
  "/leadersmeeting/confirm",
  "/leaders-meeting",
  "/workersmeeting/confirm",
  "/workers-meeting/confirm",
  "/workers-meeting",
];

function isPublicPage() {
  if (typeof window === "undefined") return false;
  const current = window.location.pathname;
  return PUBLIC_PATHS.some((p) => current === p || current.startsWith(p + "/"));
}

// ── 401 Interceptor: session timeout → redirect to login ──────────
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Skip redirect for login requests, public pages, and public meeting endpoints
      const url = error.config?.url || "";
      if (
        !url.includes("/auth/signin") &&
        !url.includes("/api/meeting/") &&
        !url.includes("/api/workers-ball/") &&
        !isPublicPage()
      ) {
        clearAuthTokens();
        // Redirect to login only if not already there
        if (window.location.pathname !== "/login") {
          window.location.href = "/login?session=expired";
        }
      }
    }
    return Promise.reject(error);
  }
);

/**
 * Serialize query params: arrays become a single JSON string instead of repeated keys.
 * Backend authorization comes from the access token, never a client permissions list.
 * Always uses JSON.stringify for arrays to handle department names with commas correctly.
 */
function serializeParams(data) {
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "permissions" || value === undefined || value === null) continue;
    // JSON encoding handles array entries containing commas correctly.
    out[key] = Array.isArray(value) ? JSON.stringify(value) : value;
  }
  return out;
}

/**
 * Get auth token from storage (adjust to your setup)
 */
function getAuthToken() {
  return getAccessToken();
}

/**
 * Generic API request helper
 *
 * @param method - HTTP method ("GET", "POST", etc.)
 * @param endpoint - API route (e.g. "/auth/signin")
 * @param data - Request body or query params
 * @param config - Axios config
 * @param requireAuth - Whether to attach Bearer token (default true)
 */
export async function apiRequest(
  method,
  endpoint,
  data,
  config,
  requireAuth = true
) {
  // Endpoints the backend has not shipped yet are answered by src/mocks.
  // The flag is a build-time literal, so production builds drop this block.
  if (process.env.REACT_APP_USE_MOCKS === "true") {
    const { findMock } = await import("../mocks");
    const mock = findMock(method, endpoint);
    if (mock) return mock({ data, config });
  }

  try {
    const headers = {};

    // Attach token if required
    if (requireAuth) {
      const token = getAuthToken();
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      } else {
        // No access token found
      }
    }

    const options = {
      url: endpoint,
      method,
      headers,
      ...config,
    };

    if (method.toUpperCase() === "GET") {
      // Serialize filters; authorization is carried by the Bearer token.
      options.params = data && typeof data === "object" ? serializeParams(data) : data;
      // Also serialize params from config if present
      if (config?.params && typeof config.params === "object") {
        options.params = { ...options.params, ...serializeParams(config.params) };
      }
    } else {
      options.data = data;
      // Serialize params in config for non-GET requests too (e.g. DELETE with query params)
      if (config?.params && typeof config.params === "object") {
        options.params = serializeParams(config.params);
      }
    }

    const response = await api.request(options);
    return response.data;
  } catch (error) {
    const status = error.response?.status;
    const isTransientBackendFailure = status === 429 || status === 502 || status === 503 || status === 504;
    if (
      process.env.NODE_ENV !== "production" &&
      !error.config?.suppressConsoleError &&
      !isTransientBackendFailure
    ) {
       
      console.error(
        "[API Error]",
        redactSensitive(error.response?.data || error.message)
      );
    }
    const url = error.config?.url || "";

    // Non-login and non-meeting 401s are handled by the interceptor (session timeout → redirect).
    // Silently return so no toast/error flashes before the redirect.
    // Login and meeting 401s still need to throw so caller can handle/retry.
    if (
      status === 401 &&
      !url.includes("/auth/signin") &&
      !url.includes("/api/meeting/") &&
      !url.includes("/api/workers-ball/") &&
      !isPublicPage()
    )
      return;

    const responseData = error.response?.data;
    let message =
      typeof responseData === "string"
        ? responseData
        : responseData?.message || responseData?.error || responseData?.details;

    if (message && typeof message === "string") {
      if (/worker\s+already\s+exist/i.test(message)) {
        message = "Worker already belongs to another department";
      }
    } else {
      message = authErrorMessage(status);
    }

    const err = new Error(message);
    err.status = status;
    err.responseData = responseData;
    throw err;
  }

}

export default apiRequest;
