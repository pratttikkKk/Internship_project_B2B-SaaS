import React from "react";
import { Navigate } from "react-router-dom";
import { useTenantAuth } from "../context/TenantAuthContext";
import DashboardLayout from "./DashboardLayout";

function ProtectedRoute({ children, requiredPermission }) {
  const { tenantLoading, authLoading, isAuthenticated, hasPermission } = useTenantAuth();

  if (tenantLoading || authLoading) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#51466f" }}>
        Verifying workspace session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <DashboardLayout>
        <div
          style={{
            background: "var(--card-bg, #fff)",
            padding: "28px",
            borderRadius: "16px",
            border: "1px solid var(--border-color, #eeeaf8)",
            maxWidth: "560px",
          }}
        >
          <h2 style={{ marginTop: 0, color: "#b91c1c" }}>Access Denied</h2>
          <p style={{ color: "#6b6682", fontSize: "14px", lineHeight: 1.6 }}>
            Your current role does not include the required permission{" "}
            <code>{requiredPermission}</code>. Contact your workspace owner to update role permissions.
          </p>
        </div>
      </DashboardLayout>
    );
  }

  return children;
}

export default ProtectedRoute;
