import React, { Suspense } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { GoogleOAuthProvider } from '@react-oauth/google';

const Landing = React.lazy(() => import('./components/Landing'));
const EndpointsPage = React.lazy(() => import('./components/app/EndpointsPage'));
const NewEndpointPage = React.lazy(() => import('./components/app/NewEndpointPage'));
const EndpointDetailPage = React.lazy(() => import('./components/app/EndpointDetailPage'));
const SessionsPage = React.lazy(() => import('./components/app/SessionsPage'));
const KeysPage = React.lazy(() => import('./components/app/KeysPage'));
const SettingsPage = React.lazy(() => import('./components/app/SettingsPage'));
const DocsInApp = React.lazy(() => import('./components/ApiDocsPage').then(m => ({ default: () => <m.DocsContent inApp /> })));
const ApiDocsPage = React.lazy(() => import('./components/ApiDocsPage'));
const NotFoundPage = React.lazy(() => import('./components/NotFoundPage'));
import PageLoader from './components/PageLoader';
import { PageTransition } from './components/PageTransition';
import { AuthProvider } from './contexts/AuthContext';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { ErrorBoundary, type FallbackProps } from 'react-error-boundary';
import { GlobalErrorFallback } from './components/GlobalErrorBoundary';
import { AppShell } from './components/app/AppShell';

/** A signed-in page inside the app shell. */
const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ProtectedRoute><AppShell>{children}</AppShell></ProtectedRoute>
);

function App() {
  const googleClientId = import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID || 'missing-client-id';
  const location = useLocation();

  return (
    <QueryClientProvider client={queryClient}>
      <GoogleOAuthProvider clientId={googleClientId}>
        <AuthProvider>
          <ErrorBoundary FallbackComponent={GlobalErrorFallback as React.ComponentType<FallbackProps>}>
            <Suspense fallback={<PageLoader />}>
              <PageTransition routeKey={location.pathname}>
                <Routes location={location}>
                  <Route path="/" element={<Landing />} />
                  {/* The signed-in app: endpoints, the keys they run on, and their sessions. */}
                  <Route path="/endpoints" element={<Page><EndpointsPage /></Page>} />
                  <Route path="/endpoints/new" element={<Page><NewEndpointPage /></Page>} />
                  <Route path="/endpoints/:id" element={<Page><EndpointDetailPage /></Page>} />
                  <Route path="/sessions" element={<Page><SessionsPage /></Page>} />
                  <Route path="/keys" element={<Page><KeysPage /></Page>} />
                  <Route path="/docs" element={<Page><DocsInApp /></Page>} />
                  <Route path="/settings" element={<Page><SettingsPage /></Page>} />
                  {/* The collections desk is gone; its old addresses land on the app. */}
                  {['/today', '/conversations', '/conversations/:id', '/scripts', '/modules', '/runs', '/analytics', '/developer'].map(path => (
                    <Route key={path} path={path} element={<Navigate to="/endpoints" replace />} />
                  ))}
                  <Route path="/developer/docs" element={<ApiDocsPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </PageTransition>
            </Suspense>
          </ErrorBoundary>
        </AuthProvider>
      </GoogleOAuthProvider>
    </QueryClientProvider>
  );
}

export default App