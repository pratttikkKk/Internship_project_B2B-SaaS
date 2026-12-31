import React, { useState } from "react";
import { useTenantAuth } from "../context/TenantAuthContext";
import { errorText } from "../services/api";
import { passwordProblem } from "../services/passwordRules";

const EMPTY = { currentPassword: "", newPassword: "", repeated: "" };

const FIELDS = [
  { key: "currentPassword", label: "Current Password", autoComplete: "current-password" },
  { key: "newPassword", label: "New Password", autoComplete: "new-password" },
  { key: "repeated", label: "Repeat New Password", autoComplete: "new-password" },
];

/** Lets the signed-in user change their own password (POST /api/auth/password). */
function ChangePasswordForm() {
  const { user, changePassword } = useTenantAuth();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setSuccess("");
    const problem =
      passwordProblem(form.newPassword) ||
      (form.newPassword !== form.repeated ? "The two new passwords are not the same." : "");
    setError(problem);
    if (problem) return;

    setSaving(true);
    try {
      await changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm(EMPTY);
      setSuccess("Password changed. You are still signed in here; all your other sessions were signed out.");
    } catch (err) {
      setError(errorText(err, "Could not change the password"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{ padding: "18px", border: "1px solid #eeeaf8", borderRadius: "12px", marginBottom: "22px" }}
    >
      <h3 style={{ margin: 0 }}>Change Password</h3>

      {error && (
        <div
          role="alert"
          style={{
            background: "#fef2f2",
            border: "1px solid #fca5a5",
            color: "#991b1b",
            padding: "10px 14px",
            borderRadius: "8px",
            marginTop: "14px",
            fontSize: "13px",
          }}
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          style={{
            background: "#ecfdf5",
            border: "1px solid #6ee7b7",
            color: "#065f46",
            padding: "10px 14px",
            borderRadius: "8px",
            marginTop: "14px",
            fontSize: "13px",
          }}
        >
          {success}
        </div>
      )}

      {/* Tells password managers which account this is. */}
      <input type="text" name="username" autoComplete="username" value={user?.email || ""} readOnly hidden />

      {FIELDS.map(({ key, label, autoComplete }) => (
        <label
          key={key}
          style={{ display: "block", fontSize: "13px", fontWeight: "bold", color: "#51476b", marginTop: "14px" }}
        >
          {label}
          <input
            type="password"
            required
            autoComplete={autoComplete}
            maxLength={key === "currentPassword" ? undefined : 128}
            value={form[key]}
            onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            style={{
              width: "100%",
              marginTop: "6px",
              padding: "10px 12px",
              border: "1px solid #e4dcf8",
              borderRadius: "8px",
              boxSizing: "border-box",
            }}
          />
        </label>
      ))}

      <p style={{ color: "#827b91", fontSize: "12px", marginTop: "10px", lineHeight: 1.5 }}>
        12–128 characters with at least 3 of lowercase, uppercase, digit and symbol.
      </p>

      <button
        type="submit"
        disabled={saving}
        style={{
          marginTop: "16px",
          background: "var(--tenant-primary)",
          color: "white",
          border: "none",
          borderRadius: "8px",
          padding: "11px 18px",
          fontWeight: "bold",
          cursor: saving ? "wait" : "pointer",
          opacity: saving ? 0.55 : 1,
        }}
      >
        {saving ? "Changing..." : "Change Password"}
      </button>
    </form>
  );
}

export default ChangePasswordForm;
