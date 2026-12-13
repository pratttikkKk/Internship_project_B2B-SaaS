import React, { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import tenants from "../config/tenantconfig";
import { resolveTenantFromHost } from "../services/tenantservice";

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { tenant, host, subdomain, source, isUnknownSubdomain } =
    resolveTenantFromHost(window.location.host, location.search);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [ssoMessage, setSsoMessage] = useState("");

  function handleLogin(event) {
    event.preventDefault();

    localStorage.setItem("isAuthenticated", "true");
    localStorage.setItem("selectedTenant", tenant.id);
    navigate("/dashboard");
  }

  function handleTenantPreview(tenantId) {
    setSsoMessage("");
    navigate(`/?tenant=${tenantId}`);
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
          grid-template-columns: 1.15fr 0.85fr;
          background: #f5f2ff;
          font-family: Arial, sans-serif;
        }

        .login-left {
          padding: 65px 8%;
          display: flex;
          flex-direction: column;
          justify-content: center;
          background: linear-gradient(135deg, #eeeaff, #d9d0ff, #a994ff);
          overflow: hidden;
        }

        .brand {
          font-size: 32px;
          font-weight: 800;
          color: #17123d;
          margin-bottom: 50px;
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .brand-icon {
          font-size: 42px;
        }

        .login-left h1 {
          font-size: clamp(36px, 4vw, 54px);
          line-height: 1.15;
          color: #17123d;
          margin: 0;
        }

        .login-left h1 span {
          color: #6934ed;
        }

        .tagline {
          font-size: 19px;
          color: #29234e;
          margin-top: 22px;
        }

        .illustration {
          margin: 40px auto;
          width: 290px;
          height: 190px;
          border-radius: 25px;
          background: linear-gradient(145deg, #7545ed, #3515a8);
          box-shadow: 0 25px 45px #5733bb55;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 90px;
          transform: rotate(-5deg);
        }

        .features {
          display: flex;
          gap: 20px;
          flex-wrap: wrap;
          color: #21194c;
          font-weight: 600;
        }

        .feature {
          background: #ffffff75;
          padding: 13px;
          border-radius: 12px;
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
          max-width: 430px;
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
          margin-bottom: 22px;
        }

        .host-badge code {
          background: #ebe5ff;
          color: #4c27b8;
          padding: 2px 6px;
          border-radius: 6px;
          font-size: 12px;
        }

        .unknown-banner {
          padding: 12px 14px;
          border-radius: 10px;
          background: #fef3c7;
          border: 1px solid #f59e0b;
          color: #92400e;
          font-size: 13px;
          line-height: 1.45;
          margin-bottom: 18px;
        }

        .login-logo {
          text-align: center;
          color: #17123d;
          font-size: 30px;
          font-weight: 800;
          margin-bottom: 24px;
        }

        .login-card h2 {
          text-align: center;
          color: #17123d;
          font-size: 28px;
          margin: 0 0 8px;
        }

        .login-subtitle {
          text-align: center;
          color: #6b6682;
          margin: 0 0 26px;
        }

        .form-field {
          margin-bottom: 16px;
        }

        .field-label {
          display: block;
          font-size: 14px;
          font-weight: 600;
          color: #2c2547;
          margin-bottom: 6px;
        }

        .login-input {
          width: 100%;
          min-height: 48px;
          padding: 12px 16px;
          border: 1px solid #767676;
          border-radius: 10px;
          font-size: max(1rem, 16px);
          background: #fbfaff;
          color: #17123d;
        }

        .login-input:focus-visible {
          outline: 3px solid #652eea;
          outline-offset: 2px;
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
          min-height: 36px;
          padding: 6px 10px;
          border: 1px solid transparent;
          border-radius: 7px;
          background: transparent;
          color: #4c27b8;
          font-weight: 600;
          cursor: pointer;
        }

        .toggle-password-btn:focus-visible {
          outline: 2px solid #652eea;
          outline-offset: 2px;
        }

        .login-options {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 14px;
          margin: 6px 0 22px;
          color: #39334f;
        }

        .login-options label {
          display: flex;
          align-items: center;
          gap: 8px;
          cursor: pointer;
        }

        .login-options a {
          color: #5e35d5;
          text-decoration: none;
        }

        .signin-button {
          width: 100%;
          min-height: 48px;
          padding: 14px 16px;
          color: white;
          border: none;
          border-radius: 10px;
          font-size: 16px;
          font-weight: bold;
          cursor: pointer;
          transition: 0.2s;
        }

        .signin-button:hover {
          opacity: 0.92;
          transform: translateY(-1px);
        }

        .signin-button:focus-visible {
          outline: 3px solid #17123d;
          outline-offset: 2px;
        }

        .divider {
          text-align: center;
          color: #767676;
          margin: 22px 0;
          font-size: 14px;
        }

        .social-buttons {
          display: flex;
          gap: 12px;
        }

        .social-buttons button {
          flex: 1;
          min-height: 44px;
          padding: 11px;
          border: 1px solid #dedbea;
          border-radius: 9px;
          background: white;
          cursor: pointer;
          color: #39334f;
          font-weight: 600;
        }

        .social-buttons button:focus-visible {
          outline: 2px solid #652eea;
          outline-offset: 2px;
        }

        .sso-status {
          margin-top: 12px;
          padding: 10px 12px;
          border-radius: 8px;
          background: #f5f3ff;
          color: #4c27b8;
          font-size: 13px;
          text-align: center;
        }

        .tenant-switcher {
          margin-top: 22px;
          padding: 12px;
          border-radius: 10px;
          background: #faf9fd;
          border: 1px solid #ece8f8;
          text-align: center;
        }

        .tenant-switcher-label {
          display: block;
          font-size: 12px;
          color: #6b6682;
          margin-bottom: 8px;
        }

        .tenant-switcher-buttons {
          display: flex;
          justify-content: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .tenant-pill {
          padding: 6px 11px;
          border-radius: 999px;
          border: 1px solid #dcd6f2;
          background: #ffffff;
          color: #39334f;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }

        .tenant-pill.active {
          color: #ffffff;
          border-color: transparent;
        }

        .contact {
          text-align: center;
          color: #6b6682;
          font-size: 14px;
          margin-top: 22px;
        }

        .contact span {
          color: #6335df;
          font-weight: bold;
        }

        @media (max-width: 800px) {
          .login-page {
            grid-template-columns: 1fr;
          }

          .login-left {
            padding: 35px 25px;
          }

          .brand {
            margin-bottom: 30px;
          }

          .login-left h1 {
            font-size: 36px;
          }

          .illustration {
            width: 210px;
            height: 135px;
            font-size: 65px;
            margin: 26px auto;
          }

          .login-right {
            padding: 35px 22px;
          }
        }
      `}</style>

      <section className="login-left">
        <div className="brand">
          <span className="brand-icon" style={{ color: tenant.primaryColor }}>
            ◈
          </span>
          <span>{tenant.name}</span>
        </div>

        <h1>
          Your Workspace.
          <br />
          Your <span>Tenant.</span>
        </h1>

        <p className="tagline">
          Secure. Scalable. Multi-Tenant Ready.
        </p>

        <div className="illustration">
          💻
        </div>

        <div className="features">
          <div className="feature">🛡️ Enterprise<br />Grade Security</div>
          <div className="feature">⚡ Lightning<br />Fast Access</div>
          <div className="feature">👥 Built for<br />Teams</div>
        </div>
      </section>

      <section className="login-right">
        <div className="login-card">
          <div className="host-badge">
            <span>
              Host: <code>{host}</code>
            </span>
            <span>
              Tenant: <strong>{tenant.id}</strong> ({source})
            </span>
          </div>

          {isUnknownSubdomain && (
            <div className="unknown-banner" role="alert">
              No workspace matched subdomain <strong>{subdomain}</strong>. Showing the default{" "}
              <strong>{tenant.name}</strong> login screen.
            </div>
          )}

          <div className="login-logo">
            <span style={{ color: tenant.primaryColor }}>◈</span>{" "}
            {tenant.logo}
          </div>

          <h2>{tenant.welcomeMessage}</h2>

          <p className="login-subtitle">
            {tenant.description}
          </p>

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
                enterKeyHint="next"
                placeholder="name@company.com"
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
                  enterKeyHint="done"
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
                  style={{ accentColor: tenant.primaryColor }}
                />
                Remember me
              </label>

              <a href="mailto:admin@tenantos.com">
                Forgot Password?
              </a>
            </div>

            <button
              className="signin-button"
              type="submit"
              style={{ background: tenant.primaryColor }}
            >
              Sign In to {tenant.logo} →
            </button>
          </form>

          <div className="divider">Or continue with</div>

          <div className="social-buttons">
            <button
              type="button"
              onClick={() =>
                setSsoMessage("Google SSO will be connected once the backend auth service is added.")
              }
            >
              🌐 Google
            </button>
            <button
              type="button"
              onClick={() =>
                setSsoMessage("Microsoft SSO will be connected once the backend auth service is added.")
              }
            >
              🪟 Microsoft
            </button>
          </div>

          {ssoMessage && (
            <div className="sso-status" role="status">
              {ssoMessage}
            </div>
          )}

          <div className="tenant-switcher">
            <span className="tenant-switcher-label">
              Preview Tenant Login Screen (or visit <code>acme.localhost:5173</code> /{" "}
              <code>globex.localhost:5173</code>)
            </span>
            <div className="tenant-switcher-buttons">
              {Object.values(tenants).map((item) => {
                const isActive = item.id === tenant.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`tenant-pill ${isActive ? "active" : ""}`}
                    style={isActive ? { background: item.primaryColor } : undefined}
                    onClick={() => handleTenantPreview(item.id)}
                  >
                    {item.logo}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="contact">
            Don't have an account? <span>Contact Admin</span>
          </p>
        </div>
      </section>
    </div>
  );
}

export default Login;
