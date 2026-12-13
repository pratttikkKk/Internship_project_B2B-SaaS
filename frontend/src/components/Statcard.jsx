import React from "react";

function StatCard({ title, value, change, icon }) {
  return (
    <div style={{
      background: "#ffffff",
      padding: "24px",
      borderRadius: "14px",
      border: "1px solid #e5e7eb",
      boxShadow: "0 3px 12px rgba(0,0,0,0.04)"
    }}>
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center"
      }}>
        <span style={{ color: "#64748b", fontSize: "14px" }}>
          {title}
        </span>
        <span style={{ fontSize: "24px" }}>{icon}</span>
      </div>

      <h2 style={{
        fontSize: "28px",
        color: "#111827",
        margin: "18px 0 8px"
      }}>
        {value}
      </h2>

      <p style={{
        color: "#16a34a",
        fontSize: "13px",
        margin: 0
      }}>
        {change}
      </p>
    </div>
  );
}

export default StatCard;