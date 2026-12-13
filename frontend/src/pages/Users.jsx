import React, { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";

function Users() {
  const [users, setUsers] = useState([
    {
      id: "USR-001",
      name: "Rahul Sharma",
      email: "rahul@acme.com",
      role: "Admin",
      tenant: "ACME Technologies",
      status: "Active",
      color: "#6338d6"
    },
    {
      id: "USR-002",
      name: "Priya Reddy",
      email: "priya@globex.com",
      role: "Manager",
      tenant: "Globex Solutions",
      status: "Active",
      color: "#0891b2"
    },
    {
      id: "USR-003",
      name: "Arjun Kumar",
      email: "arjun@acme.com",
      role: "Developer",
      tenant: "ACME Technologies",
      status: "Active",
      color: "#d97706"
    },
    {
      id: "USR-004",
      name: "Sneha Patel",
      email: "sneha@innova.com",
      role: "Viewer",
      tenant: "Innova Systems",
      status: "Inactive",
      color: "#db2777"
    },
    {
      id: "USR-005",
      name: "Kiran Raju",
      email: "kiran@globex.com",
      role: "Developer",
      tenant: "Globex Solutions",
      status: "Active",
      color: "#059669"
    }
  ]);

  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);

  const [newUser, setNewUser] = useState({
    name: "",
    email: "",
    role: "Developer",
    tenant: "ACME Technologies",
    status: "Active"
  });

  const filteredUsers = users.filter((user) => {
    const search = searchTerm.toLowerCase();

    return (
      (user.name.toLowerCase().includes(search) ||
        user.email.toLowerCase().includes(search) ||
        user.id.toLowerCase().includes(search)) &&
      (roleFilter === "All" || user.role === roleFilter) &&
      (statusFilter === "All" || user.status === statusFilter)
    );
  });

  const activeUsers = users.filter(
    (user) => user.status === "Active"
  ).length;

  const inactiveUsers = users.length - activeUsers;

  const handleAddUser = (e) => {
    e.preventDefault();

    if (users.some(
      (user) => user.email.toLowerCase() === newUser.email.trim().toLowerCase()
    )) {
      alert("This email already exists.");
      return;
    }

    const user = {
      ...newUser,
      id: `USR-${String(users.length + 1).padStart(3, "0")}`,
      name: newUser.name.trim(),
      email: newUser.email.trim(),
      color: "#6338d6"
    };

    setUsers((current) => [...current, user]);

    setNewUser({
      name: "",
      email: "",
      role: "Developer",
      tenant: "ACME Technologies",
      status: "Active"
    });

    setShowAddForm(false);
    alert("User added successfully!");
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
              User Management
            </h1>
            <p style={{ color: "#827b91", marginTop: "8px" }}>
              Manage users, roles and workspace access.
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
            + Add New User
          </button>
        </div>

        {/* Statistics */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: "18px",
          marginBottom: "25px"
        }}>
          {[
            ["Total Users", users.length, "Registered accounts", "👥"],
            ["Active Users", activeUsers, "Currently active", "✓"],
            ["Inactive Users", inactiveUsers, "Disabled accounts", "⊘"],
            ["Administrators", users.filter((u) => u.role === "Admin").length, "Admin accounts", "🛡️"]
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

        {/* Add User Form */}
        {showAddForm && (
          <div style={{
            background: "white",
            padding: "25px",
            borderRadius: "16px",
            border: "1px solid #eeeaf8",
            marginBottom: "25px"
          }}>
            <h3 style={{ marginTop: 0 }}>Add New User</h3>

            <form onSubmit={handleAddUser}>
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "15px"
              }}>
                <input
                  placeholder="Full Name"
                  value={newUser.name}
                  onChange={(e) => setNewUser({
                    ...newUser,
                    name: e.target.value
                  })}
                  required
                  style={{
                    padding: "12px",
                    border: "1px solid #e4dcf8",
                    borderRadius: "8px"
                  }}
                />

                <input
                  type="email"
                  placeholder="Email Address"
                  value={newUser.email}
                  onChange={(e) => setNewUser({
                    ...newUser,
                    email: e.target.value
                  })}
                  required
                  style={{
                    padding: "12px",
                    border: "1px solid #e4dcf8",
                    borderRadius: "8px"
                  }}
                />

                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({
                    ...newUser,
                    role: e.target.value
                  })}
                  style={{
                    padding: "12px",
                    border: "1px solid #e4dcf8",
                    borderRadius: "8px"
                  }}
                >
                  <option>Admin</option>
                  <option>Manager</option>
                  <option>Developer</option>
                  <option>Viewer</option>
                </select>

                <select
                  value={newUser.tenant}
                  onChange={(e) => setNewUser({
                    ...newUser,
                    tenant: e.target.value
                  })}
                  style={{
                    padding: "12px",
                    border: "1px solid #e4dcf8",
                    borderRadius: "8px"
                  }}
                >
                  <option>ACME Technologies</option>
                  <option>Globex Solutions</option>
                  <option>Innova Systems</option>
                  <option>Vertex Digital</option>
                </select>

                <select
                  value={newUser.status}
                  onChange={(e) => setNewUser({
                    ...newUser,
                    status: e.target.value
                  })}
                  style={{
                    padding: "12px",
                    border: "1px solid #e4dcf8",
                    borderRadius: "8px"
                  }}
                >
                  <option>Active</option>
                  <option>Inactive</option>
                </select>
              </div>

              <div style={{
                display: "flex",
                gap: "12px",
                marginTop: "20px"
              }}>
                <button type="submit" style={{
                  background: "#6338d6",
                  color: "white",
                  border: "none",
                  padding: "11px 20px",
                  borderRadius: "8px",
                  cursor: "pointer"
                }}>
                  Save User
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

        {/* User Table */}
        <div style={{
          background: "white",
          borderRadius: "16px",
          padding: "22px",
          border: "1px solid #eeeaf8",
          boxShadow: "0 5px 18px rgba(40,20,90,0.04)",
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
              <h3 style={{ margin: 0 }}>All Users</h3>
              <p style={{ color: "#9992a8", fontSize: "13px" }}>
                Manage registered workspace members
              </p>
            </div>
            <span style={{
              background: "#f1ebff",
              color: "#6338d6",
              padding: "8px 13px",
              borderRadius: "8px",
              fontSize: "13px"
            }}>
              {filteredUsers.length} users found
            </span>
          </div>

          {/* Search and Filters */}
          <div style={{
            display: "flex",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "22px"
          }}>
            <input
              placeholder="🔍 Search name, email or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                flex: "1",
                minWidth: "200px",
                padding: "12px",
                border: "1px solid #e4dcf8",
                borderRadius: "9px"
              }}
            />

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              style={{
                padding: "12px",
                border: "1px solid #e4dcf8",
                borderRadius: "9px"
              }}
            >
              <option value="All">All Roles</option>
              <option>Admin</option>
              <option>Manager</option>
              <option>Developer</option>
              <option>Viewer</option>
            </select>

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
              <option>Active</option>
              <option>Inactive</option>
            </select>
          </div>

          <table style={{
            width: "100%",
            minWidth: "850px",
            borderCollapse: "collapse",
            textAlign: "left"
          }}>
            <thead>
              <tr style={{
                background: "#f8f6fd",
                color: "#827b91",
                fontSize: "12px"
              }}>
                {["USER", "USER ID", "ROLE", "TENANT", "STATUS", "ACTION"].map((heading) => (
                  <th key={heading} style={{ padding: "15px 12px" }}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredUsers.map((user) => (
                <tr key={user.id} style={{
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
                        borderRadius: "50%",
                        background: user.color,
                        color: "white",
                        display: "grid",
                        placeItems: "center",
                        fontWeight: "bold"
                      }}>
                        {user.name.charAt(0)}
                      </div>
                      <div>
                        <strong style={{ fontSize: "13px" }}>
                          {user.name}
                        </strong>
                        <div style={{
                          color: "#9992a8",
                          fontSize: "11px"
                        }}>
                          {user.email}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>
                    {user.id}
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>
                    {user.role}
                  </td>

                  <td style={{ padding: "16px 12px", fontSize: "13px" }}>
                    {user.tenant}
                  </td>

                  <td style={{ padding: "16px 12px" }}>
                    <span style={{
                      background: user.status === "Active" ? "#e8f8ef" : "#fff0ed",
                      color: user.status === "Active" ? "#16834a" : "#d14b38",
                      padding: "6px 10px",
                      borderRadius: "20px",
                      fontSize: "11px",
                      fontWeight: "bold"
                    }}>
                      {user.status}
                    </span>
                  </td>

                  <td style={{ padding: "16px 12px" }}>
                    <button
                      onClick={() => setSelectedUser(user)}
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

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan="6" style={{
                    padding: "30px",
                    textAlign: "center",
                    color: "#9992a8"
                  }}>
                    No users found. Try changing your search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* User Details Modal */}
        {selectedUser && (
          <div
            onClick={() => setSelectedUser(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(20,10,45,0.55)",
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
                maxWidth: "480px",
                borderRadius: "18px",
                padding: "26px"
              }}
            >
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center"
              }}>
                <h2 style={{ margin: 0 }}>User Details</h2>
                <button
                  onClick={() => setSelectedUser(null)}
                  style={{
                    border: "none",
                    background: "#f1ebff",
                    color: "#6338d6",
                    padding: "8px 12px",
                    borderRadius: "8px",
                    cursor: "pointer"
                  }}
                >
                  ✕
                </button>
              </div>

              <h3 style={{ marginTop: "25px" }}>
                {selectedUser.name}
              </h3>

              {[
                ["User ID", selectedUser.id],
                ["Email", selectedUser.email],
                ["Role", selectedUser.role],
                ["Tenant", selectedUser.tenant],
                ["Account Status", selectedUser.status]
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
                onClick={() => setSelectedUser(null)}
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

        <p style={{
          color: "#9992a8",
          fontSize: "12px",
          marginTop: "15px"
        }}>
          * User records shown here are sample demonstration data. New users are stored in React state and are not yet saved to a backend.
        </p>

      </div>
    </DashboardLayout>
  );
}

export default Users;