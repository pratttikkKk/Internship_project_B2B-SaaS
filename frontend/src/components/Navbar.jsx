import React from "react";
import { useNavigate } from "react-router-dom";

function Navbar() {
  const navigate = useNavigate();

  function handleLogout() {
    localStorage.removeItem("isAuthenticated");
    navigate("/");
  }

  return (
    <>
      <style>{`
        .navbar {
          min-height: 80px;
          background: var(--card-bg);
          border-bottom: 1px solid var(--border-color);
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 30px;
          box-sizing: border-box;
          gap: 18px;
          font-family: Arial, sans-serif;
          transition: 0.3s;
        }

        .navbar-heading h3 {
          margin: 0;
          color: var(--text-color);
          font-size: 21px;
        }

        .navbar-subtitle {
          color: var(--secondary-text, #89839e);
          font-size: 12px;
          display: block;
          margin-top: 5px;
        }

        .navbar-search {
          width: 260px;
          padding: 12px 15px;
          border: 1px solid var(--border-color);
          background: var(--app-bg);
          color: var(--text-color);
          border-radius: 10px;
          outline: none;
          font-size: 13px;
        }

        .navbar-search:focus {
          border-color: #8055ed;
        }

        .navbar-right {
          display: flex;
          align-items: center;
          gap: 17px;
        }

        .navbar-notification {
          position: relative;
          font-size: 22px;
          cursor: pointer;
        }

        .notification-dot {
          position: absolute;
          top: 0;
          right: 0;
          width: 8px;
          height: 8px;
          background: #ef4444;
          border: 2px solid var(--card-bg);
          border-radius: 50%;
        }

        .navbar-avatar {
          width: 42px;
          height: 42px;
          flex-shrink: 0;
          border-radius: 13px;
          background: linear-gradient(135deg, #9b7aff, #6338d6);
          color: white;
          display: flex;
          justify-content: center;
          align-items: center;
          font-weight: bold;
        }

        .navbar-admin {
          line-height: 1.5;
          color: var(--text-color);
        }

        .navbar-admin small {
          color: var(--secondary-text, #89839e);
        }

        .navbar-logout {
          padding: 11px 17px;
          background: #f2edff;
          color: #6338d6;
          border: none;
          border-radius: 9px;
          font-weight: bold;
          cursor: pointer;
          transition: 0.2s;
        }

        .navbar-logout:hover {
          background: #6338d6;
          color: white;
        }

        @media (max-width: 850px) {
          .navbar-search {
            display: none;
          }
        }

        @media (max-width: 600px) {
          .navbar {
            padding: 10px 12px;
            min-height: 70px;
          }

          .navbar-subtitle,
          .navbar-admin {
            display: none;
          }

          .navbar-right {
            gap: 10px;
          }

          .navbar-avatar {
            width: 36px;
            height: 36px;
          }

          .navbar-logout {
            padding: 9px 11px;
            font-size: 12px;
          }
        }
      `}</style>

      <header className="navbar">
        <div className="navbar-heading">
          <h3>Dashboard Overview</h3>
          <small className="navbar-subtitle">
            Welcome back! Here's what's happening today.
          </small>
        </div>

        <input
          className="navbar-search"
          type="search"
          placeholder="⌕  Search anything..."
          aria-label="Search"
        />

        <div className="navbar-right">
          <div className="navbar-notification" title="Notifications">
            🔔
            <span className="notification-dot"></span>
          </div>

          <div className="navbar-avatar">RC</div>

          <div className="navbar-admin">
            <strong>Admin</strong>
            <br />
            <small>Administrator</small>
          </div>

          <button className="navbar-logout" onClick={handleLogout}>
            Logout ↗
          </button>
        </div>
      </header>
    </>
  );
}

export default Navbar;