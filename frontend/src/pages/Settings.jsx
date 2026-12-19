import React, { useState, useEffect } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api } from "../services/api";

function Settings() {
  const { tenant, user } = useTenantAuth();
  const [activeTab, setActiveTab] = useState("Profile");
  const [health, setHealth] = useState(null);

  const [profile, setProfile] = useState({
    name: user?.name || "Workspace User",
    email: user?.email || "",
    role: user?.role || "member",
    phone: "",
  });

  const [workspace, setWorkspace] = useState({
    name: tenant?.name || "TenantOS Workspace",
    email: tenant?.companyDetails?.email || `support@${tenant?.slug || "tenantos"}.com`,
    timezone: "Asia/Kolkata",
    language: "English",
  });

  useEffect(() => {
    api
      .getHealth()
      .then((res) => setHealth(res.data))
      .catch(() => setHealth({ status: "degraded", database: "disconnected" }));
  }, []);

  const [notifications, setNotifications] = useState({
    email: true,
    newUsers: true,
    newTenants: true,
    projectUpdates: false,
    securityAlerts: true,
    weeklyReports: false,
  });

  const [appearance, setAppearance] = useState(
  localStorage.getItem("tenantos-theme") || "Light"
);

useEffect(() => {
  localStorage.setItem("tenantos-theme", appearance);

  const applyTheme = (theme) => {
    const selectedTheme =
      theme === "System"
        ? (window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light")
        : theme.toLowerCase();

    document.documentElement.setAttribute("data-theme", selectedTheme);
  };

  applyTheme(appearance);

  if (appearance === "System") {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyTheme("System");

    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }
}, [appearance]);
  const [twoFactor, setTwoFactor] = useState(false);

  const tabs = [
    { name: "Profile", icon: "👤" },
    { name: "Workspace", icon: "🏢" },
    { name: "Notifications", icon: "🔔" },
    { name: "Appearance", icon: "🎨" },
    { name: "Security", icon: "🔒" },
  ];

  const inputStyle = {
    width: "100%",
    padding: "12px 13px",
    border: "1px solid #e5e0ef",
    borderRadius: "9px",
    fontSize: "13px",
    outline: "none",
    boxSizing: "border-box",
    marginTop: "8px",
    background: "white",
    color: "#21194b",
  };

  const labelStyle = {
    fontSize: "13px",
    fontWeight: "bold",
    color: "#51476b",
  };

  const cardStyle = {
    background: "white",
    padding: "24px",
    borderRadius: "16px",
    border: "1px solid #eeeaf8",
    boxShadow: "0 4px 16px rgba(40,20,90,0.04)",
  };

  const handleSave = () => {
    alert("Settings saved successfully!");
  };

  const renderField = (label, value, onChange, type = "text") => (
    <label style={labelStyle}>
      {label}
      <input
        type={type}
        value={value}
        onChange={onChange}
        style={inputStyle}
      />
    </label>
  );

  const renderContent = () => {
    switch (activeTab) {
      case "Profile":
        return (
          <div>
            <h3 style={{ marginTop: 0 }}>Profile Information</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Manage your personal account information.
            </p>

            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
              margin: "25px 0",
            }}>
              <div style={{
                width: "68px",
                height: "68px",
                borderRadius: "50%",
                background: "linear-gradient(135deg,#7547e8,#5630c5)",
                display: "grid",
                placeItems: "center",
                color: "white",
                fontSize: "23px",
                fontWeight: "bold",
              }}>
                AU
              </div>
              <div>
                <strong style={{ color: "#21194b" }}>{profile.name}</strong>
                <p style={{ color: "#898397", fontSize: "12px", margin: "5px 0" }}>
                  Administrator Account
                </p>
              </div>
            </div>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
              gap: "20px",
            }}>
              {renderField("Full Name", profile.name, e =>
                setProfile({ ...profile, name: e.target.value })
              )}
              {renderField("Email Address", profile.email, e =>
                setProfile({ ...profile, email: e.target.value })
              , "email")}
              {renderField("Phone Number", profile.phone, e =>
                setProfile({ ...profile, phone: e.target.value })
              )}
              {renderField("Role", profile.role, e =>
                setProfile({ ...profile, role: e.target.value })
              )}
            </div>
          </div>
        );

      case "Workspace":
        return (
          <div>
            <h3 style={{ marginTop: 0 }}>Workspace Settings</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Configure your TenantOS workspace information.
            </p>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
              gap: "20px",
              marginTop: "25px",
            }}>
              {renderField("Workspace Name", workspace.name, e =>
                setWorkspace({ ...workspace, name: e.target.value })
              )}
              {renderField("Support Email", workspace.email, e =>
                setWorkspace({ ...workspace, email: e.target.value })
              , "email")}

              <label style={labelStyle}>
                Time Zone
                <select
                  value={workspace.timezone}
                  onChange={e => setWorkspace({
                    ...workspace,
                    timezone: e.target.value,
                  })}
                  style={inputStyle}
                >
                  <option value="Asia/Kolkata">India Standard Time</option>
                  <option value="Asia/Dubai">Dubai</option>
                  <option value="Europe/London">London</option>
                  <option value="America/New_York">New York</option>
                </select>
              </label>

              <label style={labelStyle}>
                Language
                <select
                  value={workspace.language}
                  onChange={e => setWorkspace({
                    ...workspace,
                    language: e.target.value,
                  })}
                  style={inputStyle}
                >
                  <option>English</option>
                  <option>Hindi</option>
                  <option>Telugu</option>
                </select>
              </label>
            </div>

            <div style={{
              marginTop: "25px",
              padding: "17px",
              background: "#f8f6fc",
              borderRadius: "11px",
            }}>
              <strong>Workspace ID &amp; Slug</strong>
              <p style={{ color: "#817b91", marginBottom: 0, fontSize: "13px" }}>
                {tenant?.id} · <code>{tenant?.slug}</code> · API:{" "}
                {health ? `${health.status} (${health.database})` : "checking..."}
              </p>
            </div>
          </div>
        );

      case "Notifications":
        return (
          <div>
            <h3 style={{ marginTop: 0 }}>Notification Preferences</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Choose which notifications you want to receive.
            </p>

            {[
              { key: "email", title: "Email Notifications", desc: "Receive important updates through email." },
              { key: "newUsers", title: "New User Registration", desc: "Get notified when a new user joins." },
              { key: "newTenants", title: "New Tenant Registration", desc: "Get notified when a tenant is added." },
              { key: "projectUpdates", title: "Project Updates", desc: "Receive project progress notifications." },
              { key: "securityAlerts", title: "Security Alerts", desc: "Receive important account security alerts." },
              { key: "weeklyReports", title: "Weekly Reports", desc: "Receive a weekly platform summary." },
            ].map(item => (
              <div key={item.key} style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "15px",
                padding: "17px 0",
                borderBottom: "1px solid #f0edf5",
              }}>
                <div>
                  <strong style={{ fontSize: "14px" }}>{item.title}</strong>
                  <p style={{
                    color: "#898397",
                    fontSize: "12px",
                    margin: "5px 0 0",
                  }}>
                    {item.desc}
                  </p>
                </div>

                <input
                  type="checkbox"
                  checked={notifications[item.key]}
                  onChange={e => setNotifications({
                    ...notifications,
                    [item.key]: e.target.checked,
                  })}
                  style={{
                    width: "19px",
                    height: "19px",
                    accentColor: "var(--tenant-primary)",
                    cursor: "pointer",
                  }}
                />
              </div>
            ))}
          </div>
        );

      case "Appearance":
        return (
          <div>
            <h3 style={{ marginTop: 0 }}>Appearance Settings</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Customize the visual preferences of your workspace.
            </p>

            <strong style={{ fontSize: "14px" }}>Theme Preference</strong>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
              gap: "15px",
              marginTop: "17px",
            }}>
              {["Light", "Dark", "System"].map(theme => (
                <button
                  key={theme}
                  onClick={() => setAppearance(theme)}
                  style={{
                    padding: "22px 12px",
                    borderRadius: "12px",
                    border: appearance === theme
                    ? "2px solid var(--tenant-primary)"
                    : "1px solid #e5e0ef",
                  background: appearance === theme
                  ? "color-mix(in srgb, var(--tenant-primary) 10%, white)"
                   : "white",
                    color: "#51476b",
                    cursor: "pointer",
                    fontWeight: "bold",
                  }}
                >
                  <div style={{ fontSize: "26px", marginBottom: "10px" }}>
                    {theme === "Light" ? "☀️" : theme === "Dark" ? "🌙" : "💻"}
                  </div>
                  {theme}
                  {appearance === theme && (
                    <div style={{
                      color: "var(--tenant-primary)",
                      fontSize: "11px",
                      marginTop: "7px",
                    }}>
                      ✓ Selected
                    </div>
                  )}
                </button>
              ))}
            </div>

            <p style={{
              color: "#898397",
              fontSize: "12px",
              marginTop: "20px",
            }}>
              Theme selection is currently a saved preference in this demo.
              It does not change the entire application theme yet.
            </p>
          </div>
        );

      case "Security":
        return (
          <div>
            <h3 style={{ marginTop: 0 }}>Security Settings</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Manage your account security preferences.
            </p>

            <div style={{
              padding: "18px",
              border: "1px solid #eeeaf8",
              borderRadius: "12px",
              marginTop: "22px",
            }}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "15px",
              }}>
                <div>
                  <strong>Two-Factor Authentication</strong>
                  <p style={{ color: "#898397", fontSize: "12px", margin: "6px 0 0" }}>
                    Add an extra layer of security to your account.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={twoFactor}
                  onChange={e => setTwoFactor(e.target.checked)}
                  style={{
                    width: "19px",
                    height: "19px",
                    accentColor: "var(--tenant-primary)",
                  }}
                />
              </div>
              <span style={{
                display: "inline-block",
                marginTop: "14px",
                padding: "6px 10px",
                borderRadius: "20px",
                background: twoFactor ? "#dcfce7" : "#fef3c7",
                color: twoFactor ? "#15803d" : "#b45309",
                fontSize: "11px",
                fontWeight: "bold",
              }}>
                {twoFactor ? "Enabled (Demo)" : "Not Enabled"}
              </span>
            </div>

            <div style={{
              padding: "18px",
              border: "1px solid #eeeaf8",
              borderRadius: "12px",
              marginTop: "15px",
            }}>
              <strong>Password & Account</strong>
              <p style={{ color: "#898397", fontSize: "12px" }}>
                Password management requires backend authentication.
              </p>
              <button
                onClick={() => alert("Password management will be available after backend integration.")}
                style={{
                  background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                  color: "var(--tenant-primary)",
                  border: "none",
                  borderRadius: "8px",
                  padding: "10px 14px",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                Manage Password
              </button>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <DashboardLayout>
      <div style={{ width: "100%", color: "#21194b" }}>

        {/* Header */}
        <div style={{ marginBottom: "25px" }}>
          <h1 style={{ margin: 0, fontSize: "27px" }}>
            Settings
          </h1>
          <p style={{ color: "#817b91", marginTop: "7px" }}>
            Manage your account, workspace and platform preferences.
          </p>
        </div>

        {/* Settings Layout */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "minmax(180px,230px) minmax(0,1fr)",
          gap: "20px",
          alignItems: "start",
        }}>

          {/* Settings Navigation */}
          <div style={{
            ...cardStyle,
            padding: "12px",
          }}>
            {tabs.map(tab => (
              <button
                key={tab.name}
                onClick={() => setActiveTab(tab.name)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: "11px",
                  padding: "13px 12px",
                  marginBottom: "5px",
                  border: "none",
                  borderRadius: "9px",
                 background: activeTab === tab.name
                 ? "color-mix(in srgb, var(--tenant-primary) 12%, white)"
                 : "white",
                 color: activeTab === tab.name
                ? "var(--tenant-primary)"
                 : "#625b72",
                  fontWeight: activeTab === tab.name ? "bold" : "normal",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <span>{tab.icon}</span>
                {tab.name}
              </button>
            ))}
          </div>

          {/* Settings Content */}
          <div style={cardStyle}>
            {renderContent()}

            <div style={{
              display: "flex",
              justifyContent: "flex-end",
              marginTop: "28px",
              paddingTop: "20px",
              borderTop: "1px solid #f0edf5",
            }}>
              <button
                onClick={handleSave}
                style={{
                  background: "linear-gradient(135deg,#7547e8,#5630c5)",
                  color: "white",
                  border: "none",
                  borderRadius: "9px",
                  padding: "12px 22px",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>

        <p style={{
          color: "#9992a6",
          fontSize: "12px",
          marginTop: "18px",
        }}>
          Profile, workspace ID, and API health reflect your live authenticated session ({user?.email} · {tenant?.slug}).
        </p>
      </div>

      <style>{`
        @media (max-width: 650px) {
          .settings-layout {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </DashboardLayout>
  );
}

export default Settings;