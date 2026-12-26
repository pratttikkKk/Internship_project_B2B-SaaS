import React, { useEffect, useRef, useState } from "react";
import { passwordProblem } from "../services/passwordRules";

const labelStyle = { display: "block", fontSize: "13px", fontWeight: "bold", color: "#51476b", marginTop: "14px" };
const inputStyle = {
  width: "100%",
  marginTop: "6px",
  padding: "10px 12px",
  border: "1px solid #e4dcf8",
  borderRadius: "8px",
  boxSizing: "border-box",
};
const buttonStyle = { padding: "11px 18px", borderRadius: "9px", fontWeight: "bold" };

/**
 * Edits one user. `onSave` receives only the fields that changed and returns an error message,
 * or nothing when it worked. `roles` are the role names the signed-in user may assign.
 */
function EditUserDialog({ user, isSelf, roles, onSave, onClose }) {
  const dialogRef = useRef(null);
  const [form, setForm] = useState({ name: user.name, email: user.email, role: user.role, password: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const changes = {};
  if (form.name.trim() !== user.name) changes.name = form.name.trim();
  if (form.email.trim().toLowerCase() !== user.email) changes.email = form.email.trim();
  if (form.role !== user.role) changes.role = form.role;
  if (form.password) changes.password = form.password;
  const canSave = !saving && Object.keys(changes).length > 0;

  const edit = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSave) return;
    const problem = changes.password ? passwordProblem(changes.password) : "";
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setSaving(true);
    const failure = await onSave(changes);
    // After a success the parent has already removed this dialog.
    if (failure) {
      setError(failure);
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="edit-user-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      style={{
        width: "calc(100% - 40px)",
        maxWidth: "460px",
        border: "1px solid #eeeaf8",
        borderRadius: "18px",
        padding: "26px",
        background: "white",
        color: "#21194b",
        boxSizing: "border-box",
      }}
    >
      <h2 id="edit-user-title" style={{ margin: 0, fontSize: "20px", color: "#21194b" }}>
        Edit {isSelf ? "your account" : user.name}
      </h2>

      {error && (
        <div
          role="alert"
          style={{
            background: "#fef2f2",
            border: "1px solid #fca5a5",
            color: "#991b1b",
            padding: "10px 14px",
            borderRadius: "8px",
            marginTop: "16px",
            fontSize: "13px",
          }}
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <label style={labelStyle}>
          Full Name
          <input required maxLength={100} value={form.name} onChange={edit("name")} style={inputStyle} />
        </label>

        <label style={labelStyle}>
          Email Address
          <input type="email" required maxLength={254} value={form.email} onChange={edit("email")} style={inputStyle} />
        </label>

        <label style={labelStyle}>
          Role
          <select value={form.role} disabled={isSelf} onChange={edit("role")} style={inputStyle}>
            {(roles.includes(user.role) ? roles : [user.role, ...roles]).map((role) => (
              <option key={role} value={role}>{role}</option>
            ))}
          </select>
        </label>
        {isSelf && (
          <p style={{ color: "#827b91", fontSize: "12px", marginTop: "6px" }}>You cannot change your own role.</p>
        )}

        {isSelf ? (
          <p style={{ color: "#827b91", fontSize: "12px", marginTop: "14px" }}>
            To change your own password, open Settings → Security.
          </p>
        ) : (
          <>
            <label style={labelStyle}>
              New Password (optional)
              <input
                type="password"
                autoComplete="new-password"
                maxLength={128}
                value={form.password}
                onChange={edit("password")}
                aria-describedby="edit-user-password-hint"
                style={inputStyle}
              />
            </label>
            <p id="edit-user-password-hint" style={{ color: "#827b91", fontSize: "12px", marginTop: "6px", lineHeight: 1.5 }}>
              12–128 characters with at least 3 of lowercase, uppercase, digit and symbol. A new password signs this
              user out everywhere.
            </p>
          </>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "22px", flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            style={{ ...buttonStyle, border: "1px solid #e4dcf8", background: "white", color: "#51466f", cursor: "pointer" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSave}
            style={{
              ...buttonStyle,
              border: "none",
              background: "var(--tenant-primary)",
              color: "white",
              cursor: canSave ? "pointer" : "not-allowed",
              opacity: canSave ? 1 : 0.55,
            }}
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default EditUserDialog;
