import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardLayout from "../components/DashboardLayout";
import { useTenantAuth } from "../context/TenantAuthContext";
import { api } from "../services/api";

function Dashboard() {
  const navigate = useNavigate();
  const { hostInfo, tenant, token, user, hasPermission } = useTenantAuth();
  const [userCount, setUserCount] = useState(null);
  const [activeUserCount, setActiveUserCount] = useState(null);
  const [roleCount, setRoleCount] = useState(null);
  const [revenuePeriod, setRevenuePeriod] = useState("Last 8 months");

  useEffect(() => {
    let active = true;
    if (hasPermission("users.read")) {
      api
        .listUsers(hostInfo, token, { limit: 100, skip: 0 })
        .then((res) => {
          if (!active) return;
          const items = res.data || [];
          setUserCount(res.meta?.total ?? items.length);
          setActiveUserCount(items.filter((u) => u.status === "active").length);
        })
        .catch(() => {});
    }
    if (hasPermission("roles.read")) {
      api
        .listRoles(hostInfo, token)
        .then((res) => {
          if (active) setRoleCount((res.data || []).length);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [hostInfo, token, hasPermission]);
  const revenueDatasets = {
  "Last 30 days": [
    { month: "Day 1", value: 35, amount: "$120" },
    { month: "Day 5", value: 48, amount: "$180" },
    { month: "Day 10", value: 42, amount: "$150" },
    { month: "Day 15", value: 65, amount: "$240" },
    { month: "Day 20", value: 58, amount: "$210" },
    { month: "Day 25", value: 78, amount: "$290" },
    { month: "Day 28", value: 70, amount: "$260" },
    { month: "Day 30", value: 95, amount: "$350" }
  ],

  "Last 8 months": [
    { month: "Jan", value: 35, amount: "$2.1k" },
    { month: "Feb", value: 48, amount: "$2.6k" },
    { month: "Mar", value: 42, amount: "$2.4k" },
    { month: "Apr", value: 65, amount: "$3.0k" },
    { month: "May", value: 58, amount: "$2.8k" },
    { month: "Jun", value: 78, amount: "$3.8k" },
    { month: "Jul", value: 70, amount: "$3.5k" },
    { month: "Aug", value: 95, amount: "$4.6k" }
  ],

  "Last 12 months": [
    { month: "Jan", value: 30, amount: "$1.8k" },
    { month: "Feb", value: 38, amount: "$2.0k" },
    { month: "Mar", value: 42, amount: "$2.2k" },
    { month: "Apr", value: 48, amount: "$2.5k" },
    { month: "May", value: 55, amount: "$2.8k" },
    { month: "Jun", value: 60, amount: "$3.0k" },
    { month: "Jul", value: 68, amount: "$3.3k" },
    { month: "Aug", value: 72, amount: "$3.5k" },
    { month: "Sep", value: 78, amount: "$3.8k" },
    { month: "Oct", value: 84, amount: "$4.1k" },
    { month: "Nov", value: 90, amount: "$4.4k" },
    { month: "Dec", value: 95, amount: "$4.8k" }
  ]
};
const selectedRevenue = revenueDatasets[revenuePeriod];

const totalRevenue = selectedRevenue.reduce(
  (total, item) =>
    total +
    Number(item.amount.replace(/[$k,]/g, "")) *
    (item.amount.includes("k") ? 1000 : 1),
  0
);

const monthlyAverage =
  revenuePeriod === "Last 30 days"
    ? totalRevenue
    : totalRevenue / selectedRevenue.length;

const formatRevenue = (amount) =>
  "$" + amount.toLocaleString("en-US", {
    maximumFractionDigits: 0
  });

  const maxUsers = tenant?.subscription?.maxUsers || 100;
  const capacityRatio = userCount !== null ? Math.min(100, Math.round((userCount / maxUsers) * 100)) : 0;

  return (
    <DashboardLayout>
      <style>{`
  .recent-activity-row {
    transition: background 0.2s ease, transform 0.2s ease;
    border-radius: 10px;
  }

  .recent-activity-row:hover {
    background: #f8f6ff;
    transform: translateX(5px);
  }
`}</style>
      <div className="dashboard-theme-content" style={{ color: "#171536" }}>

        {/* Welcome Banner */}
<div style={{
  background: "linear-gradient(115deg, color-mix(in srgb, var(--tenant-primary) 65%, #000) 0%, var(--tenant-primary) 55%, color-mix(in srgb, var(--tenant-primary) 78%, #fff) 100%)",
  padding: "30px",
  borderRadius: "20px",
  marginBottom: "24px",
  color: "#ffffff",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "20px",
  position: "relative",
  overflow: "hidden",
  boxShadow: "0 8px 25px color-mix(in srgb, var(--tenant-primary) 25%, transparent)"
}}>
  <div style={{ position: "relative", zIndex: 1 }}>
    <span style={{
      background: "rgba(255,255,255,0.16)",
      padding: "7px 12px",
      borderRadius: "20px",
      fontSize: "11px",
      fontWeight: "600",
      letterSpacing: "0.5px"
    }}>
      ◈ TENANTOS WORKSPACE
    </span>

    <h1 style={{
      fontSize: "27px",
      margin: "18px 0 8px",
      fontWeight: "700"
    }}>
      Welcome back, {user?.name || "User"}! 👋
    </h1>

    <p style={{
      fontSize: "13px",
      color: "#e5dcff",
      margin: 0,
      lineHeight: 1.7
    }}>
      Signed in as <strong style={{ textTransform: "capitalize" }}>{user?.role}</strong>.
      Manage your isolated tenant workspace, users, and permissions in one place.
    </p>

    <p style={{
      fontSize: "12px",
      color: "#ffffff",
      marginTop: "17px",
      fontWeight: "600"
    }}>
      Current Workspace: {tenant?.name} ({tenant?.slug})
    </p>
  </div>

  <div style={{
    background: "rgba(255,255,255,0.13)",
    border: "1px solid rgba(255,255,255,0.2)",
    borderRadius: "15px",
    padding: "17px 20px",
    minWidth: "190px",
    position: "relative",
    zIndex: 1
  }}>
    <p style={{
      margin: "0 0 8px",
      color: "#e5dcff",
      fontSize: "11px"
    }}>
      TODAY'S DATE
    </p>

    <strong style={{
      fontSize: "15px",
      display: "block"
    }}>
      {new Date().toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric"
      })}
    </strong>

    <p style={{
      margin: "8px 0 0",
      color: "#e5dcff",
      fontSize: "11px"
    }}>
      {new Date().toLocaleDateString("en-IN", {
        weekday: "long"
      })}
    </p>
  </div>

  <div style={{
    position: "absolute",
    right: "-35px",
    top: "-65px",
    width: "190px",
    height: "190px",
    borderRadius: "50%",
    background: "rgba(255,255,255,0.06)"
  }} />
</div>
        {/* Statistics Cards */}
<div style={{
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
  gap: "18px",
  width: "100%",
  marginBottom: "24px"
}}>
  {[
    { title: "Tenant Users", value: userCount !== null ? String(userCount) : "—", change: activeUserCount !== null ? `${activeUserCount} active` : "Live DB", icon: "👥", note: "In isolated tenant DB", color: "color-mix(in srgb, var(--tenant-primary) 14%, white)", trend: "●", chart: [25, 40, 32, 55, 45, 70, 85] },
    { title: "Workspace Status", value: tenant?.status ? tenant.status.toUpperCase() : "ACTIVE", change: tenant?.slug || "", icon: "🏢", note: "Master DB resolved", color: "color-mix(in srgb, var(--tenant-primary) 14%, white)", trend: "✓", chart: [30, 45, 40, 65, 55, 75, 90] },
    { title: "Tenant Roles", value: roleCount !== null ? String(roleCount) : "—", change: user?.role || "member", icon: "🛡️", note: "RBAC roles configured", color: "color-mix(in srgb, var(--tenant-primary) 14%, white)", trend: "●", chart: [20, 35, 30, 60, 50, 75, 95] },
    { title: "Monthly Revenue", value: "$24.8K", change: "+10.5%", icon: "💰", note: "Sample chart metric", color: "color-mix(in srgb, var(--tenant-primary) 14%, white)", trend: "↗", chart: [25, 35, 45, 40, 65, 75, 90] }
  ].map((item) => (
    <div key={item.title} style={{
      background: "#ffffff",
      padding: "21px",
      borderRadius: "16px",
      border: "1px solid #eeeaf8",
      boxShadow: "0 4px 16px rgba(40,20,90,0.04)",
      minWidth: 0
    }}>
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center"
      }}>
        <span style={{
          color: "#77748c",
          fontSize: "13px",
          fontWeight: "600"
        }}>
          {item.title}
        </span>

        <div style={{
          width: "43px",
          height: "43px",
          borderRadius: "12px",
          background: item.color,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "21px"
        }}>
          {item.icon}
        </div>
      </div>

      <h2 style={{
        color: "#21194b",
        fontSize: "29px",
        fontWeight: "700",
        margin: "18px 0 12px"
      }}>
        {item.value}
      </h2>

      <div style={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "7px"
      }}>
        <span style={{
          color: "#159b72",
          background: "#e7f8f1",
          padding: "5px 8px",
          borderRadius: "7px",
          fontSize: "11px",
          fontWeight: "bold"
        }}>
          {item.trend} {item.change}
        </span>

        <span style={{
          color: "#9691a5",
          fontSize: "11px"
        }}>
          {item.note}
        </span>
      </div>
      <div style={{
  display: "flex",
  alignItems: "end",
  gap: "5px",
  height: "35px",
  marginTop: "17px"
}}>
  {item.chart.map((height, index) => (
    <div
      key={index}
      style={{
        flex: 1,
        height: `${height}%`,
        background: "var(--tenant-primary)",
        opacity: 0.35 + index * 0.09,
        borderRadius: "4px 4px 0 0",
        transition: "all 0.25s ease"
      }}
    />
  ))}
</div>
    </div>
  ))}
</div>

        {/* Main Dashboard Sections */}
<div style={{
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: "20px",
  width: "100%",
  alignItems: "start"
}}>

          {/* Analytics */}
<div style={{
  gridColumn: "1",
  gridRow: "1",
  background: "#ffffff",
  padding: "22px",
  borderRadius: "18px",
  border: "1px solid #eeeaf8",
  boxShadow: "0 5px 20px rgba(40,20,90,0.04)",
  minWidth: 0
}}>
  <div style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px"
  }}>
    <div>
      <h3 style={{ margin: 0, color: "#21194b", fontSize: "18px" }}>
        Revenue Analytics
      </h3>
      <p style={{ color: "#89839e", fontSize: "12px", marginTop: "6px" }}>
        Track your platform's financial performance
      </p>
    </div>

    <select 
  value={revenuePeriod}
  onChange={(e) => setRevenuePeriod(e.target.value)}
  style={{
      padding: "9px 12px",
      border: "1px solid #e9e4f2",
      borderRadius: "8px",
      background: "#faf9fd",
      color: "#51466f",
      fontSize: "12px"
    }}>
      <option>Last 8 months</option>
      <option>Last 30 days</option>
      <option>Last 12 months</option>
    </select>
  </div>

  <div style={{
    display: "flex",
    gap: "35px",
    flexWrap: "wrap",
    marginTop: "24px",
    marginBottom: "24px"
  }}>
    <div>
      <small style={{ color: "#89839e" }}>Total Revenue</small>
      <h2 style={{
        color: "#21194b",
        fontSize: "28px",
        margin: "6px 0"
      }}>
        {formatRevenue(totalRevenue)}
      </h2>
      <span style={{ color: "#159b72", fontSize: "12px", fontWeight: "bold" }}>
        ↗ 12.8% {revenuePeriod === "Last 30 days"
  ? "monthly growth"
  : revenuePeriod === "Last 8 months"
    ? "8-month growth"
    : "12-month growth"}
      </span>
    </div>

    <div>
      <small style={{ color: "#89839e" }}>Monthly Average</small>
      <h2 style={{
        color: "#21194b",
        fontSize: "28px",
        margin: "6px 0"
      }}>
        {formatRevenue(monthlyAverage)}
      </h2>
      <span style={{ color: "#89839e", fontSize: "12px" }}>
        {revenuePeriod === "Last 30 days"
  ? "Across 30 days"
  : revenuePeriod === "Last 8 months"
    ? "Across 8 months"
    : "Across 12 months"}
      </span>
    </div>
  </div>

  <div style={{
    display: "flex",
    alignItems: "center",
    gap: "7px",
    marginBottom: "15px"
  }}>
    <span style={{
      width: "9px",
      height: "9px",
      borderRadius: "50%",
      background: "var(--tenant-primary)"
    }} />
    <small style={{ color: "#77748c" }}>Monthly revenue · Demo data</small>
  </div>

  <div style={{
    height: "230px",
    display: "flex",
    alignItems: "stretch",
    gap: "8px",
    padding: "12px 4px 0",
    background: "repeating-linear-gradient(to bottom, transparent 0px, transparent 49px, #f0edf7 50px)",
    borderBottom: "1px solid #eeeaf8"
  }}>
    {revenueDatasets[revenuePeriod].map((item) => (
      <div key={item.month} style={{
        flex: 1,
        minWidth: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        alignItems: "center",
        gap: "8px"
      }}>
        <small style={{
          color: "#77718d",
          fontSize: "10px",
          fontWeight: "600"
        }}>
          {item.amount}
        </small>

        <div
          title={`${item.month}: ${item.amount}`}
          style={{
            width: "100%",
            maxWidth: "38px",
            height: `${item.value}%`,
            minHeight: "12px",
            background: "linear-gradient(180deg, color-mix(in srgb, var(--tenant-primary) 55%, white) 0%, var(--tenant-primary) 100%)",
            borderRadius: "7px 7px 2px 2px",
            boxShadow: "0 4px 10px color-mix(in srgb, var(--tenant-primary) 20%, transparent)",
            transition: "all 0.25s ease",
            cursor: "pointer"
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.filter = "brightness(1.12)";
            e.currentTarget.style.transform = "scaleX(1.08)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.filter = "brightness(1)";
            e.currentTarget.style.transform = "scaleX(1)";
          }}
        />

        <small style={{
          color: "#89839e",
          fontSize: "11px",
          paddingBottom: "8px"
        }}>
          {item.month}
        </small>
      </div>
    ))}
  </div>

  <div style={{
    marginTop: "17px",
    padding: "13px 15px",
    borderRadius: "10px",
    background: "#f7f4ff",
    color: "var(--tenant-primary)",
    fontSize: "12px",
    lineHeight: 1.6
  }}>
    ✨ Revenue performance is trending upward in this sample dashboard.
  </div>
</div>

          {/* Tenant Overview */}
<div style={{
  gridColumn: "2",
  gridRow: "1",
  background: "#ffffff",
  padding: "22px",
  borderRadius: "18px",
  border: "1px solid #eeeaf8",
  boxShadow: "0 5px 20px rgba(40,20,90,0.04)",
  minWidth: 0
}}>
  <div style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "10px"
  }}>
    <div>
      <h3 style={{ margin: 0, color: "#21194b", fontSize: "18px" }}>
        Tenant Overview
      </h3>
      <p style={{ color: "#89839e", fontSize: "12px", marginTop: "6px" }}>
        Workspace information
      </p>
    </div>

    <span style={{
      color: "#159b72",
      background: "#e7f8f1",
      padding: "7px 11px",
      borderRadius: "20px",
      fontSize: "11px",
      fontWeight: "bold"
    }}>
      ● Active
    </span>
  </div>

  <div style={{
    display: "flex",
    alignItems: "center",
    gap: "13px",
    padding: "19px 0",
    borderBottom: "1px solid #f0edf7"
  }}>
    <div style={{
      width: "52px",
      height: "52px",
      flexShrink: 0,
      borderRadius: "15px",
      background: "color-mix(in srgb, var(--tenant-primary) 15%, white)",
      color: "var(--tenant-primary)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "26px",
      fontWeight: "bold"
    }}>
      ◈
    </div>

    <div style={{ minWidth: 0 }}>
      <h3 style={{
        color: "#21194b",
        fontSize: "16px",
        margin: 0,
        overflowWrap: "anywhere"
      }}>
        {tenant?.name}
      </h3>
      <p style={{
        color: "#89839e",
        fontSize: "12px",
        marginTop: "5px"
      }}>
        {tenant?.description}
      </p>
    </div>
  </div>

  <div style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: "17px"
  }}>
    <span style={{ color: "#89839e", fontSize: "12px" }}>
      Subscription Plan
    </span>
    <strong style={{
      color: "var(--tenant-primary)",
      background: "#f1edff",
      padding: "6px 11px",
      borderRadius: "7px",
      fontSize: "11px",
      textTransform: "capitalize"
    }}>
      {tenant?.subscription?.plan || "Standard"}
    </strong>
  </div>

  <div style={{
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "12px",
    marginTop: "17px"
  }}>
    <div style={{
      background: "#faf9fd",
      padding: "14px",
      borderRadius: "11px"
    }}>
      <small style={{ color: "#89839e", fontSize: "11px" }}>
        TENANT USERS
      </small>
      <h3 style={{
        color: "#21194b",
        fontSize: "23px",
        margin: "8px 0 3px"
      }}>
        {userCount !== null ? userCount : "—"}
      </h3>
      <small style={{ color: "#159b72", fontSize: "10px" }}>
        ● Live MongoDB count
      </small>
    </div>

    <div style={{
      background: "#faf9fd",
      padding: "14px",
      borderRadius: "11px"
    }}>
      <small style={{ color: "#89839e", fontSize: "11px" }}>
        PERMISSIONS
      </small>
      <h3 style={{
        color: "#21194b",
        fontSize: "23px",
        margin: "8px 0 3px"
      }}>
        {user?.permissions?.length || 0}
      </h3>
      <small style={{ color: "#89839e", fontSize: "10px" }}>
        Granted to your role
      </small>
    </div>
  </div>

  <div style={{ marginTop: "19px" }}>
    <div style={{
      display: "flex",
      justifyContent: "space-between",
      marginBottom: "9px"
    }}>
      <strong style={{ color: "#51466f", fontSize: "12px" }}>
        User Capacity
      </strong>
      <span style={{   color: "var(--tenant-primary)", fontSize: "12px", fontWeight: "bold" }}>
        {userCount !== null ? userCount : "—"} / {maxUsers}
      </span>
    </div>

    <div style={{
      height: "8px",
      width: "100%",
      background: "#eeeaf8",
      borderRadius: "20px",
      overflow: "hidden"
    }}>
      <div style={{
        width: `${capacityRatio}%`,
        height: "100%",
        background: "var(--tenant-primary)",
        borderRadius: "20px"
      }} />
    </div>
  </div>

  <div style={{
    background: "#faf9fd",
    padding: "12px",
    borderRadius: "10px",
    marginTop: "17px"
  }}>
    <small style={{ color: "#89839e", fontSize: "10px" }}>
      WORKSPACE ID
    </small>
    <p style={{
      color: "#21194b",
      fontSize: "12px",
      fontWeight: "bold",
      margin: "6px 0 0",
      overflowWrap: "anywhere"
    }}>
      {tenant?.id}
    </p>
  </div>

  <button
    onClick={() => navigate("/tenants")}
    style={{
      width: "100%",
      marginTop: "18px",
      padding: "13px",
      border: "none",
      borderRadius: "10px",
      color: "white",
      background: "var(--tenant-primary)",
      cursor: "pointer",
      fontWeight: "bold",
      fontSize: "13px"
    }}
  >
    Manage Tenant →
  </button>
</div>
          {/* Quick Actions */}
<div style={{
  background: "#ffffff",
  padding: "24px",
  borderRadius: "18px",
  border: "1px solid #eeeaf8",
  boxShadow: "0 5px 20px rgba(40,20,90,0.04)",
  minWidth: 0
}}>
  <div style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  }}>
    <div>
      <h3 style={{
        color: "#21194b",
        margin: 0,
        fontSize: "18px"
      }}>
        Quick Actions
      </h3>
      <p style={{
        color: "#89839e",
        fontSize: "12px",
        marginTop: "6px",
        marginBottom: "20px"
      }}>
        Common workspace operations
      </p>
    </div>

    <span style={{
      background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
      color: "var(--tenant-primary)",
      padding: "7px 10px",
      borderRadius: "8px",
      fontSize: "11px",
      fontWeight: "bold"
    }}>
      SHORTCUTS
    </span>
  </div>

  <div style={{
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: "13px"
  }}>
    {[
      ["👤", "Add New User", "Invite team members", "/users", "color-mix(in srgb, var(--tenant-primary) 12%, white)", "var(--tenant-primary)"],
      ["📁", "Create Project", "Start a new project", "/projects", "#e8f7ef", "#159b72"],
      ["📊", "View Analytics", "Explore performance", "/analytics", "#e9f1ff", "#3478d4"],
      ["⚙️", "Platform Settings", "Manage preferences", "/settings", "#fff2df", "#d58a27"]
    ].map(([icon, label, description, path, color, accent]) => (
      <div
        key={label}
        onClick={() => navigate(path)}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-4px)";
          e.currentTarget.style.boxShadow = "0 8px 18px color-mix(in srgb, var(--tenant-primary) 18%, transparent)";
          e.currentTarget.style.borderColor = "var(--tenant-primary)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.boxShadow = "none";
          e.currentTarget.style.borderColor = "#f0edf7";
        }}
        style={{
          padding: "16px 12px",
          border: "1px solid #f0edf7",
          borderRadius: "14px",
          background: "#ffffff",
          cursor: "pointer",
          transition: "all 0.25s ease",
          minWidth: 0
        }}
      >
        <div style={{
          width: "42px",
          height: "42px",
          borderRadius: "12px",
          background: color,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "21px",
          marginBottom: "13px"
        }}>
          {icon}
        </div>

        <strong style={{
          color: "#29234e",
          fontSize: "12px",
          display: "block",
          lineHeight: 1.5
        }}>
          {label}
        </strong>

        <small style={{
          color: "#89839e",
          fontSize: "10px",
          display: "block",
          marginTop: "5px",
          lineHeight: 1.5
        }}>
          {description}
        </small>

        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: "13px"
        }}>
          <span style={{
            color: accent,
            fontSize: "11px",
            fontWeight: "bold"
          }}>
            Open
          </span>

          <span style={{
            color: accent,
            fontSize: "17px"
          }}>
            →
          </span>
        </div>
      </div>
    ))}
  </div>
</div>
{/* Top Projects */}
<div style={{
  gridColumn: "1 / -1",
  background: "#ffffff",
  padding: "24px",
  borderRadius: "18px",
  border: "1px solid #eeeaf8",
  boxShadow: "0 5px 20px rgba(40,20,90,0.04)",
  minWidth: 0
}}>
  <div style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "22px"
  }}>
    <div>
      <h3 style={{ margin: 0, color: "#21194b", fontSize: "18px" }}>
        Top Projects
      </h3>
      <p style={{ margin: "6px 0 0", color: "#89839e", fontSize: "12px" }}>
        Track progress across your workspace
      </p>
    </div>
    <span style={{
      color: "var(--tenant-primary)",
      background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
      padding: "8px 13px",
      borderRadius: "9px",
      fontSize: "11px",
      fontWeight: "600"
    }}>
      3 Active Projects
    </span>
  </div>

  {[
    {
      name: "Website Redesign",
      team: "Sarah Wilson · Alex Morgan",
      progress: 78,
      status: "In Progress",
      color: "var(--tenant-primary)"
    },
    {
      name: "Mobile App Development",
      team: "David Lee · Emily Carter",
      progress: 55,
      status: "In Progress",
      color: "#3987d8"
    },
    {
      name: "Customer Analytics",
      team: "Michael Brown · Olivia Smith",
      progress: 92,
      status: "Almost Done",
      color: "#159b72"
    }
  ].map((project) => (
    <div
      key={project.name}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "color-mix(in srgb, var(--tenant-primary) 5%, white)";
        e.currentTarget.style.transform = "translateX(4px)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "#ffffff";
        e.currentTarget.style.transform = "translateX(0)";
      }}
      style={{
        padding: "16px 12px",
        borderBottom: "1px solid #f0edf7",
        transition: "all 0.25s ease",
        borderRadius: "10px"
      }}
    >
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "10px"
      }}>
        <div>
          <strong style={{ color: "#29234e", fontSize: "13px" }}>
            {project.name}
          </strong>
          <p style={{
            color: "#9691a5",
            fontSize: "11px",
            margin: "5px 0"
          }}>
            {project.team}
          </p>
        </div>
        <span style={{
          color: project.color,
          background: `${project.color}15`,
          padding: "6px 10px",
          borderRadius: "20px",
          fontSize: "10px",
          fontWeight: "700"
        }}>
          {project.status}
        </span>
      </div>

      <div style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        marginTop: "9px"
      }}>
        <div style={{
          flex: 1,
          height: "7px",
          borderRadius: "10px",
          background: "#eeeaf6",
          overflow: "hidden"
        }}>
          <div style={{
            width: `${project.progress}%`,
            height: "100%",
            background: project.color,
            borderRadius: "10px"
          }} />
        </div>
        <strong style={{
          color: "#514b69",
          fontSize: "11px",
          minWidth: "35px"
        }}>
          {project.progress}%
        </strong>
      </div>
    </div>
  ))}
  <p style={{ color: "#a19bad", fontSize: "10px", margin: "14px 0 0" }}>
    * Illustrative project data.
  </p>
</div>
</div>
       {/* Recent Activity */}
<div style={{
  background: "#ffffff",
  padding: "24px",
  borderRadius: "18px",
  border: "1px solid #eeeaf8",
  boxShadow: "0 5px 20px rgba(40,20,90,0.04)",
  marginTop: "22px",
  width: "100%",
  overflowX: "auto"
}}>
  <div style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "20px"
  }}>
    <div>
      <h3 style={{
        color: "#21194b",
        margin: 0,
        fontSize: "19px"
      }}>
        Recent Activity
      </h3>
      <p style={{
        color: "#89839e",
        fontSize: "12px",
        margin: "6px 0 0"
      }}>
        Monitor the latest workspace activities
      </p>
    </div>

    <span style={{
      background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
      color: "var(--tenant-primary)",
      padding: "7px 12px",
      borderRadius: "20px",
      fontSize: "11px",
      fontWeight: "600"
    }}>
      ● Live Overview
    </span>
  </div>

  <table style={{
    width: "100%",
    minWidth: "620px",
    borderCollapse: "collapse",
    textAlign: "left"
  }}>
    <thead>
      <tr style={{
        background: "#f8f7fc",
        color: "#89839e",
        fontSize: "11px"
      }}>
        {["ACTIVITY", "USER", "DATE & TIME", "STATUS"].map((heading) => (
          <th key={heading} style={{
            padding: "14px 12px",
            fontWeight: "700",
            letterSpacing: "0.5px"
          }}>
            {heading}
          </th>
        ))}
      </tr>
    </thead>

    <tbody>
      {[
        {
          icon: "👤",
          activity: "New user registered",
          detail: "A new member joined the workspace",
          user: "Alex Morgan",
          initials: "AM",
          time: "Today, 10:42 AM",
          status: "Completed",
          color: "#e9f0ff",
          statusColor: "#159b72",
          statusBg: "#e7f8f1"
        },
        {
          icon: "📁",
          activity: "Project created",
          detail: "Website redesign project was added",
          user: "Sarah Wilson",
          initials: "SW",
          time: "Today, 09:25 AM",
          status: "Completed",
          color: "#e9f8ef",
          statusColor: "#159b72",
          statusBg: "#e7f8f1"
        },
        {
          icon: "🏢",
          activity: "Tenant settings updated",
          detail: "Workspace configuration was changed",
          user: "David Lee",
          initials: "DL",
          time: "Yesterday, 04:15 PM",
          status: "Updated",
          color: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
          statusColor: "var(--tenant-primary)",
          statusBg: "color-mix(in srgb, var(--tenant-primary) 12%, white)"
        },
        {
          icon: "📊",
          activity: "Analytics report generated",
          detail: "Monthly performance report is ready",
          user: "Emily Carter",
          initials: "EC",
          time: "Yesterday, 11:30 AM",
          status: "Ready",
          color: "#fff2df",
          statusColor: "#c47a16",
          statusBg: "#fff4e5"
        }
      ].map((item) => (
        <tr
  key={item.activity}
  onMouseEnter={(e) => {
    e.currentTarget.style.background = "color-mix(in srgb, var(--tenant-primary) 5%, white)";
    e.currentTarget.style.transform = "translateX(5px)";
    e.currentTarget.style.boxShadow = "0 4px 12px color-mix(in srgb, var(--tenant-primary) 12%, transparent)";
  }}
  onMouseLeave={(e) => {
    e.currentTarget.style.background = "#ffffff";
    e.currentTarget.style.transform = "translateX(0)";
    e.currentTarget.style.boxShadow = "none";
  }}
  style={{
    borderBottom: "1px solid #f0edf7",
    transition: "all 0.25s ease"
  }}
>
          <td style={{ padding: "15px 12px" }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "11px"
            }}>
              <div style={{
                width: "38px",
                height: "38px",
                borderRadius: "11px",
                background: item.color,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "17px",
                flexShrink: 0
              }}>
                {item.icon}
              </div>
              <div>
                <strong style={{
                  display: "block",
                  color: "#29234e",
                  fontSize: "12px"
                }}>
                  {item.activity}
                </strong>
                <small style={{
                  color: "#9691a5",
                  fontSize: "10px"
                }}>
                  {item.detail}
                </small>
              </div>
            </div>
          </td>

          <td style={{
            padding: "15px 12px",
            color: "#514b69",
            fontSize: "12px"
          }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "8px"
            }}>
              <span style={{
                width: "30px",
                height: "30px",
                borderRadius: "50%",
                background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",
                color: "var(--tenant-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "10px",
                fontWeight: "700"
              }}>
                {item.initials}
              </span>
              {item.user}
            </div>
          </td>

          <td style={{
            padding: "15px 12px",
            color: "#89839e",
            fontSize: "11px",
            whiteSpace: "nowrap"
          }}>
            {item.time}
          </td>

          <td style={{ padding: "15px 12px" }}>
            <span style={{
              background: item.statusBg,
              color: item.statusColor,
              padding: "6px 10px",
              borderRadius: "20px",
              fontSize: "10px",
              fontWeight: "700"
            }}>
              ● {item.status}
            </span>
          </td>
        </tr>
      ))}
    </tbody>
  </table>

  <p style={{
    color: "#a19bad",
    fontSize: "10px",
    margin: "16px 0 0"
  }}>
    * Illustrative sample activity — live backend integration is not connected yet.
  </p>
</div>
</div>
    </DashboardLayout>
  );
}

export default Dashboard;