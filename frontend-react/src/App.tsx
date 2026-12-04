// ============================================================
// frontend-react/src/App.tsx
// Configuración de Enrutamiento y Protección de Pantallas
// ============================================================

import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './core/auth/AuthContext';
import { useAuth } from './core/auth/authState';
import { userHasPermission } from './core/auth/permissions';
import { Layout } from './components/Layout';
import { PageLoader } from './components/ui/PageLoader/PageLoader';
import { NotificationHost } from './components/ui/Notifications/NotificationHost';
import './App.css';

const Login = lazy(() => import('./features/auth/Login').then((m) => ({ default: m.Login })));
const Dashboard = lazy(() => import('./features/dashboard/Dashboard').then((m) => ({ default: m.Dashboard })));
const Logistica = lazy(() => import('./features/logistica/Logistica').then((m) => ({ default: m.Logistica })));
const LoteDetalle = lazy(() => import('./features/logistica/LoteDetalle').then((m) => ({ default: m.LoteDetalle })));
const WhatsAppSessions = lazy(() => import('./features/logistica/WhatsAppSessions').then((m) => ({ default: m.WhatsAppSessions })));
const SavarScan = lazy(() => import('./features/logistica/SavarScan').then((m) => ({ default: m.SavarScan })));
const JntExpress = lazy(() => import('./features/logistica/JntExpress').then((m) => ({ default: m.JntExpress })));
const ConteoMovil = lazy(() => import('./features/logistica/ConteoMovil').then((m) => ({ default: m.ConteoMovil })));
const ConsultaHistorica = lazy(() => import('./features/logistica/ConsultaHistorica').then((m) => ({ default: m.ConsultaHistorica })));
const Rrhh = lazy(() => import('./features/rrhh/Rrhh').then((m) => ({ default: m.Rrhh })));
const Gps = lazy(() => import('./features/gps/Gps').then((m) => ({ default: m.Gps })));
const Admin = lazy(() => import('./features/admin/Admin').then((m) => ({ default: m.Admin })));
const UrbanoDispatches = lazy(() => import('./features/admin/urbano-dispatch/UrbanoDispatches').then((m) => ({ default: m.UrbanoDispatches })));
const Printing = lazy(() => import('./features/printing/Printing').then((m) => ({ default: m.Printing })));
const UrbanoGuideAudit = lazy(() => import('./features/admin/urbano-audit/UrbanoGuideAudit').then((m) => ({ default: m.UrbanoGuideAudit })));

// Guardián de Rutas Protegidas
const ProtectedRoute: React.FC<{ children: React.ReactNode; permission?: string }> = ({ children, permission }) => {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageLoader label="Validando sesión" />;
  }

  if (!isAuthenticated) {
    const requestedPath = `${location.pathname}${location.search}`;
    const loginTarget = requestedPath && requestedPath !== '/' && !requestedPath.startsWith('/login')
      ? `/login?next=${encodeURIComponent(requestedPath)}`
      : '/login';
    return <Navigate to={loginTarget} replace />;
  }

  if (permission && !userHasPermission(user, permission)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

export const AppContent: React.FC = () => {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
      <Routes>
        {/* Ruta Pública de Login */}
        <Route path="/login" element={<Login />} />

        {/* Rutas Privadas Protegidas */}
        <Route path="/" element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          
          <Route path="logistica" element={<ProtectedRoute permission="rutas.ver"><Logistica /></ProtectedRoute>} />
          <Route path="rutas/:id" element={<ProtectedRoute permission="rutas.ver"><LoteDetalle /></ProtectedRoute>} />
          <Route path="logistica/whatsapp" element={<ProtectedRoute permission="whatsapp.ver"><WhatsAppSessions /></ProtectedRoute>} />
          <Route path="logistica/savar-scan" element={<ProtectedRoute permission="savarscan.ver"><SavarScan /></ProtectedRoute>} />
          <Route path="logistica/jnt" element={<ProtectedRoute permission="jnt.ver"><JntExpress /></ProtectedRoute>} />
          <Route path="logistica/conteo" element={<ProtectedRoute permission="conteo.ver"><ConteoMovil /></ProtectedRoute>} />
          <Route path="logistica/consulta" element={<ProtectedRoute permission="urbano.rutas.ver"><ConsultaHistorica /></ProtectedRoute>} />
          <Route path="impresion" element={<ProtectedRoute permission="impresion.ver"><Printing /></ProtectedRoute>} />
          <Route path="rrhh" element={<Navigate to="/rrhh/resumen" replace />} />
          <Route path="rrhh/resumen" element={<ProtectedRoute permission="rrhh.ver"><Rrhh section="overview" /></ProtectedRoute>} />
          <Route path="rrhh/personal" element={<ProtectedRoute permission="rrhh.ver"><Rrhh section="people" /></ProtectedRoute>} />
          <Route path="rrhh/asistencia" element={<ProtectedRoute permission="rrhh.ver"><Rrhh section="attendance" /></ProtectedRoute>} />
          <Route path="rrhh/solicitudes" element={<ProtectedRoute permission="rrhh.ver"><Rrhh section="requests" /></ProtectedRoute>} />
          <Route path="rrhh/horarios" element={<ProtectedRoute permission="rrhh.ver"><Rrhh section="schedules" /></ProtectedRoute>} />
          <Route path="rrhh/pagos" element={<ProtectedRoute permission="rrhh.pagos.ver"><Rrhh section="payments" /></ProtectedRoute>} />
          <Route path="rrhh/gps" element={<ProtectedRoute permission="gps.ver"><Gps /></ProtectedRoute>} />
          <Route path="rrhh/reportes/*" element={<Navigate to="/rrhh/asistencia" replace />} />
          <Route path="rrhh/configuracion" element={<ProtectedRoute permission="rrhh.configurar"><Rrhh section="configuration" /></ProtectedRoute>} />
          <Route path="gps" element={<Navigate to="/rrhh/gps" replace />} />
          <Route path="admin" element={<ProtectedRoute permission="admin.panel.ver"><Admin /></ProtectedRoute>} />
          <Route path="admin/despachos-urbano" element={<ProtectedRoute permission="urbano.despachos.ver"><UrbanoDispatches /></ProtectedRoute>} />
          <Route path="admin/auditoria-guias" element={<ProtectedRoute permission="urbano.despachos.ver"><UrbanoGuideAudit /></ProtectedRoute>} />
        </Route>

        {/* Ruta por defecto redirecciona al login */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
      <NotificationHost />
    </AuthProvider>
  );
}
