import React from "react";
import { useNavigate } from "react-router-dom";
import { useTenantAuth } from "../context/TenantAuthContext";

function getInitials(name) {
  const parts = String(name || "User").trim().split(/\s+/);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function Navbar() {
  const navigate = useNavigate();
  const { tenant, user, logout } = useTenantAuth();

  function handleLogout() {
    logout();
    navigate("/");
  }

  return (
    <>
      <style>{`
        .navbar {
          min-height: 80px;
          background: var(--card-bg);
          border-bottom: 1px solid var(--border-color);
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 30px;
          box-sizing: border-box;
          gap: 18px;
          font-family: Arial, sans-serif;
          transition: 0.3s;
        }

        .navbar-heading h3 {
          margin: 0;
          color: var(--text-color);
          font-size: 21px;
        }

        .navbar-subtitle {
          color: var(--secondary-text, #89839e);
          font-size: 12px;
          display: block;
          margin-top: 5px;
        }

        .navbar-right {
          display: flex;
          align-items: center;
          gap: 17px;
        }

        .navbar-avatar {
          width: 42px;
          height: 42px;
          flex-shrink: 0;
          border-radius: 13px;
          background: linear-gradient(135deg, #9b7aff, #6338d6);
          color: white;
          display: flex;
          justify-content: center;
          align-items: center;
          font-weight: bold;
        }

        .navbar-admin {
          line-height: 1.5;
          color: var(--text-color);
        }

        .navbar-admin small {
          color: var(--secondary-text, #89839e);
          text-transform: capitalize;
        }

        .navbar-logout {
          padding: 11px 17px;
          background: #f2edff;
          color: #6338d6;
          border: none;
          border-radius: 9px;
          font-weight: bold;
          cursor: pointer;
          transition: 0.2s;
        }

        .navbar-logout:hover {
          background: #6338d6;
          color: white;
        }

        @media (max-width: 600px) {
          .navbar {
            padding: 10px 12px;
            min-height: 70px;
          }

          .navbar-subtitle,
          .navbar-admin {
            display: none;
          }

          .navbar-right {
            gap: 10px;
          }

          .navbar-avatar {
            width: 36px;
            height: 36px;
          }

          .navbar-logout {
            padding: 9px 11px;
            font-size: 12px;
          }
        }
      `}</style>

      <header className="navbar">
        <div className="navbar-heading">
          <h3>{tenant?.name || "TenantOS"} Workspace</h3>
          <small className="navbar-subtitle">
            Subdomain: {tenant?.slug ? `${tenant.slug}.localhost` : window.location.host}
          </small>
        </div>

        <div className="navbar-right">
          <div
            className="navbar-avatar"
            style={tenant?.primaryColor ? { background: tenant.primaryColor } : undefined}
          >
            {getInitials(user?.name)}
          </div>

          <div className="navbar-admin">
            <strong>{user?.name || "User"}</strong>
            <br />
            <small>{user?.role || "member"}</small>
          </div>

          <button className="navbar-logout" onClick={handleLogout}>
            Logout ↗
          </button>
        </div>
      </header>
    </>
  );
}

export default Navbar;
