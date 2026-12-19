import React, { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";

function Analytics() {
  const [period, setPeriod] = useState("Last 8 months");

  const datasets = {
    "Last 30 days": {
      labels: ["1", "5", "10", "15", "20", "25", "30"],
      revenue: [120, 180, 150, 240, 210, 290, 350],
      users: [80, 100, 95, 130, 120, 155, 180],
    },
    "Last 8 months": {
      labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"],
      revenue: [2100, 2600, 2400, 3000, 2800, 3800, 3500, 4600],
      users: [120, 145, 160, 180, 205, 230, 260, 310],
    },
    "Last 12 months": {
      labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      revenue: [1800, 2000, 2200, 2500, 2800, 3000, 3300, 3500, 3800, 4100, 4400, 4800],
      users: [90, 105, 120, 135, 155, 180, 205, 230, 255, 280, 300, 340],
    },
  };

  const data = datasets[period];

  const totalRevenue = data.revenue.reduce((a, b) => a + b, 0);

  const formatMoney = (amount) =>
    "$" + amount.toLocaleString("en-US");

  const averageRevenue = Math.round(totalRevenue / data.revenue.length);

  const maxRevenue = Math.max(...data.revenue);
  const maxUsers = Math.max(...data.users);

  const cardStyle = {
    background: "white",
    padding: "22px",
    borderRadius: "16px",
    border: "1px solid #eeeaf8",
    boxShadow: "0 4px 16px rgba(40,20,90,0.04)",
    minWidth: 0,
  };

  const chartBar = (value, max, color) => ({
    height: `${Math.max((value / max) * 100, 4)}%`,
    width: "100%",
    background: color,
    borderRadius: "7px 7px 2px 2px",
    transition: "height 0.3s ease",
  });

  return (
    <DashboardLayout>
      <div style={{ width: "100%", color: "#21194b" }}>

        {/* Header */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "15px",
          marginBottom: "25px",
        }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "27px" }}>
              Analytics Overview
            </h1>
            <p style={{ color: "#817b91", margin: "7px 0 0" }}>
              Understand platform performance and business growth.
            </p>
          </div>

          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            style={{
              padding: "11px 15px",
              borderRadius: "9px",
              border: "1px solid #e5e0ef",
              background: "white",
              color: "#51476b",
              cursor: "pointer",
            }}
          >
            <option>Last 30 days</option>
            <option>Last 8 months</option>
            <option>Last 12 months</option>
          </select>
        </div>

        {/* KPI Cards */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
          gap: "17px",
          marginBottom: "23px",
        }}>
          {[
            { title: "Total Revenue", value: formatMoney(totalRevenue), change: "+12.8%", icon: "💰", color: "var(--tenant-primary)" },
            { title: "Total Users", value: "1,248", change: "+8.5%", icon: "👥", color: "#0d9488" },
            { title: "Active Tenants", value: "24", change: "+6.2%", icon: "🏢", color: "#2563eb" },
            { title: "Total Projects", value: "86", change: "+16.4%", icon: "📁", color: "#d97706" },
          ].map((item) => (
            <div key={item.title} style={{
              ...cardStyle,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}>
              <div>
                <p style={{ margin: 0, color: "#898397", fontSize: "13px" }}>
                  {item.title}
                </p>
                <h2 style={{ margin: "10px 0 7px", fontSize: "25px" }}>
                  {item.value}
                </h2>
                <span style={{ color: "#16a34a", fontSize: "12px", fontWeight: "bold" }}>
                  ↗ {item.change}
                </span>
              </div>
              <div style={{
                width: "46px",
                height: "46px",
                display: "grid",
                placeItems: "center",
                borderRadius: "13px",
                background: `${item.color}18`,
                fontSize: "22px",
              }}>
                {item.icon}
              </div>
            </div>
          ))}
        </div>

        {/* Revenue Chart */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,400px),1fr))",
          gap: "20px",
          marginBottom: "22px",
        }}>
          <div style={cardStyle}>
            <h3 style={{ margin: 0 }}>Revenue Performance</h3>
            <p style={{ color: "#898397", fontSize: "13px", marginTop: "7px" }}>
              Revenue trends for {period.toLowerCase()}
            </p>

            <div style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "10px",
              flexWrap: "wrap",
              margin: "20px 0",
            }}>
              <div>
                <span style={{ color: "#898397", fontSize: "12px" }}>Total Revenue</span>
                <h2 style={{ margin: "5px 0", fontSize: "25px" }}>
                  {formatMoney(totalRevenue)}
                </h2>
              </div>
              <div>
                <span style={{ color: "#898397", fontSize: "12px" }}>Average per period</span>
                <h3 style={{ margin: "7px 0" }}>
                  {formatMoney(averageRevenue)}
                </h3>
              </div>
            </div>

            <div style={{
              height: "230px",
              display: "flex",
              alignItems: "flex-end",
              gap: "10px",
              borderBottom: "1px solid #eeeaf5",
              padding: "10px 3px 0",
            }}>
              {data.revenue.map((value, index) => (
                <div key={index} style={{
                  flex: 1,
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: "8px",
                  minWidth: 0,
                }}>
                  <span style={{
                    fontSize: "10px",
                    color: "#817b91",
                    whiteSpace: "nowrap",
                  }}>
                    {value >= 1000 ? `$${(value / 1000).toFixed(1)}k` : `$${value}`}
                  </span>
                  <div style={{
                    ...chartBar(value, maxRevenue, "var(--tenant-primary)"),
                    maxWidth: "45px",
                    minHeight: "5px",
                  }} />
                  <span style={{ fontSize: "11px", color: "#817b91" }}>
                    {data.labels[index]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* User Growth */}
          <div style={cardStyle}>
            <h3 style={{ margin: 0 }}>User Growth</h3>
            <p style={{ color: "#898397", fontSize: "13px", marginTop: "7px" }}>
              Workspace user growth over time
            </p>

            <div style={{
              marginTop: "25px",
              display: "flex",
              alignItems: "flex-end",
              gap: "10px",
              height: "230px",
              borderBottom: "1px solid #eeeaf5",
              padding: "10px 3px 0",
            }}>
              {data.users.map((value, index) => (
                <div key={index} style={{
                  flex: 1,
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: "8px",
                  minWidth: 0,
                }}>
                  <span style={{ fontSize: "10px", color: "#817b91" }}>
                    {value}
                  </span>
                  <div style={{
                    ...chartBar(value, maxUsers, "linear-gradient(180deg,#39bcae,#0d9488)"),
                    maxWidth: "45px",
                    minHeight: "5px",
                  }} />
                  <span style={{ fontSize: "11px", color: "#817b91" }}>
                    {data.labels[index]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Performance Summary */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))",
          gap: "20px",
        }}>
          <div style={cardStyle}>
            <h3 style={{ marginTop: 0 }}>Tenant Distribution</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Sample tenant subscription breakdown
            </p>

            {[
              { name: "Enterprise", count: 10, percent: 42, color: "var(--tenant-primary)" },
              { name: "Professional", count: 9, percent: 38, color: "#0d9488" },
              { name: "Starter", count: 5, percent: 20, color: "#e59a25" },
            ].map((item) => (
              <div key={item.name} style={{ marginTop: "20px" }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "13px",
                  marginBottom: "8px",
                }}>
                  <strong>{item.name}</strong>
                  <span style={{ color: "#898397" }}>{item.count} tenants · {item.percent}%</span>
                </div>
                <div style={{
                  height: "9px",
                  background: "#f0edf6",
                  borderRadius: "10px",
                }}>
                  <div style={{
                    width: `${item.percent}%`,
                    height: "100%",
                    background: item.color,
                    borderRadius: "10px",
                  }} />
                </div>
              </div>
            ))}
          </div>

          <div style={cardStyle}>
            <h3 style={{ marginTop: 0 }}>Platform Performance</h3>
            <p style={{ color: "#898397", fontSize: "13px" }}>
              Example operational indicators
            </p>

            {[
              { name: "Server Uptime", value: "99.9%", width: "99.9%", color: "#16a34a" },
              { name: "User Engagement", value: "86%", width: "86%", color: "var(--tenant-primary)" },
              { name: "Project Completion", value: "74%", width: "74%", color: "#2563eb" },
              { name: "Storage Utilization", value: "62%", width: "62%", color: "#d97706" },
            ].map((item) => (
              <div key={item.name} style={{ marginTop: "20px" }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "13px",
                  marginBottom: "8px",
                }}>
                  <strong>{item.name}</strong>
                  <span>{item.value}</span>
                </div>
                <div style={{
                  height: "9px",
                  background: "#f0edf6",
                  borderRadius: "10px",
                }}>
                  <div style={{
                    width: item.width,
                    height: "100%",
                    background: item.color,
                    borderRadius: "10px",
                  }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <p style={{
          color: "#9992a6",
          fontSize: "12px",
          marginTop: "20px",
        }}>
          Analytics figures are sample demonstration data, not live backend metrics.
        </p>
      </div>
    </DashboardLayout>
  );
}

export default Analytics;