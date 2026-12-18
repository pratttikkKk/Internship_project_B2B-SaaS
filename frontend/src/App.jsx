import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import { TenantAuthProvider } from "./context/TenantAuthContext";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Tenants from "./pages/Tenants";
import Users from "./pages/Users";
import Roles from "./pages/Roles";
import Projects from "./pages/Projects";
import Analytics from "./pages/Analytics";
import Settings from "./pages/Settings";
import ProtectedRoute from "./components/ProtectedRoute";

function App() {
  return (
    <BrowserRouter>
      <TenantAuthProvider>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/login" element={<Login />} />

          <Route
            path="/dashboard"
            element={<ProtectedRoute><Dashboard /></ProtectedRoute>}
          />

          <Route
            path="/tenants"
            element={<ProtectedRoute><Tenants /></ProtectedRoute>}
          />

          <Route
            path="/users"
            element={
              <ProtectedRoute requiredPermission="users.read">
                <Users />
              </ProtectedRoute>
            }
          />

          <Route
            path="/roles"
            element={
              <ProtectedRoute requiredPermission="roles.read">
                <Roles />
              </ProtectedRoute>
            }
          />

          <Route
            path="/projects"
            element={<ProtectedRoute><Projects /></ProtectedRoute>}
          />

          <Route
            path="/analytics"
            element={<ProtectedRoute><Analytics /></ProtectedRoute>}
          />

          <Route
            path="/settings"
            element={<ProtectedRoute><Settings /></ProtectedRoute>}
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </TenantAuthProvider>
    </BrowserRouter>
  );
}

export default App;
