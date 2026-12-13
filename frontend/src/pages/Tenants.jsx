import React, { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";

function Tenants() {
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [planFilter, setPlanFilter] = useState("All");
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTenant, setNewTenant] = useState({
    name: "",
    id: "",
    plan: "Starter",
    users: 0,
    projects: 0,
    status: "Active",
    color: "#6338d6"
  });

  const [tenants, setTenants] = useState([
    {
      name: "ACME Technologies",
      id: "TEN-001",
      plan: "Enterprise",
      users: 248,
      projects: 18,
      expiryDate: "2027-06-30",
      capacity: 300,
      billingCycle: "Annual",
      status: "Active",
      color: "#6338d6",
    },
    {
      name: "Globex Solutions",
      id: "TEN-002",
      plan: "Professional",
      users: 186,
      projects: 12,
      expiryDate: "2027-03-15",
      capacity: 250,
      billingCycle: "Annual",
      status: "Active",
      color: "#0891b2",
    },
    {
      name: "Innova Systems",
      id: "TEN-003",
      plan: "Starter",
      users: 74,
      projects: 8,
      expiryDate: "2027-01-20",
      capacity: 100,
      billingCycle: "Monthly",
      status: "Active",
      color: "#d97706",
    },
    {
      name: "Vertex Digital",
      id: "TEN-004",
      plan: "Professional",
      users: 132,
      projects: 15,
      expiryDate: "2027-02-28",
      capacity: 200,
      billingCycle: "Annual",
      status: "Inactive",
      color: "#db2777",
    },
  ]);

  const filteredTenants = tenants.filter((tenant) => {
    const matchesSearch =
      tenant.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      tenant.id.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus =
      statusFilter === "All" || tenant.status === statusFilter;

    const matchesPlan =
      planFilter === "All" || tenant.plan === planFilter;

    return matchesSearch && matchesStatus && matchesPlan;
  });
  const handleAddTenant = (e) => {
    e.preventDefault();

    if (!newTenant.name.trim()) {
      alert("Please enter a company name.");
      return;
    }

    if (!newTenant.id.trim()) {
      alert("Please enter a Tenant ID.");
      return;
    }

    if (tenants.some(
      (tenant) => tenant.id.toLowerCase() === newTenant.id.trim().toLowerCase()
    )) {
      alert("This Tenant ID already exists.");
      return;
    }

    setTenants((currentTenants) => [
      ...currentTenants,
      {
        ...newTenant,
        name: newTenant.name.trim(),
        id: newTenant.id.trim(),
        users: Number(newTenant.users),
        projects: Number(newTenant.projects)
      }
    ]);

    setNewTenant({
      name: "",
      id: "",
      plan: "Starter",
      users: 0,
      projects: 0,
      status: "Active",
      color: "#6338d6"
    });

    setShowAddForm(false);
    alert("Tenant added successfully!");
  };

  return (
    <DashboardLayout>
      <div style={{ width: "100%", color: "#21194b" }}>

        {/* Page Header */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "15px",
          marginBottom: "25px"
        }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "27px" }}>
              Tenant Management
            </h1>
            <p style={{ color: "#827b91", marginTop: "8px" }}>
              Manage and monitor all company workspaces.
            </p>
          </div>

          <button
            onClick={() => setShowAddForm(true)}
            style={{
              background: "linear-gradient(135deg, #7546e8, #5125bd)",
              color: "white",
              border: "none",
              padding: "12px 20px",
              borderRadius: "10px",
              fontWeight: "bold",
              cursor: "pointer"
            }}
          >
            + Add New Tenant
          </button>
        </div>

        {/* Summary Cards */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: "18px",
          marginBottom: "25px"
        }}>
          {[
            ["Total Tenants", "24", "Registered workspaces", "🏢"],
            ["Active Tenants", "21", "Currently active", "✓"],
            ["Total Users", "1,248", "Across all tenants", "👥"],
            ["Total Projects", "86", "Across all workspaces", "📁"]
          ].map((item, index) => (
            <div key={index} style={{
              background: "white",
              padding: "21px",
              borderRadius: "16px",
              border: "1px solid #eeeaf8",
              boxShadow: "0 5px 18px rgba(40,20,90,0.04)"
            }}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center"
              }}>
                <span style={{ color: "#827b91", fontSize: "14px" }}>
                  {item[0]}
                </span>
                <span style={{
                  background: "#f1ebff",
                  padding: "9px",
                  borderRadius: "10px"
                }}>
                  {item[3]}
                </span>
              </div>
              <h2 style={{ margin: "14px 0 5px", fontSize: "28px" }}>
                {item[1]}
              </h2>
              <span style={{ color: "#9992a8", fontSize: "12px" }}>
                {item[2]}
              </span>
            </div>
          ))}
        </div>
        {/* Add Tenant Form */}
        {showAddForm && (
          <div style={{
            background: "white",
            padding: "25px",
            borderRadius: "16px",
            border: "1px solid #eeeaf8",
            marginBottom: "25px",
            boxShadow: "0 5px 18px rgba(40,20,90,0.05)"
          }}>
            <h3 style={{ marginTop: 0 }}>Add New Tenant</h3>

            <form onSubmit={handleAddTenant}>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "16px"
              }}>
                <input
                  placeholder="Company Name"
                  value={newTenant.name}
                  onChange={(e) => setNewTenant({
                    ...newTenant,
                    name: e.target.value
                  })}
                  required
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <input
                  placeholder="Tenant ID (e.g. TEN-005)"
                  value={newTenant.id}
                  onChange={(e) => setNewTenant({
                    ...newTenant,
                    id: e.target.value
                  })}
                  required
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <select
                  value={newTenant.plan}
                  onChange={(e) => setNewTenant({
                    ...newTenant,
                    plan: e.target.value
                  })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                >
                  <option>Starter</option>
                  <option>Professional</option>
                  <option>Enterprise</option>
                </select>

                <input
                  type="number"
                  min="0"
                  placeholder="Number of Users"
                  value={newTenant.users}
                  onChange={(e) => setNewTenant({
                    ...newTenant,
                    users: e.target.value
                  })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <input
                  type="number"
                  min="0"
                  placeholder="Number of Projects"
                  value={newTenant.projects}
                  onChange={(e) => setNewTenant({
                    ...newTenant,
                    projects: e.target.value
                  })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                />

                <select
                  value={newTenant.status}
                  onChange={(e) => setNewTenant({
                    ...newTenant,
                    status: e.target.value
                  })}
                  style={{ padding: "12px", border: "1px solid #e4dcf8", borderRadius: "8px" }}
                >
                  <option>Active</option>
                  <option>Inactive</option>
                </select>
              </div>

              <div style={{ display: "flex", gap: "12px", marginTop: "20px" }}>
                <button type="submit" style={{
                  background: "#6338d6",
                  color: "white",
                  border: "none",
                  padding: "11px 20px",
                  borderRadius: "8px",
                  cursor: "pointer"
                }}>
                  Save Tenant
                </button>

                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  style={{
                    background: "#f1ebff",
                    color: "#6338d6",
                    border: "none",
                    padding: "11px 20px",
                    borderRadius: "8px",
                    cursor: "pointer"
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
        {/* Tenant Table */}
        <div style={{
          background: "white",
          borderRadius: "16px",
          padding: "22px",
          border: "1px solid #eeeaf8",
          boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
          overflowX: "auto"
        }}>
          {/* Search and Filters */}
          <div style={{
            display: "flex",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "22px"
          }}>
            <input
              type="text"
              placeholder="🔍 Search by tenant name or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                flex: "1",
                minWidth: "200px",
                padding: "12px",
                border: "1px solid #e4dcf8",
                borderRadius: "9px",
                outline: "none"
              }}
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                padding: "12px",
                border: "1px solid #e4dcf8",
                borderRadius: "9px"
              }}
            >
              <option value="All">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>

            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              style={{
                padding: "12px",
                border: "1px solid #e4dcf8",
                borderRadius: "9px"
              }}
            >
              <option value="All">All Plans</option>
              <option value="Enterprise">Enterprise</option>
              <option value="Professional">Professional</option>
              <option value="Starter">Starter</option>
            </select>
          </div>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "20px"
          }}>
            <div>
              <h3 style={{ margin: 0 }}>All Tenants</h3>
              <p style={{ color: "#9992a8", fontSize: "13px" }}>
                Overview of registered company workspaces
              </p>
            </div>
            <span style={{
              background: "#f1ebff",
              color: "#6338d6",
              padding: "8px 13px",
              borderRadius: "8px",
              fontSize: "13px"
            }}>
              {tenants.length} sample records
            </span>
          </div>

          <table style={{
            width: "100%",
            minWidth: "700px",
            borderCollapse: "collapse",
            textAlign: "left"
          }}>
            <thead>
              <tr style={{
                background: "#f8f6fd",
                color: "#827b91",
                fontSize: "12px"
              }}>
                {["TENANT", "TENANT ID", "PLAN", "USERS", "PROJECTS", "STATUS", "ACTION"].map((heading) => (
                  <th key={heading} style={{
                    padding: "15px 12px",
                    fontWeight: "600"
                  }}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredTenants.map((tenant) => (
                <tr key={tenant.id} style={{
                  borderBottom: "1px solid #f0edf5"
                }}>
                  <td style={{ padding: "16px 12px" }}>
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px"
                    }}>
                      <div style={{
                        width: "37px",
                        height: "37px",
                        borderRadius: "10px",
                        background: tenant.color,
                        color: "white",
                        display: "grid",
                        placeItems: "center",
                        fontWeight: "bold"
                      }}>
                        {tenant.name.charAt(0)}
                      </div>
                      <strong style={{ fontSize: "13px" }}>
                        {tenant.name}
                      </strong>
                    </div>
                  </td>

                  <td style={{ padding: "16px 12px", color: "#827b91", fontSize: "13px" }}>
                    {tenant.id}
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>
                    {tenant.plan}
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>
                    {tenant.users}
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>
                    {tenant.projects}
                  </td>

                  <td style={{ padding: "16px 12px" }}>
                    <span style={{
                      background: tenant.status === "Active" ? "#e8f8ef" : "#fff0ed",
                      color: tenant.status === "Active" ? "#16834a" : "#d14b38",
                      padding: "6px 10px",
                      borderRadius: "20px",
                      fontSize: "11px",
                      fontWeight: "bold"
                    }}>
                      {tenant.status}
                    </span>
                  </td>

                  <td style={{ padding: "16px 12px" }}>
                    <button
                      onClick={() => setSelectedTenant(tenant)}
                      style={{
                        border: "1px solid #e4dcf8",
                        background: "white",
                        color: "#6338d6",
                        padding: "7px 12px",
                        borderRadius: "7px",
                        cursor: "pointer"
                      }}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p style={{
          color: "#9992a8",
          fontSize: "12px",
          marginTop: "15px"
        }}>
          * The tenant records and statistics shown here are sample demonstration data.
        </p>
        {/* Tenant Details Modal */}
        {selectedTenant && (
          <div
            onClick={() => setSelectedTenant(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(20, 10, 45, 0.55)",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              padding: "20px",
              zIndex: 2000
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "white",
                width: "100%",
                maxWidth: "520px",
                borderRadius: "18px",
                padding: "26px",
                boxShadow: "0 20px 60px rgba(0,0,0,0.2)"
              }}
            >
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center"
              }}>
                <h2 style={{ margin: 0 }}>Tenant Details</h2>
                <button
                  onClick={() => setSelectedTenant(null)}
                  style={{
                    border: "none",
                    background: "#f1ebff",
                    color: "#6338d6",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    cursor: "pointer"
                  }}
                >
                  ✕
                </button>
              </div>

              <div style={{
                display: "flex",
                alignItems: "center",
                gap: "14px",
                margin: "25px 0"
              }}>
                <div style={{
                  background: selectedTenant.color,
                  color: "white",
                  width: "55px",
                  height: "55px",
                  borderRadius: "14px",
                  display: "grid",
                  placeItems: "center",
                  fontSize: "22px",
                  fontWeight: "bold"
                }}>
                  {selectedTenant.name.charAt(0)}
                </div>
                <div>
                  <h3 style={{ margin: 0 }}>{selectedTenant.name}</h3>
                  <p style={{ color: "#827b91", margin: "6px 0" }}>
                    {selectedTenant.id}
                  </p>
                </div>
              </div>

              {[
                ["Subscription Plan", selectedTenant.plan],
                ["Expiry Date", selectedTenant.expiryDate || "Not set"],
                ["Maximum User Limit", selectedTenant.capacity || 300],
                ["Billing Cycle", selectedTenant.billingCycle || "Not set"],
                ["Total Users", selectedTenant.users],
                ["Total Projects", selectedTenant.projects],
                ["Account Status", selectedTenant.status],
                ["User Capacity", `${selectedTenant.users} / ${selectedTenant.capacity || 300}`],
                ["Workspace Type", "Multi-Tenant B2B SaaS"]
              ].map(([label, value]) => (
                <div key={label} style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "14px 0",
                  borderBottom: "1px solid #f0edf5"
                }}>
                  <span style={{ color: "#827b91", fontSize: "14px" }}>
                    {label}
                  </span>
                  <strong style={{ fontSize: "14px" }}>
                    {value}
                  </strong>
                </div>
              ))}

              <button
                onClick={() => setSelectedTenant(null)}
                style={{
                  width: "100%",
                  marginTop: "22px",
                  padding: "12px",
                  border: "none",
                  borderRadius: "10px",
                  background: "#6338d6",
                  color: "white",
                  fontWeight: "bold",
                  cursor: "pointer"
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

export default Tenants;