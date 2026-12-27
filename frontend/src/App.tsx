import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './layouts/AppShell';
import { LoginPage } from './pages/LoginPage';
import {
  AdministrationHubPage,
  DashboardHubPage,
  HospitalOperationsHubPage,
  IntelligenceHubPage,
  ResourcesHubPage,
} from './pages/hubs/HubPages';
import { GarudAiPage } from './pages/intelligence/GarudAiPage';
import { AlertsPage } from './pages/admin/AlertsPage';
import { ReportsPage } from './pages/admin/ReportsPage';
import { ProfilePage } from './pages/ProfilePage';
import { EditUserPage } from './pages/admin/EditUserPage';
import { LoadingState, ErrorState } from './components/ui/Primitives';
import type { UserRole } from './types';

const ProtectedRoute: React.FC<{
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState message="Verifying authorized workspace session..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <AppShell>
        <ErrorState message="Access restricted: your assigned hospital role does not have permission to view this page." />
      </AppShell>
    );
  }
  return <AppShell>{children}</AppShell>;
};

const AppRoutes: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F5F0]">
        <LoadingState message="Initializing MedSync by GARUD..." />
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <LoginPage />} />

      {/* 1. Dashboard (Overview + Departments) */}
      <Route path="/dashboard" element={<ProtectedRoute><DashboardHubPage activeTab="overview" /></ProtectedRoute>} />
      <Route path="/departments" element={<ProtectedRoute><DashboardHubPage activeTab="departments" /></ProtectedRoute>} />

      {/* 2. Hospital Operations (Admissions, Beds, Staff & Doctors, Shifts, Operational Overview) */}
      <Route path="/operations" element={<ProtectedRoute><HospitalOperationsHubPage activeTab="overview" /></ProtectedRoute>} />
      <Route path="/admissions" element={<ProtectedRoute><HospitalOperationsHubPage activeTab="admissions" /></ProtectedRoute>} />
      <Route path="/beds" element={<ProtectedRoute><HospitalOperationsHubPage activeTab="beds" /></ProtectedRoute>} />
      <Route
        path="/staff"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><HospitalOperationsHubPage activeTab="staff" /></ProtectedRoute>}
      />
      <Route path="/doctors" element={<ProtectedRoute><HospitalOperationsHubPage activeTab="doctors" /></ProtectedRoute>} />
      <Route path="/shifts" element={<ProtectedRoute><HospitalOperationsHubPage activeTab="shifts" /></ProtectedRoute>} />

      {/* 3. Resources (Inventory + Equipment) */}
      <Route
        path="/resources"
        element={<ProtectedRoute><ResourcesHubPage activeTab={user?.role === 'medical_staff' ? 'equipment' : 'inventory'} /></ProtectedRoute>}
      />
      <Route
        path="/inventory"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><ResourcesHubPage activeTab="inventory" /></ProtectedRoute>}
      />
      <Route path="/equipment" element={<ProtectedRoute><ResourcesHubPage activeTab="equipment" /></ProtectedRoute>} />

      {/* 4. Intelligence (Predictive Analytics, Emergency Forecast, Resource Optimization) */}
      <Route
        path="/intelligence"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><IntelligenceHubPage activeTab="analytics" /></ProtectedRoute>}
      />
      <Route
        path="/analytics"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><IntelligenceHubPage activeTab="analytics" /></ProtectedRoute>}
      />
      <Route
        path="/emergency-forecast"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager']}><IntelligenceHubPage activeTab="emergency" /></ProtectedRoute>}
      />
      <Route
        path="/optimization"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><IntelligenceHubPage activeTab="optimization" /></ProtectedRoute>}
      />

      {/* 5. GARUD AI */}
      <Route
        path="/garud-ai"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><GarudAiPage /></ProtectedRoute>}
      />

      {/* 6. Administration (User Management, Audit Logs, System Settings) */}
      <Route
        path="/administration"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager']}><AdministrationHubPage activeTab="users" /></ProtectedRoute>}
      />
      <Route
        path="/users"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager']}><AdministrationHubPage activeTab="users" /></ProtectedRoute>}
      />
      <Route
        path="/users/:uid/edit"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager']}><EditUserPage /></ProtectedRoute>}
      />
      <Route
        path="/audit-logs"
        element={<ProtectedRoute allowedRoles={['main_admin']}><AdministrationHubPage activeTab="audit" /></ProtectedRoute>}
      />
      <Route
        path="/settings"
        element={<ProtectedRoute allowedRoles={['main_admin']}><AdministrationHubPage activeTab="settings" /></ProtectedRoute>}
      />

      {/* 7. Alerts & Notifications */}
      <Route path="/alerts" element={<ProtectedRoute><AlertsPage /></ProtectedRoute>} />

      {/* 8. Reports */}
      <Route
        path="/reports"
        element={<ProtectedRoute allowedRoles={['main_admin', 'resource_manager', 'department_manager']}><ReportsPage /></ProtectedRoute>}
      />

      {/* Account Profile (accessible from Topbar menu & Quick Jump) */}
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
    </Routes>
  );
};

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
