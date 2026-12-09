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
import { AuthGate } from './auth-gate';
import { BankShell, NbmeOutlet } from './bank-shell';
import { RouteError } from './route-error';

const workspace = () => import('@/features/launcher/workspace-pages');
const admin = () => import('@/features/admin/admin-page'); // admin pages load only for admins
const adminMore = () => import('@/features/admin/admin-more');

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
      {
        path: 'admin',
        lazy: async () => ({ Component: (await admin()).AdminLayout }),
        children: [
          { index: true, lazy: async () => ({ Component: (await adminMore()).OverviewPage }) },
          { path: 'banks', lazy: async () => ({ Component: (await admin()).BanksPage }) },
          { path: 'students', lazy: async () => ({ Component: (await adminMore()).StudentsPage }) },
          { path: 'media', lazy: async () => ({ Component: (await adminMore()).MediaPage }) },
          { path: 'crashes', lazy: async () => ({ Component: (await adminMore()).CrashesPage }) },
          { path: 'reports', lazy: async () => ({ Component: (await admin()).ReportsPage }) },
          { path: 'feedback', lazy: async () => ({ Component: (await admin()).StudentFeedbackPage }) },
          {
            path: 'support',
            lazy: async () => ({ Component: (await import('@/features/support/admin-support-page')).AdminSupportPage }),
          },
          { path: 'users', lazy: async () => ({ Component: (await admin()).UsersPage }) },
          { path: 'log', lazy: async () => ({ Component: (await admin()).LogPage }) },
          {
            path: 'bank/:bankId',
            lazy: async () => ({ Component: (await import('@/features/admin/questions-page')).QuestionsPage }),
          },
          {
            path: 'bank/:bankId/q/:qid',
            lazy: async () => ({ Component: (await import('@/features/admin/question-editor')).QuestionEditor }),
          },
        ],
      },
    ],
  },
]);
