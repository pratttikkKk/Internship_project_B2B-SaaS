import React from "react";
import { NavLink } from "react-router-dom";
import { useTenantAuth } from "../context/TenantAuthContext";
import { SHOW_SAMPLE_PAGES } from "../config/upcoming";

function Sidebar() {
  const { tenant, hasPermission } = useTenantAuth();

  const menuItems = [
    { name: "Dashboard", path: "/dashboard", icon: "▦", show: true },
    { name: "Workspace", path: "/tenants", icon: "▣", show: true },
    { name: "Users", path: "/users", icon: "♙", show: hasPermission("users.read") },
    { name: "Roles & RBAC", path: "/roles", icon: "🛡", show: hasPermission("roles.read") },
    { name: "Projects", path: "/projects", icon: "▤", show: SHOW_SAMPLE_PAGES },
    { name: "Analytics", path: "/analytics", icon: "▥", show: SHOW_SAMPLE_PAGES },
    { name: "Settings", path: "/settings", icon: "⚙", show: true },
  ].filter((item) => item.show);

  return (
    <aside className="tenant-sidebar">
      <style>{`
        .tenant-sidebar {
          width: 250px;
          height: 100vh;
          min-height: 100vh;
          background: linear-gradient(180deg,
          color-mix(in srgb, var(--tenant-primary) 75%, #171235),
          color-mix(in srgb, var(--tenant-primary) 45%, #171235)
          );
          color: white;
          padding: 25px 18px;
          box-sizing: border-box;
          flex-shrink: 0;
          font-family: Arial, sans-serif;
          position: sticky;
          top: 0;
          overflow-y: auto;
        }
        .sidebar-brand {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 42px;
          padding-left: 8px;
        }

        .sidebar-brand-icon {
          width: 42px;
          height: 42px;
          border-radius: 12px;
          background: linear-gradient(135deg, #9b7aff, #6638df);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 25px;
          font-weight: bold;
          flex-shrink: 0;
        }

        .sidebar-brand h2 {
          margin: 0;
          font-size: 20px;
          letter-spacing: 0.3px;
          color: white;
          overflow-wrap: anywhere;
        }

        .sidebar-label {
          color: #a9a1ca;
          font-size: 11px;
          font-weight: bold;
          letter-spacing: 1.5px;
          margin: 0 0 15px 10px;
        }

        .sidebar-link {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 13px 15px;
          margin-bottom: 8px;
          border-radius: 10px;
          color: #d2cde5;
          text-decoration: none;
          font-size: 14px;
          font-weight: 500;
          transition: 0.2s ease;
        }

        .sidebar-link:hover {
          background: #ffffff15;
          color: white;
          transform: translateX(3px);
        }

        .sidebar-link.active {
  background: var(--tenant-primary);
  color: white;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--tenant-primary) 40%, transparent);
}
        .sidebar-icon {
          width: 22px;
          font-size: 19px;
          text-align: center;
        }

        .sidebar-footer {
          margin-top: 40px;
          padding: 15px;
          border: 1px solid #ffffff20;
          border-radius: 12px;
          color: #c5bedf;
          font-size: 12px;
          line-height: 1.7;
          background: #ffffff08;
        }

        .sidebar-footer strong {
          color: white;
          font-size: 13px;
        }
      `}</style>

      <div className="sidebar-brand">
       {tenant?.logoUrl ? (
  <img
    src={tenant.logoUrl}
    alt={`${tenant?.name || "TenantOS"} logo`}
    style={{
      width: "150px",
      height: "50px",
      objectFit: "contain",
      margin: "10px auto",
      display: "block",
    }}
  />
) : (
  <>
    <div
      className="sidebar-brand-icon"
      style={tenant?.primaryColor ? { background: tenant.primaryColor } : undefined}
    >
      ◈
    </div>
    <h2>{tenant?.logo || "TenantOS"}</h2>
  </>
)}
      </div>

      <p className="sidebar-label">MAIN MENU</p>

      <nav>
        {menuItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              isActive ? "sidebar-link active" : "sidebar-link"
            }
          >
            <span className="sidebar-icon">{item.icon}</span>
            <span>{item.name}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <strong>{tenant?.name || "TenantOS Platform"}</strong>
        <br />
        Slug: <code>{tenant?.slug || "root"}</code>
        <br />
        <span>Isolated DB Active</span>
      </div>
    </aside>
  );
}

export default Sidebar;
