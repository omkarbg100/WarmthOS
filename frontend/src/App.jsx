import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ScrollToTop from './components/ScrollToTop';
import ProtectedRoute from './components/ProtectedRoute';
import PortalLayout from './components/portal/PortalLayout';
import Home from './pages/Home';
import About from './pages/About';
import Work from './pages/Work';
import PastDrives from './pages/PastDrives';
import Memories from './pages/Memories';
import Network from './pages/Network';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import Notifications from './pages/Notifications';
import ApprovalQueue from './pages/portal/ApprovalQueue';
import BlanketRunBoard from './pages/portal/BlanketRunBoard';
import AssignmentsPage from './pages/portal/AssignmentsPage';
import CitizenDashboard from './pages/citizen/CitizenDashboard';
import NewRequest from './pages/citizen/NewRequest';
import RequestDetail from './pages/citizen/RequestDetail';
import MyRequests from './pages/citizen/MyRequests';
import CitizenShelters from './pages/citizen/CitizenShelters';
import CitizenProfile from './pages/citizen/CitizenProfile';
import NgoDashboard from './pages/ngo/NgoDashboard';
import Inventory from './pages/ngo/Inventory';
import NgoLiveMap from './pages/ngo/NgoLiveMap';
import Volunteers from './pages/ngo/Volunteers';
import NgoAnalytics from './pages/ngo/NgoAnalytics';
import NgoSettings from './pages/ngo/NgoSettings';
import VolunteerDashboard from './pages/volunteer/VolunteerDashboard';
import VolunteerProfile from './pages/volunteer/VolunteerProfile';
import VolunteerMap from './pages/volunteer/VolunteerMap';
import AdminDashboard from './pages/admin/AdminDashboard';
import RegionalIntelligence from './pages/admin/RegionalIntelligence';
import NgoVerification from './pages/admin/NgoVerification';
import UserManagement from './pages/admin/UserManagement';
import PlatformAnalytics from './pages/admin/PlatformAnalytics';
import AuditLogs from './pages/admin/AuditLogs';
import SystemHealth from './pages/admin/SystemHealth';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/work" element={<Work />} />
          <Route path="/past-drives" element={<PastDrives />} />
          <Route path="/memories" element={<Memories />} />
          <Route path="/network" element={<Network />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<PortalLayout />}>
              <Route path="/notifications" element={<Notifications />} />

              <Route element={<ProtectedRoute roles={['CITIZEN']} />}>
                <Route path="/citizen" element={<CitizenDashboard />} />
                <Route path="/citizen/new" element={<NewRequest />} />
                <Route path="/citizen/requests" element={<MyRequests />} />
                <Route path="/citizen/requests/:id" element={<RequestDetail />} />
                <Route path="/citizen/shelters" element={<CitizenShelters />} />
                <Route path="/citizen/profile" element={<CitizenProfile />} />
              </Route>

              <Route element={<ProtectedRoute roles={['NGO']} />}>
                <Route path="/ngo" element={<NgoDashboard />} />
                <Route path="/ngo/map" element={<NgoLiveMap />} />
                <Route path="/ngo/requests" element={<ApprovalQueue />} />
                <Route path="/ngo/blanket-run" element={<BlanketRunBoard />} />
                <Route path="/ngo/inventory" element={<Inventory />} />
                <Route path="/ngo/volunteers" element={<Volunteers />} />
                <Route path="/ngo/assignments" element={<AssignmentsPage />} />
                <Route path="/ngo/analytics" element={<NgoAnalytics />} />
                <Route path="/ngo/settings" element={<NgoSettings />} />
                <Route path="/ngo/recommendations" element={<Navigate to="/ngo/requests" replace />} />
              </Route>

              <Route element={<ProtectedRoute roles={['VOLUNTEER']} />}>
                <Route path="/volunteer" element={<VolunteerDashboard />} />
                <Route path="/volunteer/tasks" element={<BlanketRunBoard />} />
                <Route path="/volunteer/assignments" element={<AssignmentsPage />} />
                <Route path="/volunteer/map" element={<VolunteerMap />} />
                <Route path="/volunteer/history" element={<AssignmentsPage mode="history" />} />
                <Route path="/volunteer/profile" element={<VolunteerProfile />} />
              </Route>

              <Route element={<ProtectedRoute roles={['ADMIN']} />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/intelligence" element={<RegionalIntelligence />} />
                <Route path="/admin/approvals" element={<ApprovalQueue />} />
                <Route path="/admin/ngos" element={<NgoVerification />} />
                <Route path="/admin/users" element={<UserManagement />} />
                <Route path="/admin/analytics" element={<PlatformAnalytics />} />
                <Route path="/admin/audit" element={<AuditLogs />} />
                <Route path="/admin/system" element={<SystemHealth />} />
                <Route path="/admin/recommendations" element={<Navigate to="/admin/approvals" replace />} />
              </Route>
            </Route>
          </Route>

          <Route path="/drives" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
