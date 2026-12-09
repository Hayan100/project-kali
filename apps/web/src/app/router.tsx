import { createBrowserRouter } from 'react-router';
import { DashboardPage } from '@/features/dashboard/dashboard-page';
import { FlashcardsPage } from '@/features/flashcards/flashcards-page';
import { GetQBanksPage, LauncherPage } from '@/features/launcher/launcher-page';
import { NotebookPage } from '@/features/notebook/notebook-page';
import { NotesPage } from '@/features/notes/notes-page';
import { GraphsPage } from '@/features/performance/graphs-page';
import { PerformancePage } from '@/features/performance/performance-page';
import { ReportsPage } from '@/features/performance/reports-page';
import { PlannerPage } from '@/features/planner/planner-page';
import { PlayerPage } from '@/features/player/player-page';
import { ResetPage } from '@/features/reset/reset-page';
import { SearchPage } from '@/features/search/search-page';
import { CreateTestPage } from '@/features/tests/create-test-page';
import { PreviousTestsPage } from '@/features/tests/previous-tests-page';
import { ResultsPage } from '@/features/tests/results-page';
import { adminRoutes } from './admin-routes';
import { AuthGate } from './auth-gate';
import { BankShell, NbmeOutlet } from './bank-shell';
import { RouteError } from './route-error';

const workspace = () => import('@/features/launcher/workspace-pages');
// One line per page. New features add their route here.
export const router = createBrowserRouter([
  {
    element: <AuthGate />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <LauncherPage /> },
      { path: 'get', element: <GetQBanksPage /> },
      { path: 'profile', lazy: async () => ({ Component: (await workspace()).ProfilePage }) },
      {
        path: 'support-education',
        lazy: async () => ({ Component: (await import('@/features/support/support-page')).SupportEducationPage }),
      },
      { path: 'feedback', lazy: async () => ({ Component: (await workspace()).FeedbackPage }) },
      {
        path: 'bank/:bankId',
        element: <BankShell />,
        children: [
          { index: true, element: <DashboardPage />, handle: { title: 'Dashboard' } },
          { path: 'create', element: <CreateTestPage />, handle: { title: 'Create Test' } },
          { path: 'tests', element: <PreviousTestsPage />, handle: { title: 'Previous Tests' } },
          { path: 'performance', element: <PerformancePage />, handle: { title: 'Overall Performance' } },
          { path: 'performance/reports', element: <ReportsPage />, handle: { title: 'Reports' } },
          { path: 'performance/graphs', element: <GraphsPage />, handle: { title: 'Graphs' } },
          { path: 'tests/:testId', element: <ResultsPage />, handle: { title: 'Test Results' } },
          { path: 'search', element: <SearchPage />, handle: { title: 'Search Questions' } },
          { path: 'notes', element: <NotesPage />, handle: { title: 'Notes' } },
          { path: 'flashcards', element: <FlashcardsPage />, handle: { title: 'Flashcards' } },
          { path: 'notebook', element: <NotebookPage />, handle: { title: 'My Notebook' } },
          {
            path: 'library',
            lazy: async () => ({ Component: (await import('@/features/library/library-page')).LibraryPage }),
            handle: { title: 'Medical Library' },
          },
          { path: 'planner', element: <PlannerPage />, handle: { title: 'Study Planner' } },
          { path: 'reset', element: <ResetPage />, handle: { title: 'Reset Options' } },
          {
            path: 'nbme',
            element: <NbmeOutlet />,
            children: [
              { index: true, element: <CreateTestPage />, handle: { title: 'NBME Exams' } },
              { path: 'performance', element: <PerformancePage />, handle: { title: 'NBME Performance' } },
              { path: 'tests/:testId', element: <ResultsPage />, handle: { title: 'NBME Result' } },
            ],
          },
        ],
      },
      { path: 'bank/:bankId/test/:testId', element: <PlayerPage /> },
      // The admin portal ships only in the admin edition: student builds swap admin-routes for its stub.
      ...(adminRoutes ? [adminRoutes] : []),
    ],
  },
]);
