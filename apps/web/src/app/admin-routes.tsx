import type { RouteObject } from 'react-router';

// The admin portal's pages. Student builds use admin-routes.stub.ts instead (vite.config.ts), so none of it ships.
const admin = () => import('@/features/admin/admin-page'); // admin pages load only for admins
const adminMore = () => import('@/features/admin/admin-more');
const insights = () => import('@/features/admin/admin-insights');

export const adminRoutes: RouteObject | null = {
  path: 'admin',
  lazy: async () => ({ Component: (await admin()).AdminLayout }),
  children: [
    { index: true, lazy: async () => ({ Component: (await adminMore()).OverviewPage }) },
    { path: 'banks', lazy: async () => ({ Component: (await admin()).BanksPage }) },
    { path: 'students', lazy: async () => ({ Component: (await adminMore()).StudentsPage }) },
    { path: 'online', lazy: async () => ({ Component: (await adminMore()).OnlinePage }) },
    { path: 'activity', lazy: async () => ({ Component: (await insights()).ActivityPage }) },
    { path: 'usage', lazy: async () => ({ Component: (await insights()).UsagePage }) },
    { path: 'versions', lazy: async () => ({ Component: (await insights()).VersionsPage }) },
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
};
