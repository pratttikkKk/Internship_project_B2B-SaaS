import React, { useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api, errorText } from "../services/api";
import { buildTenantUrl } from "../services/tenantservice";

const BRANDING_FIELDS = ["primaryColor", "logo", "logoUrl", "welcomeMessage", "description"];

function Tenants() {
  const { hostInfo, tenant, token, hasPermission, refreshTenant, applyBranding } = useTenantAuth();
  const canManageBranding = hasPermission("branding.manage");

  const [userCount, setUserCount] = useState(null);
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [form, setForm] = useState({
    companyName: "",
    slug: "",
    adminName: "",
    adminEmail: "",
    password: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdWorkspace, setCreatedWorkspace] = useState(null);

  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");

  // White-label branding state (PATCH /api/tenant/branding)
  // Holds only the fields the user has edited; everything else shows what is stored.
  const [brandingDraft, setBrandingDraft] = useState({});
  const [brandingSaving, setBrandingSaving] = useState(false);
  const [brandingError, setBrandingError] = useState("");
  const [brandingSuccess, setBrandingSuccess] = useState("");

  const storedBranding = tenant?.branding || {};
  const brandingForm = Object.fromEntries(
    BRANDING_FIELDS.map((field) => [field, brandingDraft[field] ?? storedBranding[field] ?? ""])
  );
  // What PATCH /api/tenant/branding receives: edited fields whose value really differs. An
  // emptied field is sent as null, which removes it and brings back the default.
  const brandingChanges = Object.fromEntries(
    Object.keys(brandingDraft)
      .map((field) => [field, brandingDraft[field].trim()])
      .filter(([field, value]) => value !== (storedBranding[field] ?? ""))
      .map(([field, value]) => [field, value || null])
  );
  const hasBrandingChanges = Object.keys(brandingChanges).length > 0;

  function editBranding(field, value) {
    setBrandingDraft((prev) => ({ ...prev, [field]: value }));
    setBrandingSuccess("");
  }

  useEffect(() => {
    if (!hasPermission("users.read")) return;
    let active = true;
    api
      .listUsers(hostInfo, token, { limit: 1, skip: 0 })
      .then((res) => {
        if (active) setUserCount(res.meta?.total ?? (res.data?.length || 0));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hostInfo, token, hasPermission]);

  async function handleRefresh() {
    setRefreshError("");
    setRefreshing(true);
    try {
      await refreshTenant();
    } catch (err) {
      setRefreshError(errorText(err, "Could not refresh the workspace"));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSaveBranding(e) {
    e.preventDefault();
    setBrandingError("");
    setBrandingSuccess("");
    if (!hasBrandingChanges) return;
    setBrandingSaving(true);
    const submitted = brandingDraft;
    try {
      const res = await api.updateBranding(hostInfo, token, brandingChanges);
      applyBranding(res.data);
      // Keep anything typed while the request was running.
      setBrandingDraft((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([field, value]) => value !== submitted[field]))
      );
      setBrandingSuccess("Branding saved. The new look is applied to this workspace.");
    } catch (err) {
      setBrandingError(errorText(err, "Failed to update branding"));
    } finally {
      setBrandingSaving(false);
    }
  }

  async function handleProvisionTenant(e) {
    e.preventDefault();
    setError("");
    setCreatedWorkspace(null);
    setSubmitting(true);
    try {
      const res = await api.registerCompany({
        companyName: form.companyName.trim(),
        slug: form.slug.trim().toLowerCase(),
        adminName: form.adminName.trim(),
        adminEmail: form.adminEmail.trim(),
        password: form.password,
      });
      setCreatedWorkspace(res.data);
      setForm({ companyName: "", slug: "", adminName: "", adminEmail: "", password: "" });
      setShowRegisterForm(false);
    } catch (err) {
      setError(errorText(err, "Tenant provisioning failed"));
    } finally {
      setSubmitting(false);
    }
  }

  const maxUsers = tenant?.subscription?.maxUsers || "Unlimited";
  const capacityPct =
    userCount !== null && Number.isInteger(tenant?.subscription?.maxUsers)
      ? Math.min(100, Math.round((userCount / tenant.subscription.maxUsers) * 100))
      : null;

  return (
    <DashboardLayout>
      <div style={{ width: "100%", color: "#21194b" }}>
        {/* Page Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "15px",
            marginBottom: "25px",
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: "27px" }}>Tenant Workspace</h1>
            <p style={{ color: "#827b91", marginTop: "8px" }}>
              Active tenant resolved from Master DB (<code>GET /api/tenant</code>).
            </p>
          </div>

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              style={{
                background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                color: "var(--tenant-primary)",
                border: "none",
                padding: "12px 18px",
                borderRadius: "10px",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              {refreshing ? "Refreshing..." : "↻ Refresh"}
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setShowRegisterForm(!showRegisterForm);
              }}
              style={{
                background: "var(--tenant-primary)",
                color: "white",
                border: "none",
                padding: "12px 20px",
                borderRadius: "10px",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              + Provision New Tenant
            </button>
          </div>
        </div>

        {refreshError && (
          <div
            role="alert"
            style={{
              background: "#fef2f2",
              border: "1px solid #fca5a5",
              color: "#991b1b",
              padding: "10px 14px",
              borderRadius: "8px",
              marginBottom: "22px",
              fontSize: "13px",
            }}
          >
            {refreshError}
          </div>
        )}

        {createdWorkspace && (
          <div
            role="status"
            style={{
              background: "#ecfdf5",
              border: "1px solid #6ee7b7",
              color: "#065f46",
              padding: "14px 18px",
              borderRadius: "12px",
              marginBottom: "22px",
              fontSize: "14px",
            }}
          >
            Created isolated workspace <strong>{createdWorkspace.tenant.name}</strong> (
            <code>{createdWorkspace.tenant.slug}</code>).{" "}
            <a
              href={buildTenantUrl(createdWorkspace.tenant.slug)}
              style={{ fontWeight: "bold", color: "#065f46" }}
            >
              Open {createdWorkspace.tenant.slug}.localhost →
            </a>
          </div>
        )}

        {showRegisterForm && (
          <div
            style={{
              background: "white",
              padding: "25px",
              borderRadius: "16px",
              border: "1px solid #eeeaf8",
              marginBottom: "25px",
              boxShadow: "0 5px 18px rgba(40,20,90,0.05)",
            }}
          >
            <h3 style={{ marginTop: 0 }}>Provision New Tenant Database</h3>
            <p style={{ color: "#827b91", fontSize: "13px", marginBottom: "16px" }}>
              Calls <code>POST /api/companies/register</code> to register a new subdomain in Master
              DB and initialize its dedicated database.
            </p>

            {error && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fca5a5",
                  color: "#991b1b",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  marginBottom: "16px",
                  fontSize: "13px",
                }}
              >
                {error}
              </div>
            )}

            <form onSubmit={handleProvisionTenant}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                  gap: "14px",
                }}
              >
                <input
                  required
                  placeholder="Company Name"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />
                <input
                  required
                  placeholder="Subdomain Slug (e.g. nova-corp)"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />
                <input
                  required
                  placeholder="Owner Full Name"
                  value={form.adminName}
                  onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />
                <input
                  required
                  type="email"
                  placeholder="Owner Email"
                  value={form.adminEmail}
                  onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />
                <input
                  required
                  type="password"
                  placeholder="Password (12+ chars, strong)"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />
              </div>

              <div style={{ display: "flex", gap: "12px", marginTop: "18px" }}>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    background: "var(--tenant-primary)",
                    color: "white",
                    border: "none",
                    padding: "11px 20px",
                    borderRadius: "8px",
                    cursor: "pointer",
                  }}
                >
                  {submitting ? "Provisioning..." : "Create Tenant"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRegisterForm(false)}
                  style={{
                    background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                    color: "var(--tenant-primary)",
                    border: "none",
                    padding: "11px 20px",
                    borderRadius: "8px",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Current Tenant Overview Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "18px",
            marginBottom: "25px",
          }}
        >
          {[
            ["Workspace Name", tenant?.name || "—", `Slug: ${tenant?.slug}`, "🏢"],
            ["Status", tenant?.status || "—", "Master DB state", "✓"],
            [
              "Subscription Plan",
              tenant?.subscription?.plan || "Not specified",
              `Max Users: ${maxUsers}`,
              "💳",
            ],
            [
              "Registered Users",
              userCount !== null ? userCount : "—",
              capacityPct !== null ? `${capacityPct}% of limit` : "Tenant-isolated DB",
              "👥",
            ],
          ].map((item, idx) => (
            <div
              key={idx}
              style={{
                background: "white",
                padding: "21px",
                borderRadius: "16px",
                border: "1px solid #eeeaf8",
                boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#827b91", fontSize: "14px" }}>{item[0]}</span>
                <span
                  style={{
                    background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                    padding: "9px",
                    borderRadius: "10px",
                  }}
                >
                  {item[3]}
                </span>
              </div>
              <h2 style={{ margin: "14px 0 5px", fontSize: "22px", textTransform: "capitalize" }}>
                {item[1]}
              </h2>
              <span style={{ color: "#9992a8", fontSize: "12px" }}>{item[2]}</span>
            </div>
          ))}
        </div>

        {/* White-Label Dynamic Branding Configuration (Week 2) */}
        <div
          style={{
            background: "white",
            borderRadius: "16px",
            padding: "24px",
            border: "1px solid #eeeaf8",
            boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
            marginBottom: "25px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
            <div>
              <h3 style={{ margin: 0 }}>White-Label Branding &amp; Dynamic Theme</h3>
              <p style={{ color: "#827b91", fontSize: "13px", marginTop: "6px" }}>
                {canManageBranding
                  ? <>Persists to Master DB via <code>PATCH /api/tenant/branding</code> and updates CSS variables (<code>--tenant-primary</code>, <code>--tenant-logo</code>) globally.</>
                  : "View current tenant branding settings (only workspace owners with branding.manage can edit)."}
              </p>
            </div>
            <span
              style={{
                background: "color-mix(in srgb, var(--tenant-primary) 14%, white)",
                color: "var(--tenant-primary)",
                padding: "7px 12px",
                borderRadius: "999px",
                fontSize: "12px",
                fontWeight: "bold",
              }}
            >
              --tenant-primary: {tenant?.primaryColor}
            </span>
          </div>

          {brandingError && (
            <div
              role="alert"
              style={{
                background: "#fef2f2",
                border: "1px solid #fca5a5",
                color: "#991b1b",
                padding: "10px 14px",
                borderRadius: "8px",
                marginBottom: "16px",
                fontSize: "13px",
              }}
            >
              {brandingError}
            </div>
          )}

          {brandingSuccess && (
            <div
              role="status"
              style={{
                background: "#ecfdf5",
                border: "1px solid #6ee7b7",
                color: "#065f46",
                padding: "10px 14px",
                borderRadius: "8px",
                marginBottom: "16px",
                fontSize: "13px",
              }}
            >
              {brandingSuccess}
            </div>
          )}

          <form onSubmit={handleSaveBranding}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "16px",
              }}
            >
              <label style={{ fontSize: "13px", fontWeight: "bold", color: "#51476b" }}>
                Primary Brand Color
                <div style={{ display: "flex", gap: "8px", marginTop: "8px", alignItems: "center" }}>
                  <input
                    type="color"
                    disabled={!canManageBranding}
                    value={/^#[0-9a-f]{6}$/i.test(brandingForm.primaryColor) ? brandingForm.primaryColor : tenant?.primaryColor}
                    onChange={(e) => editBranding("primaryColor", e.target.value)}
                    style={{ width: "44px", height: "40px", border: "1px solid #e4dcf8", borderRadius: "8px", cursor: canManageBranding ? "pointer" : "default" }}
                  />
                  <input
                    type="text"
                    disabled={!canManageBranding}
                    value={brandingForm.primaryColor}
                    onChange={(e) => editBranding("primaryColor", e.target.value)}
                    placeholder={tenant?.primaryColor}
                    style={{ flex: 1, padding: "10px 12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                  />
                </div>
              </label>

              <label style={{ fontSize: "13px", fontWeight: "bold", color: "#51476b" }}>
                Logo Text (max 40 chars)
                <input
                  type="text"
                  disabled={!canManageBranding}
                  maxLength={40}
                  value={brandingForm.logo}
                  onChange={(e) => editBranding("logo", e.target.value)}
                  placeholder={tenant?.name}
                  style={{ width: "100%", marginTop: "8px", padding: "10px 12px", border: "1px solid #e4dcf8", borderRadius: "8px", boxSizing: "border-box" }}
                />
              </label>

              <label style={{ fontSize: "13px", fontWeight: "bold", color: "#51476b" }}>
                Logo Image URL (https:// or /logos/...)
                <input
                  type="text"
                  disabled={!canManageBranding}
                  value={brandingForm.logoUrl}
                  onChange={(e) => editBranding("logoUrl", e.target.value)}
                  placeholder="/logos/acme.svg"
                  style={{ width: "100%", marginTop: "8px", padding: "10px 12px", border: "1px solid #e4dcf8", borderRadius: "8px", boxSizing: "border-box" }}
                />
              </label>

              <label style={{ fontSize: "13px", fontWeight: "bold", color: "#51476b" }}>
                Login Welcome Message
                <input
                  type="text"
                  disabled={!canManageBranding}
                  maxLength={120}
                  value={brandingForm.welcomeMessage}
                  onChange={(e) => editBranding("welcomeMessage", e.target.value)}
                  placeholder={`Welcome to ${tenant?.name}`}
                  style={{ width: "100%", marginTop: "8px", padding: "10px 12px", border: "1px solid #e4dcf8", borderRadius: "8px", boxSizing: "border-box" }}
                />
              </label>

              <label style={{ fontSize: "13px", fontWeight: "bold", color: "#51476b", gridColumn: "1 / -1" }}>
                Workspace Tagline / Description
                <input
                  type="text"
                  disabled={!canManageBranding}
                  maxLength={200}
                  value={brandingForm.description}
                  onChange={(e) => editBranding("description", e.target.value)}
                  placeholder="Sign in to access your workspace"
                  style={{ width: "100%", marginTop: "8px", padding: "10px 12px", border: "1px solid #e4dcf8", borderRadius: "8px", boxSizing: "border-box" }}
                />
              </label>
            </div>

            {canManageBranding && (
              <div style={{ display: "flex", gap: "12px", marginTop: "18px", flexWrap: "wrap" }}>
                <button
                  type="submit"
                  disabled={brandingSaving || !hasBrandingChanges}
                  style={{
                    background: "var(--tenant-primary)",
                    color: "white",
                    border: "none",
                    padding: "11px 20px",
                    borderRadius: "8px",
                    fontWeight: "bold",
                    cursor: brandingSaving || !hasBrandingChanges ? "not-allowed" : "pointer",
                    opacity: brandingSaving || !hasBrandingChanges ? 0.55 : 1,
                  }}
                >
                  {brandingSaving ? "Saving Branding..." : "Save Branding"}
                </button>
                <button
                  type="button"
                  onClick={() => editBranding("logoUrl", "")}
                  style={{
                    background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                    color: "var(--tenant-primary)",
                    border: "none",
                    padding: "11px 16px",
                    borderRadius: "8px",
                    fontWeight: "bold",
                    cursor: "pointer",
                  }}
                >
                  Use Text Logo Only
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Detailed Master Record */}
        <div
          style={{
            background: "white",
            borderRadius: "16px",
            padding: "24px",
            border: "1px solid #eeeaf8",
            boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
          }}
        >
          <h3 style={{ marginTop: 0 }}>Master Registry Metadata</h3>
          {[
            ["Tenant ID", tenant?.id],
            ["Company Name", tenant?.name],
            ["Subdomain Slug", tenant?.slug],
            ["Resolution Source", `${hostInfo.host} (${hostInfo.source})`],
            ["Primary Brand Color", tenant?.primaryColor],
            ["Logo Asset", tenant?.logoUrl || `${tenant?.logo} (text)`],
            ["Industry", tenant?.companyDetails?.industry || "Not specified"],
            ["Support Email", tenant?.companyDetails?.email || "Not specified"],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: "12px",
                padding: "14px 0",
                borderBottom: "1px solid #f0edf5",
              }}
            >
              <span style={{ color: "#827b91", fontSize: "14px" }}>{label}</span>
              <strong style={{ fontSize: "14px" }}>{value}</strong>
            </div>
          ))}
        </div>
      </div>
    </DashboardLayout>
  );
}

export default Tenants;
