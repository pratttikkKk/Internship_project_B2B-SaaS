const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** What to show the user: the backend's per-field messages when it sent them, else its message. */
export function errorText(err, fallback) {
  const details = Array.isArray(err.details) ? err.details : [];
  return details.map((d) => d.message).join(" | ") || err.message || fallback;
}

/** "Try again in about N minutes" from the Retry-After header of a 429 answer. */
function retryHint(response) {
  const seconds = Number(response.headers.get("retry-after"));
  if (response.status !== 429 || !seconds) return "";
  const minutes = Math.ceil(seconds / 60);
  return ` (in about ${minutes} minute${minutes === 1 ? "" : "s"})`;
}

let unauthorizedHandler = null;

/**
 * Registers who is told when the backend refuses a session (HTTP 401 on a request that sent
 * a token). A wrong password is also a 401, but that request sends no token.
 * Returns a function that removes the handler again.
 */
export function onUnauthorized(handler) {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

export async function apiRequest(
  path,
  { method = "GET", body, token, tenantSlug, sendTenantHeader = false } = {}
) {
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  // In local dev when using ?tenant= or a cross-origin API URL, pass the dev header.
  if (tenantSlug && (sendTenantHeader || Boolean(API_BASE))) {
    headers["X-Tenant-Slug"] = tenantSlug;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the backend API server. Make sure the backend is running on port 4000."
    );
  }

  let payload = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  }

  if (!response.ok || (payload && payload.success === false)) {
    const err = payload?.error || {};
    if (response.status === 401 && token) unauthorizedHandler?.(token);
    throw new ApiError(
      response.status,
      err.code || `HTTP_${response.status}`,
      (err.message || `Request failed with status ${response.status}`) + retryHint(response),
      err.details || null
    );
  }

  return payload;
}

export const api = {
  getHealth: () => apiRequest("/api/health"),

  getTenant: (tenantCtx) =>
    apiRequest("/api/tenant", {
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  updateBranding: (tenantCtx, token, data) =>
    apiRequest("/api/tenant/branding", {
      method: "PATCH",
      body: data,
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  registerCompany: (data) =>
    apiRequest("/api/companies/register", {
      method: "POST",
      body: data,
    }),

  login: (tenantCtx, { email, password }) =>
    apiRequest("/api/auth/login", {
      method: "POST",
      body: { email, password },
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  getMe: (tenantCtx, token) =>
    apiRequest("/api/auth/me", {
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  changePassword: (tenantCtx, token, { currentPassword, newPassword }) =>
    apiRequest("/api/auth/password", {
      method: "POST",
      body: { currentPassword, newPassword },
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  listUsers: (tenantCtx, token, { limit = 50, skip = 0 } = {}) =>
    apiRequest(`/api/users?limit=${limit}&skip=${skip}`, {
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  createUser: (tenantCtx, token, data) =>
    apiRequest("/api/users", {
      method: "POST",
      body: data,
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  getUser: (tenantCtx, token, id) =>
    apiRequest(`/api/users/${encodeURIComponent(id)}`, {
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  updateUser: (tenantCtx, token, id, data) =>
    apiRequest(`/api/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: data,
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  deleteUser: (tenantCtx, token, id) =>
    apiRequest(`/api/users/${encodeURIComponent(id)}`, {
      method: "DELETE",
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  listRoles: (tenantCtx, token) =>
    apiRequest("/api/roles", {
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  createRole: (tenantCtx, token, data) =>
    apiRequest("/api/roles", {
      method: "POST",
      body: data,
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  updateRole: (tenantCtx, token, roleName, data) =>
    apiRequest(`/api/roles/${encodeURIComponent(roleName)}`, {
      method: "PATCH",
      body: data,
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),

  deleteRole: (tenantCtx, token, roleName) =>
    apiRequest(`/api/roles/${encodeURIComponent(roleName)}`, {
      method: "DELETE",
      token,
      tenantSlug: tenantCtx.slug,
      sendTenantHeader: tenantCtx.source === "query",
    }),
};
