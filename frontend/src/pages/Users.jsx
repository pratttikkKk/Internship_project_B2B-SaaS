import React, { useCallback, useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api } from "../services/api";

const EMPTY_NEW_USER = { name: "", email: "", password: "", status: "active" };

// Mirrors the backend rule (backend/src/utils/validators.js passwordProblem) so the
// user sees the problem before submitting. The backend still validates every request.
function initialPasswordProblem(pw) {
  if (!pw) return "Initial password is required.";
  if (pw.length < 12) return "Initial password must be at least 12 characters.";
  if (pw.length > 128) return "Initial password must be at most 128 characters.";
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  if (classes < 3) {
    return "Initial password must contain at least 3 of: lowercase, uppercase, digit, symbol.";
  }
  return "";
}

function Users() {
  const { hostInfo, tenant, token, user: currentUser, hasPermission } = useTenantAuth();
  const canCreate = hasPermission("users.create");
  const canUpdate = hasPermission("users.update");
  const canDelete = hasPermission("users.delete");

  const [users, setUsers] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSubmitting, setCreateSubmitting] = useState(false);

  const [newUser, setNewUser] = useState(EMPTY_NEW_USER);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listUsers(hostInfo, token, { limit: 100, skip: 0 });
      setUsers(res.data || []);
      setTotalUsers(res.meta?.total ?? (res.data?.length || 0));
    } catch (err) {
      setError(err.message || "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [hostInfo, token]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadUsers();
    });
    return () => {
      cancelled = true;
    };
  }, [loadUsers]);

  const filteredUsers = users.filter((user) => {
    const search = searchTerm.toLowerCase();
    return (
      (user.name.toLowerCase().includes(search) ||
        user.email.toLowerCase().includes(search) ||
        user.id.toLowerCase().includes(search)) &&
      (roleFilter === "All" || user.role === roleFilter) &&
      (statusFilter === "All" || user.status === statusFilter)
    );
  });

  const activeUsers = users.filter((u) => u.status === "active").length;
  const inactiveUsers = users.length - activeUsers;
  const adminUsers = users.filter((u) => u.role === "owner" || u.role === "admin").length;

  async function handleAddUser(e) {
    e.preventDefault();
    setCreateError("");
    const pwProblem = initialPasswordProblem(newUser.password);
    if (pwProblem) {
      setCreateError(pwProblem);
      return;
    }
    setCreateSubmitting(true);
    try {
      await api.createUser(hostInfo, token, {
        name: newUser.name.trim(),
        email: newUser.email.trim(),
        password: newUser.password,
        status: newUser.status,
      });
      setNewUser(EMPTY_NEW_USER);
      setShowAddForm(false);
      await loadUsers();
    } catch (err) {
      const detail = Array.isArray(err.details) && err.details.length
        ? err.details.map((d) => `${d.field}: ${d.message}`).join(" | ")
        : "";
      // The only unique field on a tenant user is email (backend returns 409 DUPLICATE).
      const message = err.code === "DUPLICATE"
        ? "A user with this email already exists in this workspace."
        : err.message;
      setCreateError(detail || message || "Could not create user");
    } finally {
      setCreateSubmitting(false);
    }
  }

  async function handleViewUser(userId) {
    setDetailLoading(true);
    try {
      const res = await api.getUser(hostInfo, token, userId);
      setSelectedUser(res.data);
    } catch (err) {
      setError(err.message || "Failed to fetch user details");
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleToggleStatus(targetUser) {
    setError("");
    const nextStatus = targetUser.status === "active" ? "inactive" : "active";
    try {
      const res = await api.updateUser(hostInfo, token, targetUser.id, { status: nextStatus });
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.data : u)));
      if (selectedUser?.id === targetUser.id) setSelectedUser(res.data);
    } catch (err) {
      setError(err.message || "Failed to update user status");
    }
  }

  async function handleDeleteUser(targetUser) {
    setError("");
    try {
      await api.deleteUser(hostInfo, token, targetUser.id);
      setUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
      setTotalUsers((c) => Math.max(0, c - 1));
      if (selectedUser?.id === targetUser.id) setSelectedUser(null);
    } catch (err) {
      setError(err.message || "Failed to delete user");
    }
  }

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
            <h1 style={{ margin: 0, fontSize: "27px" }}>User Management</h1>
            <p style={{ color: "#827b91", marginTop: "8px" }}>
              Isolated users for <strong>{tenant?.name}</strong> (<code>tenant_{tenant?.slug}</code>).
            </p>
          </div>

          {canCreate && (
            <button
              onClick={() => {
                setCreateError("");
                setShowAddForm(true);
              }}
              style={{
                background: tenant?.primaryColor || "linear-gradient(135deg, #7546e8, #5125bd)",
                color: "white",
                border: "none",
                padding: "12px 20px",
                borderRadius: "10px",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              + Add New User
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: "#fef2f2",
              border: "1px solid #fca5a5",
              color: "#991b1b",
              padding: "12px 16px",
              borderRadius: "12px",
              marginBottom: "20px",
              fontSize: "13px",
            }}
          >
            {error}
          </div>
        )}

        {/* Statistics */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: "18px",
            marginBottom: "25px",
          }}
        >
          {[
            ["Total Users", totalUsers, "Stored in tenant DB", "👥"],
            ["Active Users", activeUsers, "Currently active", "✓"],
            ["Inactive Users", inactiveUsers, "Disabled accounts", "⊘"],
            ["Owners & Admins", adminUsers, "Elevated roles", "🛡️"],
          ].map((item, index) => (
            <div
              key={index}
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
                <span style={{ background: "#f1ebff", padding: "9px", borderRadius: "10px" }}>{item[3]}</span>
              </div>
              <h2 style={{ margin: "14px 0 5px", fontSize: "28px" }}>{item[1]}</h2>
              <span style={{ color: "#9992a8", fontSize: "12px" }}>{item[2]}</span>
            </div>
          ))}
        </div>

        {/* Add User Form */}
        {showAddForm && canCreate && (
          <div
            style={{
              background: "white",
              padding: "25px",
              borderRadius: "16px",
              border: "1px solid #eeeaf8",
              marginBottom: "25px",
            }}
          >
            <h3 style={{ marginTop: 0 }}>Add New User to {tenant?.name}</h3>
            <p style={{ color: "#827b91", fontSize: "12px", marginBottom: "16px" }}>
              Creates a user record inside this tenant's isolated MongoDB database via{" "}
              <code>POST /api/users</code>.
            </p>

            {createError && (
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
                {createError}
              </div>
            )}

            <form onSubmit={handleAddUser}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: "15px",
                }}
              >
                <input
                  placeholder="Full Name"
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  required
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <input
                  type="email"
                  placeholder="Email Address"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  required
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <input
                  type="password"
                  placeholder="Initial Password"
                  aria-label="Initial Password"
                  autoComplete="new-password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  required
                  maxLength={128}
                  aria-describedby="new-user-password-hint"
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <select
                  value={newUser.status}
                  onChange={(e) => setNewUser({ ...newUser, status: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                >
                  <option value="active">active</option>
                  <option value="inactive">inactive</option>
                </select>
              </div>

              <p id="new-user-password-hint" style={{ color: "#827b91", fontSize: "12px", margin: "10px 0 0" }}>
                Initial password: 12–128 characters with at least 3 of lowercase, uppercase, digit and
                symbol. Share it with the user securely; it is stored only as a hash.
              </p>

              <div style={{ display: "flex", gap: "12px", marginTop: "20px" }}>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  style={{
                    background: "var(--tenant-primary)",
                    color: "white",
                    border: "none",
                    padding: "11px 20px",
                    borderRadius: "8px",
                    cursor: "pointer",
                  }}
                >
                  {createSubmitting ? "Saving..." : "Save User"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setNewUser(EMPTY_NEW_USER);
                    setCreateError("");
                  }}
                  style={{
                    background: "#f1ebff",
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

        {/* User Table */}
        <div
          style={{
            background: "white",
            borderRadius: "16px",
            padding: "22px",
            border: "1px solid #eeeaf8",
            boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
            overflowX: "auto",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "20px",
            }}
          >
            <div>
              <h3 style={{ margin: 0 }}>Tenant Users</h3>
              <p style={{ color: "#9992a8", fontSize: "13px" }}>
                Live records from <code>GET /api/users</code>
              </p>
            </div>
            <span
              style={{
                background: "#f1ebff",
                color: "var(--tenant-primary)",
                padding: "8px 13px",
                borderRadius: "8px",
                fontSize: "13px",
              }}
            >
              {loading ? "Loading..." : `${filteredUsers.length} users`}
            </span>
          </div>

          <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "22px" }}>
            <input
              placeholder="🔍 Search name, email or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                flex: "1",
                minWidth: "200px",
                padding: "12px",
                border: "1px solid #e4dcf8",
                borderRadius: "9px",
              }}
            />

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "9px" }}
            >
              <option value="All">All Roles</option>
              <option value="owner">owner</option>
              <option value="admin">admin</option>
              <option value="member">member</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "9px" }}
            >
              <option value="All">All Status</option>
              <option value="active">active</option>
              <option value="inactive">inactive</option>
            </select>
          </div>

          <table style={{ width: "100%", minWidth: "750px", borderCollapse: "collapse", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "#f8f6fd", color: "#827b91", fontSize: "12px" }}>
                {["USER", "USER ID", "ROLE", "WORKSPACE", "STATUS", "ACTION"].map((heading) => (
                  <th key={heading} style={{ padding: "15px 12px" }}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.id} style={{ borderBottom: "1px solid #f0edf5" }}>
                  <td style={{ padding: "16px 12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div
                        style={{
                          width: "37px",
                          height: "37px",
                          borderRadius: "50%",
                          background: tenant?.primaryColor || "#6338d6",
                          color: "white",
                          display: "grid",
                          placeItems: "center",
                          fontWeight: "bold",
                        }}
                      >
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <strong style={{ fontSize: "13px" }}>{user.name}</strong>
                        <div style={{ color: "#9992a8", fontSize: "11px" }}>{user.email}</div>
                      </div>
                    </div>
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "12px", color: "#6b6682" }}>
                    <code>{user.id}</code>
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px", textTransform: "capitalize" }}>
                    {user.role}
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>{tenant?.name}</td>

                  <td style={{ padding: "16px 12px" }}>
                    <span
                      style={{
                        background: user.status === "active" ? "#e8f8ef" : "#fff0ed",
                        color: user.status === "active" ? "#16834a" : "#d14b38",
                        padding: "6px 10px",
                        borderRadius: "20px",
                        fontSize: "11px",
                        fontWeight: "bold",
                        textTransform: "capitalize",
                      }}
                    >
                      {user.status}
                    </span>
                  </td>

                  <td style={{ padding: "16px 12px" }}>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        onClick={() => handleViewUser(user.id)}
                        disabled={detailLoading}
                        style={{
                          border: "1px solid #e4dcf8",
                          background: "white",
                          color: "var(--tenant-primary)",
                          padding: "7px 12px",
                          borderRadius: "7px",
                          cursor: "pointer",
                        }}
                      >
                        View
                      </button>
                      {canUpdate && user.id !== currentUser?.id && (
                        <button
                          onClick={() => handleToggleStatus(user)}
                          style={{
                            border: "1px solid #e4dcf8",
                            background: "#faf9fd",
                            color: "#51466f",
                            padding: "7px 10px",
                            borderRadius: "7px",
                            cursor: "pointer",
                            fontSize: "12px",
                          }}
                        >
                          {user.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                      )}
                      {canDelete && user.id !== currentUser?.id && (
                        <button
                          onClick={() => handleDeleteUser(user)}
                          style={{
                            border: "1px solid #fecaca",
                            background: "#fef2f2",
                            color: "#b91c1c",
                            padding: "7px 10px",
                            borderRadius: "7px",
                            cursor: "pointer",
                            fontSize: "12px",
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && filteredUsers.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ padding: "30px", textAlign: "center", color: "#9992a8" }}>
                    No users found in this tenant.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* User Details Modal */}
        {selectedUser && (
          <div
            onClick={() => setSelectedUser(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(20,10,45,0.55)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              padding: "20px",
              zIndex: 2000,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "white",
                width: "100%",
                maxWidth: "480px",
                borderRadius: "18px",
                padding: "26px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0 }}>User Details</h2>
                <button
                  onClick={() => setSelectedUser(null)}
                  style={{
                    border: "none",
                    background: "#f1ebff",
                    color: "var(--tenant-primary)",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
              </div>

              <h3 style={{ marginTop: "22px" }}>{selectedUser.name}</h3>

              {[
                ["User ID", selectedUser.id],
                ["Email", selectedUser.email],
                ["Role", selectedUser.role],
                ["Tenant", `${tenant?.name} (${tenant?.slug})`],
                ["Account Status", selectedUser.status],
                ["Created At", selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleString() : "—"],
              ].map(([label, value]) => (
                <div
                  key={label}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    padding: "13px 0",
                    borderBottom: "1px solid #f0edf5",
                  }}
                >
                  <span style={{ color: "#827b91", fontSize: "14px" }}>{label}</span>
                  <strong style={{ fontSize: "13px", textAlign: "right" }}>{value}</strong>
                </div>
              ))}

              <button
                onClick={() => setSelectedUser(null)}
                style={{
                  width: "100%",
                  marginTop: "22px",
                  padding: "12px",
                  border: "none",
                  borderRadius: "10px",
                  background: "var(--tenant-primary)",
                  color: "white",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                Close Details
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

export default Users;
