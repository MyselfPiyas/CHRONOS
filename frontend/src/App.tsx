import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CyberCursor } from './components/fx/CyberCursor';
import { Layout } from './components/Layout';
import { LoadingView } from './components/StateViews';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CaseProvider } from './context/CaseContext';
import { ThemeProvider } from './context/ThemeContext';
import { AnomaliesPage } from './pages/AnomaliesPage';
import { CorrelationsPage } from './pages/CorrelationsPage';
import { CreateInvestigationPage } from './pages/CreateInvestigationPage';
import { DashboardPage } from './pages/DashboardPage';
import { IntegrityPage } from './pages/IntegrityPage';
import { LandingPage } from './pages/LandingPage';
import { ReplayPage } from './pages/ReplayPage';
import { ReportsPage } from './pages/ReportsPage';
import { SignInPage } from './pages/SignInPage';
import { TimelinePage } from './pages/TimelinePage';
import { UploadCentrePage } from './pages/UploadCentrePage';
import { WhatIfPage } from './pages/WhatIfPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6" style={{ background: 'var(--bg)' }}>
        <LoadingView message="Verifying investigator session..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/sign-in" state={{ from: `${location.pathname}${location.search}` }} replace />;
  }

  return <Layout>{children}</Layout>;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <CaseProvider>
          <CyberCursor />
          <BrowserRouter>
            <Routes>
              {/* Public editorial pages */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/sign-in" element={<SignInPage />} />

              {/* Protected investigation console routes */}
              <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
              <Route path="/cases/new" element={<ProtectedRoute><CreateInvestigationPage /></ProtectedRoute>} />
              <Route path="/upload" element={<ProtectedRoute><UploadCentrePage /></ProtectedRoute>} />
              <Route path="/timeline" element={<ProtectedRoute><TimelinePage /></ProtectedRoute>} />
              <Route path="/replay" element={<ProtectedRoute><ReplayPage /></ProtectedRoute>} />
              <Route path="/what-if" element={<ProtectedRoute><WhatIfPage /></ProtectedRoute>} />
              <Route path="/correlations" element={<ProtectedRoute><CorrelationsPage /></ProtectedRoute>} />
              <Route path="/anomalies" element={<ProtectedRoute><AnomaliesPage /></ProtectedRoute>} />
              <Route path="/integrity" element={<ProtectedRoute><IntegrityPage /></ProtectedRoute>} />
              <Route path="/reports" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </CaseProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
