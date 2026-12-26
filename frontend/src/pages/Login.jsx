import React, { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api, errorText } from "../services/api";
import { buildTenantUrl, DEMO_WORKSPACES } from "../services/tenantservice";

function Login() {
  const {
    hostInfo,
    tenant,
    tenantLoading,
    tenantError,
    authLoading,
    isAuthenticated,
    sessionNotice,
    login,
  } = useTenantAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState("");

  // Platform portal state (bare localhost)
  const [health, setHealth] = useState({ status: "checking", database: "checking" });
  const [customSlug, setCustomSlug] = useState("");
  const [showRegister, setShowRegister] = useState(false);
  const [regForm, setRegForm] = useState({
    companyName: "",
    slug: "",
    adminName: "",
    adminEmail: "",
    password: "",
  });
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState("");
  const [regSuccess, setRegSuccess] = useState(null);

  useEffect(() => {
    if (!hostInfo.isRootPortal) return;
    let active = true;
    api
      .getHealth()
      .then((res) => {
        if (active) setHealth(res.data || { status: "ok", database: "connected" });
      })
      .catch(() => {
        if (active) setHealth({ status: "degraded", database: "disconnected" });
      });
    return () => {
      active = false;
    };
  }, [hostInfo.isRootPortal]);

  if (!tenantLoading && !authLoading && isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const accentColor = tenant?.primaryColor || "#6338d6";
  const displayLogo = tenant?.logo || "TenantOS";
  const displayName = tenant?.name || "TenantOS";

  async function handleLogin(event) {
    event.preventDefault();
    setLoginError("");
    setSubmitting(true);
    try {
      await login({ email: email.trim(), password, remember });
    } catch (err) {
      setLoginError(err.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  function handleSlugJump(event) {
    event.preventDefault();
    const cleaned = customSlug.trim().toLowerCase();
    if (!cleaned) return;
    window.location.href = buildTenantUrl(cleaned);
  }

  async function handleRegisterCompany(event) {
    event.preventDefault();
    setRegError("");
    setRegSuccess(null);
    setRegSubmitting(true);
    try {
      const res = await api.registerCompany({
        companyName: regForm.companyName.trim(),
        slug: regForm.slug.trim().toLowerCase(),
        adminName: regForm.adminName.trim(),
        adminEmail: regForm.adminEmail.trim(),
        password: regForm.password,
      });
      setRegSuccess(res.data);
      setRegForm({
        companyName: "",
        slug: "",
        adminName: "",
        adminEmail: "",
        password: "",
      });
    } catch (err) {
      setRegError(errorText(err, "Registration failed"));
    } finally {
      setRegSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <style>{`
        * {
          box-sizing: border-box;
        }

        .login-page {
          min-height: 100vh;
          display: grid;
          grid-template-columns: 1.1fr 0.9fr;
          background: #f5f2ff;
          font-family: Arial, sans-serif;
        }

        .login-left {
          padding: 60px 8%;
          display: flex;
          flex-direction: column;
          justify-content: center;
         background: linear-gradient(
  135deg,
  color-mix(in srgb, var(--tenant-primary) 10%, white),
  color-mix(in srgb, var(--tenant-primary) 30%, white),
  color-mix(in srgb, var(--tenant-primary) 50%, white)
);
          overflow: hidden;
        }

        .brand {
          font-size: 32px;
          font-weight: 800;
          color: #17123d;
          margin-bottom: 44px;
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .brand-icon {
          font-size: 42px;
        }

        .login-left h1 {
          font-size: clamp(34px, 4vw, 52px);
          line-height: 1.15;
          color: #17123d;
          margin: 0;
        }

        .login-left h1 span {
  color: var(--tenant-primary);
}
        .tagline {
          font-size: 18px;
          color: #29234e;
          margin-top: 20px;
        }

        .illustration {
          margin: 36px auto;
          width: 280px;
          height: 180px;
          border-radius: 25px;
          background: linear-gradient(145deg, var(--tenant-primary), #3515a8);
          box-shadow: 0 25px 45px color-mix(in srgb, var(--tenant-primary) 35%, transparent);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 84px;
          transform: rotate(-5deg);
        }

        .features {
          display: flex;
          gap: 16px;
          flex-wrap: wrap;
          color: #21194c;
          font-weight: 600;
        }

        .feature {
          background: #ffffff75;
          padding: 12px 14px;
          border-radius: 12px;
          font-size: 14px;
        }

        .login-right {
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 35px;
          background: #ffffff;
        }

        .login-card {
          width: 100%;
          max-width: 450px;
        }

        .host-badge {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          padding: 10px 14px;
          border-radius: 10px;
          background: #f6f4ff;
          border: 1px solid #e4ddff;
          color: #39334f;
          font-size: 12px;
          margin-bottom: 20px;
        }

        .host-badge code {
          background: #ebe5ff;
          color: #4c27b8;
          padding: 2px 6px;
          border-radius: 6px;
          font-size: 12px;
        }

        .error-banner {
          padding: 12px 14px;
          border-radius: 10px;
          background: #fef2f2;
          border: 1px solid #fca5a5;
          color: #991b1b;
          font-size: 13px;
          line-height: 1.5;
          margin-bottom: 18px;
        }

        .success-banner {
          padding: 12px 14px;
          border-radius: 10px;
          background: #ecfdf5;
          border: 1px solid #6ee7b7;
          color: #065f46;
          font-size: 13px;
          line-height: 1.5;
          margin-bottom: 18px;
        }

        .info-banner {
          padding: 11px 14px;
          border-radius: 10px;
          background: #f5f3ff;
          border: 1px solid #ddd6fe;
          color: #4c27b8;
          font-size: 12px;
          line-height: 1.5;
          margin-top: 16px;
        }

        .login-logo {
          text-align: center;
          color: #17123d;
          font-size: 30px;
          font-weight: 800;
          margin-bottom: 18px;
        }

        .login-card h2 {
          text-align: center;
          color: #17123d;
          font-size: 26px;
          margin: 0 0 8px;
        }

        .login-subtitle {
          text-align: center;
          color: #6b6682;
          margin: 0 0 24px;
          font-size: 14px;
        }

        .form-field {
          margin-bottom: 15px;
        }

        .field-label {
          display: block;
          font-size: 13px;
          font-weight: 600;
          color: #2c2547;
          margin-bottom: 6px;
        }

        .login-input {
          width: 100%;
          min-height: 46px;
          padding: 11px 14px;
          border: 1px solid #cfc9e2;
          border-radius: 10px;
          font-size: 15px;
          background: #fbfaff;
          color: #17123d;
        }

        .login-input:focus-visible {
          outline: 3px solid #652eea;
          outline-offset: 1px;
          border-color: #652eea;
        }

        .password-wrap {
          position: relative;
        }

        .toggle-password-btn {
          position: absolute;
          right: 8px;
          top: 50%;
          transform: translateY(-50%);
          min-height: 34px;
          padding: 5px 10px;
          border: none;
          border-radius: 7px;
          background: transparent;
          color: #4c27b8;
          font-weight: 600;
          cursor: pointer;
        }

        .login-options {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 13px;
          margin: 6px 0 20px;
          color: #39334f;
        }

        .login-options label {
          display: flex;
          align-items: center;
          gap: 8px;
          cursor: pointer;
        }

        .signin-button {
          width: 100%;
          min-height: 48px;
          padding: 13px 16px;
          color: white;
          border: none;
          border-radius: 10px;
          font-size: 15px;
          font-weight: bold;
          cursor: pointer;
          transition: 0.2s;
        }

        .signin-button:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .secondary-btn {
          width: 100%;
          min-height: 42px;
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid #d7cff2;
          background: #faf9fd;
          color: #4c27b8;
          font-weight: 600;
          cursor: pointer;
          margin-top: 10px;
        }

        .tenant-switcher {
          margin-top: 22px;
          padding: 14px;
          border-radius: 12px;
          background: #faf9fd;
          border: 1px solid #ece8f8;
          text-align: center;
        }

        .tenant-switcher-label {
          display: block;
          font-size: 12px;
          color: #6b6682;
          margin-bottom: 10px;
        }

        .tenant-switcher-buttons {
          display: flex;
          justify-content: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .tenant-pill {
          padding: 7px 12px;
          border-radius: 999px;
          border: 1px solid #dcd6f2;
          background: #ffffff;
          color: #39334f;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
        }

        .tenant-pill.active {
          color: #ffffff;
          border-color: transparent;
        }

        .workspace-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
          margin: 16px 0;
        }

        .workspace-card {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 12px;
          border-radius: 12px;
          border: 1px solid #e4ddff;
          background: #faf9fd;
          text-decoration: none;
          color: #17123d;
          transition: 0.15s ease;
        }

        .workspace-card:hover {
          border-color: #7c3aed;
          transform: translateY(-2px);
        }

        @media (max-width: 850px) {
          .login-page {
            grid-template-columns: 1fr;
          }
          .login-left {
            padding: 35px 25px;
          }
          .illustration {
            display: none;
          }
        }
      `}</style>

      <section className="login-left">
        <div className="brand">
          <span className="brand-icon" style={{ color: accentColor }}>
            ◈
          </span>
          <span>{displayName}</span>
        </div>

        <h1>
          Your Workspace.
          <br />
          Your <span>Tenant.</span>
        </h1>

        <p className="tagline">
          Wildcard Subdomain Resolution · Isolated Tenant Databases · RBAC
        </p>

        <div className="illustration">💻</div>

        <div className="features">
          <div className="feature">🌐 Wildcard Subdomains</div>
          <div className="feature">🗄️ Per-Tenant MongoDB</div>
          <div className="feature">🔐 JWT + RBAC</div>
        </div>
      </section>

      <section className="login-right">
        <div className="login-card">
          <div className="host-badge">
            <span>
              Host: <code>{hostInfo.host}</code>
            </span>
            <span>
              {hostInfo.isRootPortal
                ? "Platform Root"
                : `Subdomain: ${hostInfo.slug || "invalid"} (${hostInfo.source})`}
            </span>
          </div>

          {hostInfo.isRootPortal ? (
            <>
              <div className="login-logo">
                <span style={{ color: "#6338d6" }}>◈</span> TenantOS
              </div>
              <h2>Select or Register Workspace</h2>
              <p className="login-subtitle">
                Visit a tenant subdomain (<code>&lt;slug&gt;.localhost:5173</code>) to sign in.
                API Status:{" "}
                <strong style={{ color: health.status === "ok" ? "#15803d" : "#b91c1c" }}>
                  {health.status} ({health.database})
                </strong>
              </p>

              <div className="workspace-grid">
                {DEMO_WORKSPACES.map((ws) => (
                  <a key={ws.slug} href={buildTenantUrl(ws.slug)} className="workspace-card">
                    <strong style={{ color: ws.color, fontSize: "14px" }}>{ws.label}</strong>
                    <span style={{ fontSize: "12px", color: "#4b4563" }}>{ws.name}</span>
                    <code style={{ fontSize: "11px", color: "#6b6682" }}>{ws.slug}.localhost</code>
                  </a>
                ))}
              </div>

              <form onSubmit={handleSlugJump} style={{ display: "flex", gap: "8px", marginTop: "12px" }}>
                <input
                  className="login-input"
                  placeholder="Enter workspace slug (e.g. acme)"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                />
                <button
                  type="submit"
                  className="signin-button"
                  style={{ width: "auto", padding: "0 18px", background: "#6338d6" }}
                >
                  Open →
                </button>
              </form>

              <button
                type="button"
                className="secondary-btn"
                onClick={() => {
                  setShowRegister(!showRegister);
                  setRegError("");
                  setRegSuccess(null);
                }}
              >
                {showRegister ? "Hide Workspace Registration" : "+ Register New Company Workspace"}
              </button>

              {showRegister && (
                <form onSubmit={handleRegisterCompany} style={{ marginTop: "18px" }}>
                  {regError && (
                    <div className="error-banner" role="alert">
                      {regError}
                    </div>
                  )}
                  {regSuccess && (
                    <div className="success-banner" role="status">
                      Workspace <strong>{regSuccess.tenant.name}</strong> provisioned!{" "}
                      <a href={buildTenantUrl(regSuccess.tenant.slug)} style={{ fontWeight: "bold", color: "#065f46" }}>
                        Open {regSuccess.tenant.slug}.localhost →
                      </a>
                    </div>
                  )}

                  <div className="form-field">
                    <label className="field-label" htmlFor="reg-company">Company Name</label>
                    <input
                      id="reg-company"
                      className="login-input"
                      required
                      placeholder="Acme Labs"
                      value={regForm.companyName}
                      onChange={(e) => setRegForm({ ...regForm, companyName: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="field-label" htmlFor="reg-slug">Subdomain Slug</label>
                    <input
                      id="reg-slug"
                      className="login-input"
                      required
                      placeholder="acme-labs (3-40 lowercase chars)"
                      value={regForm.slug}
                      onChange={(e) => setRegForm({ ...regForm, slug: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="field-label" htmlFor="reg-admin">Owner Name</label>
                    <input
                      id="reg-admin"
                      className="login-input"
                      required
                      placeholder="Jane Owner"
                      value={regForm.adminName}
                      onChange={(e) => setRegForm({ ...regForm, adminName: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="field-label" htmlFor="reg-email">Owner Email</label>
                    <input
                      id="reg-email"
                      type="email"
                      className="login-input"
                      required
                      placeholder="owner@acme-labs.com"
                      value={regForm.adminEmail}
                      onChange={(e) => setRegForm({ ...regForm, adminEmail: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="field-label" htmlFor="reg-password">
                      Password (12+ chars, 3 of upper/lower/digit/symbol)
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      className="login-input"
                      required
                      placeholder="StrongPassword123!"
                      value={regForm.password}
                      onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    />
                  </div>
                  <button
                    type="submit"
                    className="signin-button"
                    disabled={regSubmitting}
                    style={{ background: "#15803d" }}
                  >
                    {regSubmitting ? "Provisioning Database..." : "Create Tenant Workspace"}
                  </button>
                </form>
              )}

              {import.meta.env.DEV && (
                <div className="info-banner">
                  <strong>Development only: seeded demo accounts</strong>
                  <br />
                  <code>admin@acme.com</code> on <code>acme.localhost:5173</code> ·{" "}
                  <code>admin@globex.com</code> on <code>globex.localhost:5173</code>
                  <br />
                  Use the password printed by <code>npm run db:seed</code> in the backend.
                </div>
              )}
            </>
          ) : tenantLoading ? (
            <div style={{ textAlign: "center", padding: "40px 10px", color: "#51466f" }}>
              Resolving tenant <strong>{hostInfo.slug}</strong> from Master DB...
            </div>
          ) : tenantError ? (
            <>
              <div className="login-logo">
                <span style={{ color: "#dc2626" }}>◈</span> Workspace Unavailable
              </div>
              <div className="error-banner" role="alert">
                <strong>{tenantError.code}</strong> ({tenantError.status || "Error"}):{" "}
                {tenantError.message}
              </div>
              {hostInfo.source === "query" && tenantError.code === "TENANT_REQUIRED" ? (
                <p className="login-subtitle">
                  <code>?tenant=</code> mode is a development-only fallback. The backend ignored the{" "}
                  <code>X-Tenant-Slug</code> header because <code>ALLOW_DEV_TENANT_HEADER</code> is not
                  enabled, so it could not tell which tenant you meant. This does not mean{" "}
                  <code>{hostInfo.slug}</code> is missing. Open{" "}
                  <a href={buildTenantUrl(hostInfo.slug)}>{buildTenantUrl(hostInfo.slug)}</a> to select
                  the tenant by hostname instead.
                </p>
              ) : tenantError.code === "TENANT_NOT_FOUND" || tenantError.code === "TENANT_INACTIVE" ? (
                <p className="login-subtitle">
                  No active workspace in the Master DB matched{" "}
                  <code>{hostInfo.slug || hostInfo.hostname}</code>.
                </p>
              ) : (
                <p className="login-subtitle">
                  The workspace for <code>{hostInfo.slug || hostInfo.hostname}</code> could not be
                  resolved.
                </p>
              )}
              <a
                href={buildTenantUrl(null)}
                className="signin-button"
                style={{
                  display: "grid",
                  placeItems: "center",
                  textDecoration: "none",
                  background: "#6338d6",
                }}
              >
                ← Go to TenantOS Platform Portal
              </a>

              <div className="tenant-switcher">
                <span className="tenant-switcher-label">Active Demo Subdomains</span>
                <div className="tenant-switcher-buttons">
                  {DEMO_WORKSPACES.map((ws) => (
                    <a key={ws.slug} href={buildTenantUrl(ws.slug)} className="tenant-pill">
                      {ws.label}
                    </a>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
             <div className="login-logo">
  {tenant?.logoUrl ? (
    <img
      src={tenant.logoUrl}
      alt={`${displayName} logo`}
      style={{
        width: "150px",
        height: "45px",
        objectFit: "contain",
      }}
    />
  ) : (
    <>
      <span style={{ color: accentColor }}>◈</span> {displayLogo}
    </>
  )}
</div>

              <h2>{tenant.welcomeMessage}</h2>
              <p className="login-subtitle">{tenant.description}</p>

              {sessionNotice && !loginError && (
                <div
                  role="status"
                  style={{
                    background: "#fffbeb",
                    border: "1px solid #fcd34d",
                    color: "#92400e",
                    padding: "12px 14px",
                    borderRadius: "10px",
                    marginBottom: "16px",
                    fontSize: "13px",
                  }}
                >
                  {sessionNotice}
                </div>
              )}

              {loginError && (
                <div className="error-banner" role="alert">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleLogin}>
                <div className="form-field">
                  <label className="field-label" htmlFor="login-email">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    name="email"
                    className="login-input"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    placeholder={`admin@${tenant.slug}.com`}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="form-field">
                  <label className="field-label" htmlFor="login-password">
                    Password
                  </label>
                  <div className="password-wrap">
                    <input
                      id="login-password"
                      name="password"
                      className="login-input"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      style={{ paddingRight: "68px" }}
                    />

                    <button
                      type="button"
                      className="toggle-password-btn"
                      aria-pressed={showPassword}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                <div className="login-options">
                  <label htmlFor="login-remember">
                    <input
                      id="login-remember"
                      name="remember"
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      style={{ accentColor }}
                    />
                    Remember me
                  </label>
                  <span style={{ color: "#6b6682" }}>
                    Plan: <strong style={{ textTransform: "capitalize" }}>{tenant.subscription?.plan || "Not specified"}</strong>
                  </span>
                </div>

                <button
                  className="signin-button"
                  type="submit"
                  disabled={submitting}
                  style={{ background: accentColor }}
                >
                  {submitting ? "Signing in..." : `Sign In to ${displayLogo} →`}
                </button>
              </form>

              {import.meta.env.DEV && (
                <div className="info-banner">
                  Development only: seeded owner for <strong>{tenant.slug}</strong> is{" "}
                  <code>admin@{tenant.slug}.com</code>. Use the password printed by{" "}
                  <code>npm run db:seed</code>.
                </div>
              )}

              <div className="tenant-switcher">
                <span className="tenant-switcher-label">Switch Tenant Subdomain</span>
                <div className="tenant-switcher-buttons">
                  <a href={buildTenantUrl(null)} className="tenant-pill">
                    Platform Portal
                  </a>
                  {DEMO_WORKSPACES.map((ws) => {
                    const isActive = ws.slug === tenant.slug;
                    return (
                      <a
                        key={ws.slug}
                        href={buildTenantUrl(ws.slug)}
                        className={`tenant-pill ${isActive ? "active" : ""}`}
                        style={isActive ? { background: ws.color } : undefined}
                      >
                        {ws.label}
                      </a>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default Login;
