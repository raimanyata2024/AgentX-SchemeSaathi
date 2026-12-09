import { createBrowserRouter } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { LandingPage } from '@/pages/LandingPage';
import { Spinner } from '@/components/common/Spinner';

// Every page except the landing page is a separate chunk, so first paint downloads a fraction of the app.
const page = <K extends string>(loader: () => Promise<Record<K, React.ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await loader())[name] }),
});

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    HydrateFallback: () => (
      <div className="py-24 flex justify-center">
        <Spinner size="lg" />
      </div>
    ),
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'schemes', ...page(() => import('@/pages/SchemesPage'), 'SchemesPage') },
      { path: 'eligible', ...page(() => import('@/pages/EligiblePage'), 'EligiblePage') },
      { path: 'schemes/:id', ...page(() => import('@/pages/SchemeDetailsPage'), 'SchemeDetailsPage') },
      { path: 'chat', ...page(() => import('@/pages/ChatPage'), 'ChatPage') },
      { path: 'documents', ...page(() => import('@/pages/DocumentsPage'), 'DocumentsPage') },
      { path: 'applications', ...page(() => import('@/pages/ApplicationsPage'), 'ApplicationsPage') },
      { path: 'track', ...page(() => import('@/pages/TrackPage'), 'TrackPage') },
      { path: 'privacy', ...page(() => import('@/pages/PrivacyPage'), 'PrivacyPage') },
      { path: 'evaluation', ...page(() => import('@/pages/EvaluationPage'), 'EvaluationPage') },
      { path: 'onboarding', ...page(() => import('@/pages/OnboardingPage'), 'OnboardingPage') },
      { path: 'dashboard', ...page(() => import('@/pages/DashboardPage'), 'DashboardPage') },
      { path: '*', ...page(() => import('@/pages/NotFoundPage'), 'NotFoundPage') },
    ],
  },
]);
