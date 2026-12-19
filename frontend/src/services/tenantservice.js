const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const BASE_DOMAIN = (import.meta.env.VITE_TENANT_BASE_DOMAIN || "").trim().toLowerCase();

/**
 * Resolves the tenant slug from `window.location.host` (Week 1 Wildcard UI)
 * or an explicit `?tenant=` query parameter when testing on bare localhost.
 */
export function resolveHostContext(
  host = window.location.host,
  search = window.location.search
) {
  const cleanHost = String(host || "").trim();
  const hostname = cleanHost.split(":")[0].toLowerCase();
  const params = new URLSearchParams(search || "");
  const querySlug = params.get("tenant")?.trim().toLowerCase() || "";

  if (querySlug) {
    return {
      slug: querySlug,
      host: cleanHost,
      hostname,
      source: "query",
      isRootPortal: false,
      isNestedSubdomain: false,
      isValidFormat: SLUG_RE.test(querySlug),
    };
  }

  const isIpAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
  const isBareLocal = hostname === "localhost" || hostname === "127.0.0.1";

  if (!isIpAddress && !isBareLocal) {
    if (hostname.endsWith(".localhost")) {
      const sub = hostname.slice(0, -".localhost".length);
      if (sub.includes(".")) {
        return {
          slug: null,
          host: cleanHost,
          hostname,
          source: "hostname",
          isRootPortal: false,
          isNestedSubdomain: true,
          isValidFormat: false,
        };
      }
      if (sub && sub !== "www") {
        return {
          slug: sub,
          host: cleanHost,
          hostname,
          source: "hostname",
          isRootPortal: false,
          isNestedSubdomain: false,
          isValidFormat: SLUG_RE.test(sub),
        };
      }
    } else if (BASE_DOMAIN && hostname.endsWith(`.${BASE_DOMAIN}`)) {
      const sub = hostname.slice(0, -`.${BASE_DOMAIN}`.length);
      if (sub.includes(".")) {
        return {
          slug: null,
          host: cleanHost,
          hostname,
          source: "hostname",
          isRootPortal: false,
          isNestedSubdomain: true,
          isValidFormat: false,
        };
      }
      if (sub && sub !== "www") {
        return {
          slug: sub,
          host: cleanHost,
          hostname,
          source: "hostname",
          isRootPortal: false,
          isNestedSubdomain: false,
          isValidFormat: SLUG_RE.test(sub),
        };
      }
    } else {
      const parts = hostname.split(".");
      if (parts.length >= 3) {
        const sub = parts[0];
        if (sub && sub !== "www") {
          return {
            slug: sub,
            host: cleanHost,
            hostname,
            source: "hostname",
            isRootPortal: false,
            isNestedSubdomain: parts.length > 3,
            isValidFormat: SLUG_RE.test(sub),
          };
        }
      }
    }
  }

  return {
    slug: null,
    host: cleanHost,
    hostname,
    source: "root",
    isRootPortal: true,
    isNestedSubdomain: false,
    isValidFormat: true,
  };
}

/**
 * Builds the URL to switch to a specific tenant subdomain in local dev or production.
 */
export function buildTenantUrl(slug, path = "/") {
  const { protocol, port, hostname } = window.location;
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const portSuffix = port ? `:${port}` : "";

  if (!slug) {
    if (hostname === "localhost" || hostname.endsWith(".localhost")) {
      return `${protocol}//localhost${portSuffix}${cleanPath}`;
    }
    if (BASE_DOMAIN) {
      return `${protocol}//${BASE_DOMAIN}${portSuffix}${cleanPath}`;
    }
    return cleanPath;
  }

  if (hostname === "localhost" || hostname.endsWith(".localhost")) {
    return `${protocol}//${slug}.localhost${portSuffix}${cleanPath}`;
  }
  if (BASE_DOMAIN) {
    return `${protocol}//${slug}.${BASE_DOMAIN}${portSuffix}${cleanPath}`;
  }
  return `${cleanPath}?tenant=${encodeURIComponent(slug)}`;
}

export const DEMO_WORKSPACES = [
  { slug: "acme", label: "ACME", name: "ACME Technologies", color: "#2563eb" },
  { slug: "globex", label: "GLOBEX", name: "Globex Solutions", color: "#7c3aed" },
  { slug: "company-a", label: "COMPANY A", name: "Company A", color: "#2563eb" },
  { slug: "company-b", label: "COMPANY B", name: "Company B", color: "#dc2626" },
];
