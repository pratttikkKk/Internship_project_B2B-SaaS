import React, { useCallback, useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import ConfirmDialog from "../components/ConfirmDialog";
import EditUserDialog from "../components/EditUserDialog";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api, errorText } from "../services/api";
import { passwordProblem } from "../services/passwordRules";

const EMPTY_NEW_USER = { name: "", email: "", password: "", role: "member", status: "active" };
const BUILT_IN_ROLES = ["owner", "admin", "member"];
const PAGE_SIZE = 50;

function userErrorText(err, fallback) {
  // The only unique field on a tenant user is email (backend returns 409 DUPLICATE).
  if (err.code === "DUPLICATE") return "A user with this email already exists in this workspace.";
  return errorText(err, fallback);
}

function Users() {
  const { hostInfo, tenant, token, user: currentUser, hasPermission, refreshUser } = useTenantAuth();
  const canCreate = hasPermission("users.create");
  const canUpdate = hasPermission("users.update");
  const canDelete = hasPermission("users.delete");
  const canReadRoles = hasPermission("roles.read");

  const [users, setUsers] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [page, setPage] = useState(0);
  const [storedRoles, setStoredRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [userToEdit, setUserToEdit] = useState(null);
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSubmitting, setCreateSubmitting] = useState(false);

  const [newUser, setNewUser] = useState(EMPTY_NEW_USER);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listUsers(hostInfo, token, { limit: PAGE_SIZE, skip: page * PAGE_SIZE });
      if (page > 0 && !res.data?.length) {
        setPage(page - 1); // the last user on this page is gone
        return;
      }
      setUsers(res.data || []);
      setTotalUsers(res.meta?.total ?? (res.data?.length || 0));
    } catch (err) {
      setError(err.message || "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [hostInfo, token, page]);

  useEffect(() => {
    if (!canReadRoles) return;
    let active = true;
    api
      .listRoles(hostInfo, token)
      .then((res) => {
        if (active) setStoredRoles(res.data || []);
      })
      .catch(() => {}); // the built-in roles are still offered
    return () => {
      active = false;
    };
  }, [hostInfo, token, canReadRoles]);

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

  const roleNames = [...new Set([...BUILT_IN_ROLES, ...storedRoles.map((r) => r.name), ...users.map((u) => u.role)])];

  /**
   * The backend's rule: you can act on a user, or give a role, only if you hold every permission
   * of that role, and only owners and admins can act on owners. Hides buttons that would always
   * be refused; for a role whose permissions are not known here, the backend decides.
   */
  function canActOnRole(roleName) {
    if (roleName === "owner" && !BUILT_IN_ROLES.includes(currentUser?.role)) return false;
    const role = storedRoles.find((r) => r.name === roleName);
    return !role || role.permissions.every(hasPermission);
  }
  const assignableRoles = roleNames.filter(canActOnRole);

  const pageCount = Math.max(1, Math.ceil(totalUsers / PAGE_SIZE));
  const statNote = (text) => (pageCount > 1 ? "On this page" : text);

  const activeUsers = users.filter((u) => u.status === "active").length;
  const inactiveUsers = users.length - activeUsers;
  const adminUsers = users.filter((u) => u.role === "owner" || u.role === "admin").length;

  /** Another administrator got there first: show the current list along with the message. */
  async function reloadAfterConflict(err) {
    if (err.code !== "USER_CHANGED" && err.code !== "USER_NOT_FOUND") return false;
    await loadUsers();
    setError(err.message);
    return true;
  }

  async function handleAddUser(e) {
    e.preventDefault();
    setCreateError("");
    const pwProblem = passwordProblem(newUser.password);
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
        role: newUser.role,
        status: newUser.status,
      });
      setNewUser(EMPTY_NEW_USER);
      setShowAddForm(false);
      if (page === 0) await loadUsers();
      else setPage(0); // new users are listed first
    } catch (err) {
      setCreateError(userErrorText(err, "Could not create user"));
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
      if (!(await reloadAfterConflict(err))) setError(errorText(err, "Failed to update user status"));
    }
  }

  async function handleSaveUser(changes) {
    const targetUser = userToEdit;
    try {
      const res = await api.updateUser(hostInfo, token, targetUser.id, changes);
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? res.data : u)));
      setUserToEdit(null);
      // Shows the new name in the header.
      if (targetUser.id === currentUser?.id) refreshUser().catch(() => {});
      return "";
    } catch (err) {
      if (await reloadAfterConflict(err)) {
        setUserToEdit(null);
        return "";
      }
      return userErrorText(err, "Could not save the changes");
    }
  }

  function askToDeleteUser(targetUser) {
    setError("");
    setDeleteError("");
    setUserToDelete(targetUser);
  }

  async function handleDeleteUser() {
    const targetUser = userToDelete;
    setDeleteError("");
    setDeleting(true);
    try {
      await api.deleteUser(hostInfo, token, targetUser.id);
      if (selectedUser?.id === targetUser.id) setSelectedUser(null);
      setUserToDelete(null);
      await loadUsers(); // also moves a user from the next page up into this one
    } catch (err) {
      if (await reloadAfterConflict(err)) setUserToDelete(null);
      else setDeleteError(errorText(err, "Failed to delete user"));
    } finally {
      setDeleting(false);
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
            ["Active Users", activeUsers, statNote("Currently active"), "✓"],
            ["Inactive Users", inactiveUsers, statNote("Disabled accounts"), "⊘"],
            ["Owners & Admins", adminUsers, statNote("Elevated roles"), "🛡️"],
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
                  aria-label="Role"
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                >
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>

                <select
                  aria-label="Status"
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
              {roleNames.map((role) => (
                <option key={role} value={role}>{role}</option>
              ))}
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

          {pageCount > 1 && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "16px" }}>
              {[["← Newer", page - 1, page === 0], ["Older →", page + 1, page + 1 >= pageCount]].map(([label, target, atEnd]) => (
                <button
                  key={label}
                  type="button"
                  disabled={loading || atEnd}
                  onClick={() => setPage(target)}
                  style={{
                    border: "1px solid #e4dcf8",
                    background: "white",
                    color: "var(--tenant-primary)",
                    padding: "7px 12px",
                    borderRadius: "7px",
                    cursor: loading || atEnd ? "not-allowed" : "pointer",
                    opacity: loading || atEnd ? 0.5 : 1,
                  }}
                >
                  {label}
                </button>
              ))}
              <span role="note" style={{ color: "#827b91", fontSize: "13px" }}>
                Page {page + 1} of {pageCount} ({totalUsers} users, newest first). Search and filters cover this page only.
              </span>
            </div>
          )}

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
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", minWidth: "175px" }}>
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
                      {canUpdate && canActOnRole(user.role) && (
                        <button
                          onClick={() => {
                            setError("");
                            setUserToEdit(user);
                          }}
                          style={{
                            border: "1px solid #e4dcf8",
                            background: "white",
                            color: "var(--tenant-primary)",
                            padding: "7px 12px",
                            borderRadius: "7px",
                            cursor: "pointer",
                          }}
                        >
                          Edit
                        </button>
                      )}
                      {canUpdate && canActOnRole(user.role) && user.id !== currentUser?.id && (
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
                      {canDelete && canActOnRole(user.role) && user.id !== currentUser?.id && (
                        <button
                          onClick={() => askToDeleteUser(user)}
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

        {userToEdit && (
          <EditUserDialog
            user={userToEdit}
            isSelf={userToEdit.id === currentUser?.id}
            roles={assignableRoles}
            onSave={handleSaveUser}
            onClose={() => setUserToEdit(null)}
          />
        )}

        {userToDelete && (
          <ConfirmDialog
            title="Delete this user?"
            confirmLabel="Delete user"
            busyLabel="Deleting..."
            busy={deleting}
            error={deleteError}
            onConfirm={handleDeleteUser}
            onCancel={() => setUserToDelete(null)}
          >
            <strong>{userToDelete.name}</strong> ({userToDelete.email}) will be removed from{" "}
            <strong>{tenant?.name}</strong> and signed out. This cannot be undone. To block access for now, use Deactivate
            instead.
          </ConfirmDialog>
        )}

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
