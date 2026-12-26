import React from "react";

/** Small tag for a card or chart whose numbers are samples, not data from this workspace. */
export function DemoBadge() {
  return (
    <span
      style={{
        background: "#fef3c7",
        color: "#92400e",
        padding: "7px 12px",
        borderRadius: "20px",
        fontSize: "11px",
        fontWeight: "bold",
        whiteSpace: "nowrap",
      }}
    >
      DEMO DATA
    </span>
  );
}

/** Banner for a page, or part of one, that is not connected to the backend. */
export function DemoNotice({ children }) {
  return (
    <div
      role="note"
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        flexWrap: "wrap",
        background: "#fffbeb",
        border: "1px solid #fcd34d",
        color: "#92400e",
        padding: "12px 16px",
        borderRadius: "12px",
        marginBottom: "20px",
        fontSize: "13px",
        lineHeight: 1.5,
      }}
    >
      <DemoBadge />
      <span style={{ color: "#92400e", flex: "1 1 240px" }}>{children}</span>
    </div>
  );
}
