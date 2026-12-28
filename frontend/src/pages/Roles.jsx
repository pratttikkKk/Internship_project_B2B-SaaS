import React, { useCallback, useEffect, useState } from "react";
import DashboardLayout from "../components/DashboardLayout";
import ConfirmDialog from "../components/ConfirmDialog";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api, errorText } from "../services/api";

const ALL_PERMISSIONS = [
  "users.read",
  "users.create",
  "users.update",
  "users.delete",
  "roles.read",
  "roles.manage",
  "branding.manage",
];

// Permissions reserved exclusively for the built-in owner role.
const OWNER_ONLY_PERMISSIONS = ["branding.manage"];

// Built-in role names the backend protects (403 SYSTEM_ROLE on edit/delete, 400 ROLE_RESERVED on create).
const BUILT_IN_ROLES = ["owner", "admin", "member"];

const isProtectedRole = (role) => Boolean(role.isSystem) || BUILT_IN_ROLES.includes(role.name);

function Roles() {
  const { hostInfo, tenant, token, user, hasPermission } = useTenantAuth();
  const canManage = hasPermission("roles.manage");

  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const [newRoleName, setNewRoleName] = useState("");
  const [newRolePerms, setNewRolePerms] = useState(["users.read"]);
  const [submitting, setSubmitting] = useState(false);
  const [savingRole, setSavingRole] = useState("");
  const [roleToDelete, setRoleToDelete] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listRoles(hostInfo, token);
      setRoles(res.data || []);
    } catch (err) {
      setError(err.message || "Failed to load roles");
    } finally {
      setLoading(false);
    }
  }, [hostInfo, token]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadRoles();
    });
    return () => {
      cancelled = true;
    };
  }, [loadRoles]);

  function toggleNewRolePerm(perm) {
    setNewRolePerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  async function handleCreateRole(e) {
    e.preventDefault();
    setError("");
    setStatusMsg("");
    const roleName = newRoleName.trim().toLowerCase();
    if (BUILT_IN_ROLES.includes(roleName)) {
      setError(`"${roleName}" is a reserved built-in role name. Choose a different name.`);
      return;
    }
    setSubmitting(true);
    try {
      await api.createRole(hostInfo, token, {
        name: roleName,
        permissions: newRolePerms.filter(hasPermission), // nobody can grant what they do not hold
      });
      setNewRoleName("");
      setNewRolePerms(["users.read"]);
      setStatusMsg("Role created successfully.");
      await loadRoles();
    } catch (err) {
      setError(
        err.code === "DUPLICATE"
          ? `A role named "${roleName}" already exists in this workspace.`
          : errorText(err, "Could not create role")
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleExistingPerm(role, perm) {
    if (!canManage || role.name === user?.role || isProtectedRole(role) || OWNER_ONLY_PERMISSIONS.includes(perm)) return;
    // Each save sends the whole list, so a second one before the reply would undo the first.
    if (savingRole) return;
    setSavingRole(role.name);
    setError("");
    setStatusMsg("");
    const updated = role.permissions.includes(perm)
      ? role.permissions.filter((p) => p !== perm)
      : [...role.permissions, perm];

    try {
      const res = await api.updateRole(hostInfo, token, role.name, { permissions: updated });
      setRoles((prev) => prev.map((r) => (r.name === role.name ? res.data : r)));
      setStatusMsg(`Updated permissions for "${role.name}".`);
    } catch (err) {
      setError(err.message || "Could not update role permissions");
    } finally {
      setSavingRole("");
    }
  }

  function askToDeleteRole(roleName) {
    setError("");
    setStatusMsg("");
    setDeleteError("");
    setRoleToDelete(roleName);
  }

  async function handleDeleteRole() {
    const roleName = roleToDelete;
    setDeleteError("");
    setDeleting(true);
    try {
      await api.deleteRole(hostInfo, token, roleName);
      setRoles((prev) => prev.filter((r) => r.name !== roleName));
      setStatusMsg(`Deleted role "${roleName}".`);
      setRoleToDelete("");
    } catch (err) {
      setDeleteError(errorText(err, "Could not delete role"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <DashboardLayout>
      <div style={{ width: "100%", color: "#21194b" }}>
        <div style={{ marginBottom: "24px" }}>
          <h1 style={{ margin: 0, fontSize: "27px" }}>Roles &amp; RBAC</h1>
          <p style={{ color: "#827b91", marginTop: "8px" }}>
            Tenant-scoped role permissions for <strong>{tenant?.name}</strong>. Your role:{" "}
            <strong style={{ textTransform: "capitalize" }}>{user?.role}</strong>.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: "#fef2f2",
              border: "1px solid #fca5a5",
              color: "#991b1b",
              padding: "12px 16px",
              borderRadius: "10px",
              marginBottom: "18px",
              fontSize: "13px",
            }}
          >
            {error}
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            style={{
              background: "#ecfdf5",
              border: "1px solid #6ee7b7",
              color: "#065f46",
              padding: "12px 16px",
              borderRadius: "10px",
              marginBottom: "18px",
              fontSize: "13px",
            }}
          >
            {statusMsg}
          </div>
        )}

        {canManage && (
          <form
            onSubmit={handleCreateRole}
            style={{
              background: "white",
              padding: "22px",
              borderRadius: "16px",
              border: "1px solid #eeeaf8",
              marginBottom: "22px",
            }}
          >
            <h3 style={{ marginTop: 0 }}>Create Tenant Role</h3>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
              <input
                required
                minLength={2}
                maxLength={50}
                placeholder="Role name (e.g. auditor)"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                style={{
                  padding: "11px 13px",
                  border: "1px solid #e4dcf8",
                  borderRadius: "8px",
                  minWidth: "220px",
                }}
              />
              <button
                type="submit"
                disabled={submitting}
                style={{
                  background: tenant?.primaryColor || "#6338d6",
                  color: "white",
                  border: "none",
                  padding: "11px 18px",
                  borderRadius: "8px",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                {submitting ? "Creating..." : "+ Create Role"}
              </button>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "14px" }}>
              {ALL_PERMISSIONS.map((perm) => {
                const isOwnerOnly = OWNER_ONLY_PERMISSIONS.includes(perm);
                const actorHas = hasPermission(perm) && !isOwnerOnly;
                const checked = newRolePerms.includes(perm);
                return (
                  <label
                    key={perm}
                    title={isOwnerOnly ? "Reserved for the built-in owner role" : undefined}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "6px 10px",
                      borderRadius: "8px",
                      background: "color-mix(in srgb, var(--tenant-primary) 5%, white)",
                      border: "1px solid #e9e4f5",
                      fontSize: "12px",
                      opacity: actorHas ? 1 : 0.5,
                      cursor: actorHas ? "pointer" : "not-allowed",
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={!actorHas}
                      checked={checked}
                      onChange={() => toggleNewRolePerm(perm)}
                    />
                    <code>{perm}</code>
                    {isOwnerOnly && <span style={{ fontSize: "10px", color: "#827b91" }}>(owner-only)</span>}
                  </label>
                );
              })}
            </div>
          </form>
        )}

        <div
          style={{
            background: "white",
            padding: "22px",
            borderRadius: "16px",
            border: "1px solid #eeeaf8",
            boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <h3 style={{ margin: 0 }}>Configured Roles ({roles.length})</h3>
            <span style={{ color: "#827b91", fontSize: "12px" }}>
              {loading ? "Loading..." : "Live from GET /api/roles"}
            </span>
          </div>

          {!loading && roles.length === 0 && (
            <p style={{ color: "#827b91", fontSize: "13px" }}>
              No custom role documents are stored yet; built-in defaults (<code>owner</code>,{" "}
              <code>admin</code>, <code>member</code>) apply automatically.
            </p>
          )}

          <div style={{ display: "grid", gap: "14px" }}>
            {roles.map((role) => {
              const isOwnRole = role.name === user?.role;
              const isProtected = isProtectedRole(role);
              return (
                <div
                  key={role.id || role.name}
                  style={{
                    padding: "16px",
                    borderRadius: "12px",
                    border: "1px solid #eeeaf8",
                    background: "#faf9fd",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                    <div>
                      <strong style={{ fontSize: "15px", textTransform: "capitalize" }}>{role.name}</strong>
                      {isProtected && (
                        <span
                          style={{
                            marginLeft: "8px",
                            fontSize: "11px",
                            padding: "3px 8px",
                            borderRadius: "999px",
                           background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                           color: "var(--tenant-primary)",
                          }}
                        >
                          System · Read-only
                        </span>
                      )}
                      {isOwnRole && (
                        <span style={{ marginLeft: "8px", fontSize: "11px", color: "#6b6682" }}>
                          (Your current role)
                        </span>
                      )}
                    </div>
                    {canManage && !isProtected && (
                      <button
                        type="button"
                        onClick={() => askToDeleteRole(role.name)}
                        style={{
                          border: "1px solid #fecaca",
                          background: "#fef2f2",
                          color: "#b91c1c",
                          padding: "5px 10px",
                          borderRadius: "7px",
                          fontSize: "12px",
                          cursor: "pointer",
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>

                  {isProtected && (
                    <p style={{ color: "#827b91", fontSize: "12px", margin: "0 0 10px" }}>
                      Built-in system role. Its permissions are fixed and cannot be edited or deleted.
                    </p>
                  )}

                  <div
                    aria-busy={savingRole === role.name}
                    style={{ display: "flex", gap: "8px", flexWrap: "wrap", opacity: savingRole === role.name ? 0.6 : 1 }}
                  >
                    {ALL_PERMISSIONS.map((perm) => {
                      const granted = role.permissions.includes(perm);
                      if (isProtected) {
                        // Read-only label, not a disabled button, so it never looks editable.
                        return (
                          <span
                            key={perm}
                            aria-label={`${perm}: ${granted ? "granted" : "not granted"}`}
                            style={{
                              padding: "6px 10px",
                              borderRadius: "8px",
                              fontSize: "12px",
                              border: "1px solid",
                              borderColor: granted ? "#c4b5fd" : "#eeeaf5",
                              background: granted ? "#f5f3ff" : "transparent",
                              color: granted ? "#4c1d95" : "#a39fb5",
                            }}
                          >
                            {granted ? "✓ " : ""}
                            {perm}
                          </span>
                        );
                      }
                      const editable = canManage && !isOwnRole && !OWNER_ONLY_PERMISSIONS.includes(perm) && hasPermission(perm);
                      return (
                        <button
                          key={perm}
                          type="button"
                          disabled={!editable}
                          onClick={() => handleToggleExistingPerm(role, perm)}
                          style={{
                            padding: "6px 10px",
                            borderRadius: "8px",
                            fontSize: "12px",
                            border: "1px solid",
                            borderColor: granted ? "var(--tenant-primary)" : "#e2ddf0",
                            background: granted
                            ? "color-mix(in srgb, var(--tenant-primary) 12%, white)"
                            : "#ffffff",
                            color: granted ? "var(--tenant-primary)" : "#6b6682",
                            cursor: !editable ? "default" : savingRole ? "wait" : "pointer",
                          }}
                        >
                          {granted ? "✓ " : ""}
                          {perm}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {roleToDelete && (
          <ConfirmDialog
            title="Delete this role?"
            confirmLabel="Delete role"
            busyLabel="Deleting..."
            busy={deleting}
            error={deleteError}
            onConfirm={handleDeleteRole}
            onCancel={() => setRoleToDelete("")}
          >
            The role <strong>{roleToDelete}</strong> will be removed from <strong>{tenant?.name}</strong>. This cannot be
            undone. A role that is still assigned to users cannot be deleted.
          </ConfirmDialog>
        )}
      </div>
    </DashboardLayout>
  );
}

export default Roles;
