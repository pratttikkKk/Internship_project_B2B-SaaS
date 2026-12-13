import tenants from "../config/tenantconfig";

const isKnownTenant = (tenantId) =>
  Boolean(tenantId && Object.prototype.hasOwnProperty.call(tenants, tenantId));

/**
 * Resolves the active tenant configuration from `window.location.host`
 * (or an optional `?tenant=` query override for local testing).
 */
export function resolveTenantFromHost(
  host = window.location.host,
  search = window.location.search
) {
  const hostname = host.split(":")[0].toLowerCase();
  const params = new URLSearchParams(search);
  const requestedTenant = params.get("tenant")?.trim().toLowerCase();

  // An explicit, valid tenant query parameter takes priority for local testing.
  if (isKnownTenant(requestedTenant)) {
    if (requestedTenant === "default") {
      localStorage.removeItem("selectedTenant");
    } else {
      localStorage.setItem("selectedTenant", requestedTenant);
    }

    return {
      tenant: tenants[requestedTenant],
      host,
      hostname,
      subdomain: requestedTenant,
      source: "query",
      isUnknownSubdomain: false,
    };
  }

  // Detect wildcard tenant subdomains such as acme.example.com or acme.localhost:5173.
  const isIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
  const isLocalHost = hostname === "localhost" || hostname === "127.0.0.1";
  const parts = hostname.split(".");
  const rawSubdomain = !isIpAddress && !isLocalHost && parts.length > 1 ? parts[0] : "";
  const subdomain = rawSubdomain === "www" ? "" : rawSubdomain;

  if (subdomain) {
    if (isKnownTenant(subdomain)) {
      localStorage.setItem("selectedTenant", subdomain);
      return {
        tenant: tenants[subdomain],
        host,
        hostname,
        subdomain,
        source: "subdomain",
        isUnknownSubdomain: false,
      };
    }

    return {
      tenant: tenants.default,
      host,
      hostname,
      subdomain,
      source: "unknown-subdomain",
      isUnknownSubdomain: true,
    };
  }

  // Use a previously selected tenant when browsing on bare localhost.
  const savedTenant = localStorage.getItem("selectedTenant");
  if (isKnownTenant(savedTenant)) {
    return {
      tenant: tenants[savedTenant],
      host,
      hostname,
      subdomain: savedTenant,
      source: "storage",
      isUnknownSubdomain: false,
    };
  }

  return {
    tenant: tenants.default,
    host,
    hostname,
    subdomain: "default",
    source: "default",
    isUnknownSubdomain: false,
  };
}

export function getTenantFromHostname() {
  return resolveTenantFromHost().tenant;
}
