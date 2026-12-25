import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "../services/api";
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

  const tenantLogos = {
    acme: "/logos/acme.svg",
    globex: "/logos/globex.svg",
    "company-a": "/logos/company-a.svg",
    "company-b": "/logos/company-b.svg",
  };

  return {
    ...raw,
    primaryColor: branding.primaryColor || "#6338d6",
    logo: branding.logo || raw.name,
    logoUrl:
      branding.logoUrl !== undefined
        ? branding.logoUrl
        : Object.keys(branding).length === 0
          ? tenantLogos[raw.slug] || null
          : null,
    welcomeMessage: branding.welcomeMessage || `Welcome to ${raw.name}`,
    description: branding.description || "Sign in to access your workspace",
  };
}

export function TenantAuthProvider({ children }) {
  const location = useLocation();
  const hostInfo = useMemo(
    () => resolveHostContext(window.location.host, location.search),
    [location.search]
  );

  const [tenant, setTenant] = useState(null);
  const [tenantLoading, setTenantLoading] = useState(!hostInfo.isRootPortal);
  const [tenantError, setTenantError] = useState(null);

  const [token, setToken] = useState(() => readStoredToken(hostInfo.slug));
  const [user, setUser] = useState(null);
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
        message: "Nested subdomains are not allowed. Use a single subdomain like acme.localhost.",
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
        } catch {
          clearSession(resolvedTenant.slug);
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
      writeStoredToken(tenant.slug, issuedToken, remember);
      setToken(issuedToken);

      // Verify JWT and fetch resolved RBAC permissions via GET /api/auth/me
      const meRes = await api.getMe(hostInfo, issuedToken);
      setUser(meRes.data);
      return meRes.data;
    },
    [hostInfo, tenant]
  );

  const logout = useCallback(() => {
    clearSession(tenant?.slug || hostInfo.slug);
  }, [clearSession, tenant?.slug, hostInfo.slug]);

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
      isAuthenticated: Boolean(token && user && tenant),
      login,
      logout,
      hasPermission,
      refreshTenant: loadTenantAndSession,
    }),
    [
      hostInfo,
      tenant,
      tenantLoading,
      tenantError,
      token,
      user,
      authLoading,
      login,
      logout,
      hasPermission,
      loadTenantAndSession,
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
