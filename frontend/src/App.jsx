import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ScrollToTop from './components/ScrollToTop';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Home from './pages/Home';
import About from './pages/About';
import Work from './pages/Work';
import Drives from './pages/Drives';
import PastDrives from './pages/PastDrives';
import Memories from './pages/Memories';
import Network from './pages/Network';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import CitizenDashboard from './pages/citizen/CitizenDashboard';
import NewRequest from './pages/citizen/NewRequest';
import RequestDetail from './pages/citizen/RequestDetail';
import NgoDashboard from './pages/ngo/NgoDashboard';
import Inventory from './pages/ngo/Inventory';
import Recommendations from './pages/ngo/Recommendations';
import VolunteerDashboard from './pages/volunteer/VolunteerDashboard';
import VolunteerProfile from './pages/volunteer/VolunteerProfile';
import AdminDashboard from './pages/admin/AdminDashboard';
import NgoVerification from './pages/admin/NgoVerification';
import Approvals from './pages/admin/Approvals';
import AuditLogs from './pages/admin/AuditLogs';
import Notifications from './pages/Notifications';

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
            <Route element={<Layout />}>
              <Route path="/notifications" element={<Notifications />} />

              <Route element={<ProtectedRoute roles={['ADMIN', 'NGO', 'VOLUNTEER']} />}>
                <Route path="/drives" element={<Drives />} />
              </Route>

              <Route element={<ProtectedRoute roles={['CITIZEN']} />}>
                <Route path="/citizen" element={<CitizenDashboard />} />
                <Route path="/citizen/new" element={<NewRequest />} />
                <Route path="/citizen/requests/:id" element={<RequestDetail />} />
              </Route>

              <Route element={<ProtectedRoute roles={['NGO']} />}>
                <Route path="/ngo" element={<NgoDashboard />} />
                <Route path="/ngo/inventory" element={<Inventory />} />
                <Route path="/ngo/recommendations" element={<Recommendations />} />
              </Route>

              <Route element={<ProtectedRoute roles={['VOLUNTEER']} />}>
                <Route path="/volunteer" element={<VolunteerDashboard />} />
                <Route path="/volunteer/profile" element={<VolunteerProfile />} />
              </Route>

              <Route element={<ProtectedRoute roles={['ADMIN']} />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/ngos" element={<NgoVerification />} />
                <Route path="/admin/approvals" element={<Approvals />} />
                <Route path="/admin/audit" element={<AuditLogs />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
