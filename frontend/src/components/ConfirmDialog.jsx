import React, { useEffect, useRef } from "react";

/**
 * Asks before something that cannot be undone. Uses the native modal <dialog>, which keeps
 * keyboard focus inside and closes with Escape. Cancel has the focus when it opens.
 */
function ConfirmDialog({ title, children, confirmLabel, busyLabel, busy = false, error = "", onConfirm, onCancel }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const buttonStyle = {
    padding: "11px 18px",
    borderRadius: "9px",
    fontWeight: "bold",
    cursor: busy ? "wait" : "pointer",
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      style={{
        width: "calc(100% - 40px)",
        maxWidth: "440px",
        border: "1px solid #eeeaf8",
        borderRadius: "18px",
        padding: "26px",
        background: "white",
        color: "#21194b",
        boxSizing: "border-box",
      }}
    >
      <h2 id="confirm-dialog-title" style={{ margin: 0, fontSize: "20px", color: "#21194b" }}>{title}</h2>
      <div style={{ margin: "14px 0 0", fontSize: "14px", lineHeight: 1.6, color: "#51466f", overflowWrap: "anywhere" }}>
        {children}
      </div>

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

      <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px", marginTop: "22px", flexWrap: "wrap" }}>
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onCancel}
          style={{ ...buttonStyle, border: "1px solid #e4dcf8", background: "white", color: "#51466f" }}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          style={{ ...buttonStyle, border: "1px solid #b91c1c", background: "#b91c1c", color: "white" }}
        >
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

export default ConfirmDialog;
