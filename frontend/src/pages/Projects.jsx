import React, { useState } from "react";
import DashboardLayout from "../components/DashboardLayout";

function Projects() {
  const [projects, setProjects] = useState([
    {
      id: "PRJ-001",
      name: "TenantOS Platform",
      tenant: "ACME Technologies",
      manager: "Rahul Sharma",
      status: "In Progress",
      progress: 78,
      startDate: "2026-10-01",
      dueDate: "2027-01-15",
      budget: "$12,000",
      color: "#6338d6",
    },
    {
      id: "PRJ-002",
      name: "Cloud Migration",
      tenant: "Globex Solutions",
      manager: "Priya Reddy",
      status: "In Progress",
      progress: 55,
      startDate: "2026-09-15",
      dueDate: "2027-02-20",
      budget: "$18,500",
      color: "#0d9488",
    },
    {
      id: "PRJ-003",
      name: "Analytics Dashboard",
      tenant: "Innova Systems",
      manager: "Arjun Kumar",
      status: "Completed",
      progress: 100,
      startDate: "2026-07-01",
      dueDate: "2026-11-30",
      budget: "$8,000",
      color: "#2563eb",
    },
    {
      id: "PRJ-004",
      name: "Mobile Application",
      tenant: "Vertex Digital",
      manager: "Sneha Patel",
      status: "On Hold",
      progress: 30,
      startDate: "2026-11-01",
      dueDate: "2027-03-10",
      budget: "$15,000",
      color: "#e59a25",
    },
  ]);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedProject, setSelectedProject] = useState(null);

  const [newProject, setNewProject] = useState({
    name: "",
    tenant: "ACME Technologies",
    manager: "",
    status: "Planning",
    progress: 0,
    dueDate: "",
    budget: "",
  });

  const filteredProjects = projects.filter((project) => {
    const search = searchTerm.toLowerCase();

    const matchesSearch =
      project.name.toLowerCase().includes(search) ||
      project.id.toLowerCase().includes(search) ||
      project.tenant.toLowerCase().includes(search);

    const matchesStatus =
      statusFilter === "All" || project.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const activeProjects = projects.filter(
    (project) => project.status === "In Progress"
  ).length;

  const completedProjects = projects.filter(
    (project) => project.status === "Completed"
  ).length;

  const handleAddProject = (e) => {
    e.preventDefault();

    const project = {
      ...newProject,
      id: `PRJ-${String(Date.now()).slice(-6)}`,
      startDate: new Date().toISOString().slice(0, 10),
      color: "var(--tenant-primary)",
    };

    setProjects((current) => [...current, project]);
    setNewProject({
      name: "",
      tenant: "ACME Technologies",
      manager: "",
      status: "Planning",
      progress: 0,
      dueDate: "",
      budget: "",
    });
    setShowAddForm(false);
    alert("Project added successfully!");
  };

  const statusStyle = (status) => {
    const styles = {
     "In Progress": { background: "color-mix(in srgb, var(--tenant-primary) 12%, white)", color: "var(--tenant-primary)"},
      Completed: { background: "#dcfce7", color: "#15803d" },
      "On Hold": { background: "#fef3c7", color: "#b45309" },
      Planning: { background: "#dbeafe", color: "#1d4ed8" },
    };

    return styles[status] || styles.Planning;
  };

  const cardStyle = {
    background: "white",
    padding: "22px",
    borderRadius: "16px",
    border: "1px solid #eeeaf8",
    boxShadow: "0 4px 16px rgba(40,20,90,0.04)",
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
              Project Management
            </h1>
            <p style={{ color: "#817b91", margin: "7px 0 0" }}>
              Manage projects, track progress and monitor deadlines.
            </p>
          </div>

          <button
            onClick={() => setShowAddForm(!showAddForm)}
            style={{
              background: "linear-gradient(135deg,#7547e8,#5630c5)",
              color: "white",
              border: "none",
              borderRadius: "10px",
              padding: "12px 19px",
              fontWeight: "bold",
              cursor: "pointer"
            }}
          >
            + Create Project
          </button>
        </div>

        {/* Statistics */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
          gap: "17px",
          marginBottom: "24px"
        }}>
          {[
            {
              title: "Total Projects",
              value: projects.length,
              icon: "📁",
              color: "var(--tenant-primary)"
            },
            {
              title: "In Progress",
              value: activeProjects,
              icon: "⚡",
              color: "#2563eb"
            },
            {
              title: "Completed",
              value: completedProjects,
              icon: "✓",
              color: "#16a34a"
            },
            {
              title: "On Hold",
              value: projects.filter(p => p.status === "On Hold").length,
              icon: "⏸",
              color: "#d97706"
            }
          ].map((item) => (
            <div key={item.title} style={{
              ...cardStyle,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}>
              <div>
                <p style={{
                  color: "#898397",
                  margin: 0,
                  fontSize: "13px"
                }}>
                  {item.title}
                </p>
                <h2 style={{
                  margin: "10px 0 0",
                  fontSize: "27px"
                }}>
                  {item.value}
                </h2>
              </div>
              <div style={{
                width: "46px",
                height: "46px",
                borderRadius: "13px",
                display: "grid",
                placeItems: "center",
                background: `${item.color}18`,
                color: item.color,
                fontSize: "23px"
              }}>
                {item.icon}
              </div>
            </div>
          ))}
        </div>

        {/* Add Project Form */}
        {showAddForm && (
          <form onSubmit={handleAddProject} style={{
            ...cardStyle,
            marginBottom: "22px"
          }}>
            <h3 style={{ marginTop: 0 }}>Create New Project</h3>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
              gap: "15px"
            }}>
              {[
                { label: "Project Name", key: "name", placeholder: "Enter project name" },
                { label: "Project Manager", key: "manager", placeholder: "Enter manager name" },
                { label: "Budget", key: "budget", placeholder: "Example: $10,000" }
              ].map((field) => (
                <label key={field.key} style={{ fontSize: "13px", fontWeight: "bold" }}>
                  {field.label}
                  <input
                    required
                    value={newProject[field.key]}
                    placeholder={field.placeholder}
                    onChange={(e) => setNewProject({
                      ...newProject,
                      [field.key]: e.target.value
                    })}
                    style={{
                      width: "100%",
                      padding: "12px",
                      marginTop: "8px",
                      border: "1px solid #e4dfef",
                      borderRadius: "9px",
                      boxSizing: "border-box"
                    }}
                  />
                </label>
              ))}

              <label style={{ fontSize: "13px", fontWeight: "bold" }}>
                Tenant
                <select
                  value={newProject.tenant}
                  onChange={(e) => setNewProject({
                    ...newProject,
                    tenant: e.target.value
                  })}
                  style={{
                    width: "100%",
                    padding: "12px",
                    marginTop: "8px",
                    border: "1px solid #e4dfef",
                    borderRadius: "9px"
                  }}
                >
                  <option>ACME Technologies</option>
                  <option>Globex Solutions</option>
                  <option>Innova Systems</option>
                  <option>Vertex Digital</option>
                </select>
              </label>

              <label style={{ fontSize: "13px", fontWeight: "bold" }}>
                Status
                <select
                  value={newProject.status}
                  onChange={(e) => setNewProject({
                    ...newProject,
                    status: e.target.value
                  })}
                  style={{
                    width: "100%",
                    padding: "12px",
                    marginTop: "8px",
                    border: "1px solid #e4dfef",
                    borderRadius: "9px"
                  }}
                >
                  <option>Planning</option>
                  <option>In Progress</option>
                  <option>Completed</option>
                  <option>On Hold</option>
                </select>
              </label>

              <label style={{ fontSize: "13px", fontWeight: "bold" }}>
                Due Date
                <input
                  type="date"
                  required
                  value={newProject.dueDate}
                  onChange={(e) => setNewProject({
                    ...newProject,
                    dueDate: e.target.value
                  })}
                  style={{
                    width: "100%",
                    padding: "12px",
                    marginTop: "8px",
                    border: "1px solid #e4dfef",
                    borderRadius: "9px",
                    boxSizing: "border-box"
                  }}
                />
              </label>
            </div>

            <div style={{
              display: "flex",
              gap: "10px",
              marginTop: "20px"
            }}>
              <button type="submit" style={{
                background: "var(--tenant-primary)",
                color: "white",
                border: "none",
                padding: "11px 20px",
                borderRadius: "8px",
                cursor: "pointer"
              }}>
                Save Project
              </button>

              <button type="button"
                onClick={() => setShowAddForm(false)}
                style={{
                  background: "#f1eff7",
                  color: "#51476b",
                  border: "none",
                  padding: "11px 20px",
                  borderRadius: "8px",
                  cursor: "pointer"
                }}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Project List */}
        <div style={cardStyle}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "14px",
            marginBottom: "20px"
          }}>
            <div>
              <h3 style={{ margin: 0 }}>All Projects</h3>
              <p style={{
                color: "#8b8499",
                fontSize: "13px",
                margin: "6px 0 0"
              }}>
                Track and manage your workspace projects.
              </p>
            </div>

            <div style={{
              display: "flex",
              gap: "10px",
              flexWrap: "wrap"
            }}>
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search projects..."
                style={{
                  padding: "11px",
                  border: "1px solid #e5e0ef",
                  borderRadius: "9px",
                  minWidth: "180px"
                }}
              />

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  padding: "11px",
                  border: "1px solid #e5e0ef",
                  borderRadius: "9px"
                }}
              >
                <option>All</option>
                <option>Planning</option>
                <option>In Progress</option>
                <option>Completed</option>
                <option>On Hold</option>
              </select>
            </div>
          </div>

          <div style={{ width: "100%", overflowX: "auto" }}>
            <table style={{
              width: "100%",
              minWidth: "850px",
              borderCollapse: "collapse",
              textAlign: "left"
            }}>
              <thead>
                <tr style={{
                  background: "#f8f6fc",
                  color: "#777087",
                  fontSize: "12px"
                }}>
                  {["PROJECT", "TENANT", "MANAGER", "PROGRESS", "STATUS", "ACTION"].map((heading) => (
                    <th key={heading} style={{
                      padding: "15px 12px"
                    }}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filteredProjects.map((project) => (
                  <tr key={project.id} style={{
                    borderBottom: "1px solid #f0edf5"
                  }}>
                    <td style={{ padding: "16px 12px" }}>
                      <strong>{project.name}</strong>
                      <div style={{
                        color: "#9992a6",
                        fontSize: "12px",
                        marginTop: "5px"
                      }}>
                        {project.id}
                      </div>
                    </td>

                    <td style={{
                      padding: "16px 12px",
                      fontSize: "13px"
                    }}>
                      {project.tenant}
                    </td>

                    <td style={{
                      padding: "16px 12px",
                      fontSize: "13px"
                    }}>
                      {project.manager}
                    </td>

                    <td style={{
                      padding: "16px 12px",
                      minWidth: "145px"
                    }}>
                      <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "12px",
                        marginBottom: "7px"
                      }}>
                        <strong>{project.progress}%</strong>
                      </div>
                      <div style={{
                        height: "7px",
                        background: "#eeeaf5",
                        borderRadius: "10px"
                      }}>
                        <div style={{
                          width: `${project.progress}%`,
                          height: "100%",
                          background: "var(--tenant-primary)",
                          borderRadius: "10px"
                        }} />
                      </div>
                    </td>

                    <td style={{ padding: "16px 12px" }}>
                      <span style={{
                        ...statusStyle(project.status),
                        padding: "6px 10px",
                        borderRadius: "20px",
                        fontSize: "11px",
                        fontWeight: "bold",
                        whiteSpace: "nowrap"
                      }}>
                        {project.status}
                      </span>
                    </td>

                    <td style={{ padding: "16px 12px" }}>
                      <button
                        onClick={() => setSelectedProject(project)}
                        style={{
                          background: "color-mix(in srgb, var(--tenant-primary) 12%, white)",color: "var(--tenant-primary)",
                          border: "none",
                          padding: "8px 13px",
                          borderRadius: "7px",
                          cursor: "pointer",
                          fontWeight: "bold"
                        }}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredProjects.length === 0 && (
                  <tr>
                    <td colSpan="6" style={{
                      textAlign: "center",
                      padding: "30px",
                      color: "#8b8499"
                    }}>
                      No projects found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Project Details */}
        {selectedProject && (
          <div
            onClick={() => setSelectedProject(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(20,12,45,0.55)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              zIndex: 2000
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "white",
                width: "100%",
                maxWidth: "470px",
                borderRadius: "18px",
                padding: "25px",
                boxShadow: "0 20px 60px rgba(0,0,0,0.2)"
              }}
            >
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center"
              }}>
                <h2 style={{ margin: 0 }}>Project Details</h2>
                <button
                  onClick={() => setSelectedProject(null)}
                  style={{
                    border: "none",
                    background: "#f1eff7",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    cursor: "pointer"
                  }}
                >
                  ✕
                </button>
              </div>

              <h3 style={{ color: "var(--tenant-primary)",marginBottom: "5px" }}>
                {selectedProject.name}
              </h3>

              {[
                ["Project ID", selectedProject.id],
                ["Tenant", selectedProject.tenant],
                ["Manager", selectedProject.manager],
                ["Status", selectedProject.status],
                ["Progress", `${selectedProject.progress}%`],
                ["Start Date", selectedProject.startDate],
                ["Due Date", selectedProject.dueDate],
                ["Budget", selectedProject.budget]
              ].map(([label, value]) => (
                <div key={label} style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "15px",
                  padding: "12px 0",
                  borderBottom: "1px solid #f0edf5",
                  fontSize: "13px"
                }}>
                  <span style={{ color: "#898397" }}>{label}</span>
                  <strong style={{ textAlign: "right" }}>{value}</strong>
                </div>
              ))}

              <button
                onClick={() => setSelectedProject(null)}
                style={{
                  width: "100%",
                  marginTop: "20px",
                  background: "var(--tenant-primary)",
                  color: "white",
                  border: "none",
                  borderRadius: "9px",
                  padding: "12px",
                  cursor: "pointer"
                }}
              >
                Close Details
              </button>
            </div>
          </div>
        )}

        <p style={{
          color: "#9992a6",
          fontSize: "12px",
          marginTop: "18px"
        }}>
          Project information shown here is sample demonstration data.
          New projects are currently stored in page memory, not a backend.
        </p>

      </div>
    </DashboardLayout>
  );
}

export default Projects;