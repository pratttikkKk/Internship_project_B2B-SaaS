import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, onUnauthorized } from "../services/api";
import { resolveHostContext } from "../services/tenantservice";

const TenantAuthContext = createContext(null);

const tokenKeyFor = (slug) => `tenantos_token:${slug}`;

function readStoredToken(slug) {
  if (!slug) return null;
  const key = tokenKeyFor(slug);
  return localStorage.getItem(key) || sessionStorage.getItem(key) || null;
}

function writeStoredToken(slug, token, remember) {
  if (!slug) return;
  const key = tokenKeyFor(slug);
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
  if (token) {
    (remember ? localStorage : sessionStorage).setItem(key, token);
  }
}

function normalizeTenant(raw) {
  if (!raw) return null;

  const branding = raw.branding || {};

  return {
    ...raw,
    primaryColor: branding.primaryColor || "#6338d6",
    logo: branding.logo || raw.name,
    logoUrl: branding.logoUrl || null,
    welcomeMessage: branding.welcomeMessage || `Welcome to ${raw.name}`,
    description: branding.description || "Sign in to access your workspace",
  };
}

export function TenantAuthProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  // In ?tenant=<slug> mode the slug belongs to the whole visit, but links and redirects inside
  // the app do not carry it. Remember it, and put it back in the address so a reload works too.
  const [tenantSearch] = useState(() => {
    const slug = new URLSearchParams(window.location.search).get("tenant");
    return slug ? `?${new URLSearchParams({ tenant: slug })}` : "";
  });
  const hostInfo = useMemo(() => resolveHostContext(window.location.host, tenantSearch), [tenantSearch]);

  useEffect(() => {
    if (tenantSearch && !new URLSearchParams(location.search).has("tenant")) {
      navigate({ pathname: location.pathname, search: tenantSearch }, { replace: true });
    }
  }, [tenantSearch, location.pathname, location.search, navigate]);

  const [tenant, setTenant] = useState(null);
  const [tenantLoading, setTenantLoading] = useState(!hostInfo.isRootPortal);
  const [tenantError, setTenantError] = useState(null);

  const [token, setToken] = useState(() => readStoredToken(hostInfo.slug));
  const [user, setUser] = useState(null);
  // Why the user is back on the login page, e.g. an expired session.
  const [sessionNotice, setSessionNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(Boolean(hostInfo.slug && readStoredToken(hostInfo.slug)));
  useEffect(() => {
    const root = document.documentElement;
    const primary = tenant?.primaryColor || "#6338d6";
    const logo = tenant?.logo || "TenantOS";
    const logoUrl = tenant?.logoUrl ? `url("${String(tenant.logoUrl).replace(/"/g, '\\"')}")` : "none";

    root.style.setProperty("--tenant-primary", primary);
    root.style.setProperty("--tenant-logo", JSON.stringify(logo));
    root.style.setProperty("--tenant-logo-url", logoUrl);
    document.title = tenant?.name ? `${tenant.name} — TenantOS` : "TenantOS — Multi-Tenant B2B SaaS";
  }, [tenant]);
  const clearSession = useCallback(
    (slugOverride) => {
      const targetSlug = slugOverride || hostInfo.slug;
      writeStoredToken(targetSlug, null, true);
      setToken(null);
      setUser(null);
    },
    [hostInfo.slug]
  );

  // The backend no longer accepts this session: forget it, which sends the user to the login page.
  useEffect(
    () =>
      onUnauthorized((rejectedToken) => {
        if (rejectedToken !== token) return; // late answer for a session that is already gone
        // Another tab may have stored a newer session for this tenant; leave that one alone.
        if (readStoredToken(hostInfo.slug) === rejectedToken) writeStoredToken(hostInfo.slug, null, true);
        setToken(null);
        setUser(null);
        setSessionNotice("Your session has ended. Please sign in again.");
      }),
    [hostInfo.slug, token]
  );

  const loadTenantAndSession = useCallback(async () => {
    if (hostInfo.isRootPortal) {
      setTenant(null);
      setTenantError(null);
      setTenantLoading(false);
      setUser(null);
      setToken(null);
      setAuthLoading(false);
      return;
    }

    if (hostInfo.isNestedSubdomain) {
      setTenant(null);
      setTenantError({
        status: 400,
        code: "TENANT_INVALID",
        message: "Nested subdomains are not allowed. Use a single subdomain like your-company.localhost.",
      });
      setTenantLoading(false);
      setAuthLoading(false);
      return;
    }

    if (!hostInfo.slug || !hostInfo.isValidFormat) {
      setTenant(null);
      setTenantError({
        status: 400,
        code: "TENANT_INVALID",
        message: "The tenant subdomain in the URL is malformed.",
      });
      setTenantLoading(false);
      setAuthLoading(false);
      return;
    }

    setTenantLoading(true);
    setTenantError(null);

    try {
      const res = await api.getTenant(hostInfo);
      const resolvedTenant = normalizeTenant(res.data);
      setTenant(resolvedTenant);
      setTenantError(null);

      const stored = readStoredToken(resolvedTenant.slug);
      setToken(stored);

      if (stored) {
        setAuthLoading(true);
        try {
          const meRes = await api.getMe(hostInfo, stored);
          setUser(meRes.data);
        } catch (err) {
          setUser(null);
          if (err.status === 403) {
            clearSession(resolvedTenant.slug); // the token belongs to another tenant
          } else if (err.status !== 401) {
            // Server or network trouble says nothing about the session, so it is kept.
            setSessionNotice("We could not check your session. Reload the page to try again, or sign in.");
          }
        } finally {
          setAuthLoading(false);
        }
      } else {
        setUser(null);
        setAuthLoading(false);
      }
    } catch (err) {
      setTenant(null);
      setTenantError({
        status: err.status || 500,
        code: err.code || "TENANT_RESOLUTION_FAILED",
        message: err.message || "Failed to resolve tenant.",
      });
      setUser(null);
      setAuthLoading(false);
    } finally {
      setTenantLoading(false);
    }
  }, [hostInfo, clearSession]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadTenantAndSession();
    });
    return () => {
      cancelled = true;
    };
  }, [loadTenantAndSession]);

  const login = useCallback(
    async ({ email, password, remember = false }) => {
      if (!hostInfo.slug || !tenant) {
        throw new Error("No active tenant workspace resolved.");
      }
      const loginRes = await api.login(hostInfo, { email, password });
      const issuedToken = loginRes.data.token;
      // Verify JWT and fetch resolved RBAC permissions via GET /api/auth/me. The token is kept only
      // after that worked: a login that shows an error must not leave a session behind.
      const meRes = await api.getMe(hostInfo, issuedToken);
      writeStoredToken(tenant.slug, issuedToken, remember);
      setToken(issuedToken);
      setUser(meRes.data);
      setSessionNotice("");
      return meRes.data;
    },
    [hostInfo, tenant]
  );

  const logout = useCallback(() => {
    clearSession(tenant?.slug || hostInfo.slug);
    setSessionNotice("");
  }, [clearSession, tenant?.slug, hostInfo.slug]);

  /** The backend ends every session on a password change and returns a new token for this one. */
  const changePassword = useCallback(
    async (passwords) => {
      const res = await api.changePassword(hostInfo, token, passwords);
      const remembered = localStorage.getItem(tokenKeyFor(hostInfo.slug)) !== null;
      writeStoredToken(hostInfo.slug, res.data.token, remembered);
      setToken(res.data.token);
    },
    [hostInfo, token]
  );

  /** Reloads the signed-in user after they changed their own account. */
  const refreshUser = useCallback(async () => {
    const res = await api.getMe(hostInfo, token);
    setUser(res.data);
  }, [hostInfo, token]);

  /** Reloads tenant and user behind the current page. If that fails, everything stays as it was. */
  const refreshTenant = useCallback(async () => {
    const [tenantRes, meRes] = await Promise.all([api.getTenant(hostInfo), api.getMe(hostInfo, token)]);
    setTenant(normalizeTenant(tenantRes.data));
    setUser(meRes.data);
  }, [hostInfo, token]);

  /** Shows branding the backend has just saved, without reloading the tenant or the page. */
  const applyBranding = useCallback((branding) => {
    setTenant((prev) => (prev ? normalizeTenant({ ...prev, branding }) : prev));
  }, []);

  const hasPermission = useCallback(
    (permission) => Boolean(user?.permissions?.includes(permission)),
    [user]
  );

  const value = useMemo(
    () => ({
      hostInfo,
      tenant,
      tenantLoading,
      tenantError,
      token,
      user,
      authLoading,
      sessionNotice,
      isAuthenticated: Boolean(token && user && tenant),
      login,
      logout,
      hasPermission,
      changePassword,
      refreshTenant,
      refreshUser,
      applyBranding,
    }),
    [
      hostInfo,
      tenant,
      tenantLoading,
      tenantError,
      token,
      user,
      authLoading,
      sessionNotice,
      login,
      logout,
      hasPermission,
      changePassword,
      refreshTenant,
      refreshUser,
      applyBranding,
    ]
  );

  return <TenantAuthContext.Provider value={value}>{children}</TenantAuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTenantAuth() {
  const ctx = useContext(TenantAuthContext);
  if (!ctx) throw new Error("useTenantAuth must be used inside TenantAuthProvider");
  return ctx;
}
