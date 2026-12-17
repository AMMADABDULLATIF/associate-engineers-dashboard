import React, { Suspense, lazy, useEffect } from 'react';
import { AutoUpdateBanner } from './components/common/AutoUpdateBanner';
import { Header } from './components/common/Header';
import { ImageLightbox } from './components/common/ImageLightbox';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { PageHeader } from './components/common/PageHeader';
import { Sidebar } from './components/common/Sidebar';
import { Toast } from './components/common/Toast';
import { TAB_LOADERS } from './constants/tabLoaders';
import { AppProvider, useApp } from './context/AppContext';
import { LoginView } from './features/auth/LoginView';

const DailyLogTab = lazy(TAB_LOADERS.entry);
const LogArchiveTab = lazy(TAB_LOADERS.history);
const MachineryTab = lazy(TAB_LOADERS.machinery);
const MilestonesTab = lazy(TAB_LOADERS.milestones);
const AnalyticsTab = lazy(TAB_LOADERS.analytics);
const MaterialsTab = lazy(TAB_LOADERS.materials);
const ExpensesTab = lazy(TAB_LOADERS.expenses);

const TabLoadingFallback: React.FC = () => (
  <div
    className="ae-tab-loader ae-flow-card p-10 flex flex-col items-center justify-center gap-3 text-center"
    role="status"
    aria-live="polite"
  >
    <div className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shadow-sm">
      <i className="fa-solid fa-spinner fa-spin text-base ae-icon-polished" />
    </div>
    <p className="text-xs font-semibold text-[var(--ae-text-muted)]">
      Loading workspace module...
    </p>
  </div>
);

const DashboardShell: React.FC = () => {
  const { activeSite, activeTab } = useApp();
  const isAuthenticated = Boolean(activeSite);

  // Warm inactive tab chunks in parallel right after authentication for instant switching
  useEffect(() => {
    if (!isAuthenticated) return;
    const loaders = [
      TAB_LOADERS.history,
      TAB_LOADERS.materials,
      TAB_LOADERS.expenses,
      TAB_LOADERS.machinery,
      TAB_LOADERS.milestones,
      TAB_LOADERS.analytics,
    ];
    const timer = window.setTimeout(() => {
      Promise.allSettled(loaders.map((load) => load())).catch(() => {});
    }, 80);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isAuthenticated]);

  const renderActiveTab = () => {
    switch (activeTab) {
      case 'entry':
        return <DailyLogTab />;
      case 'history':
        return <LogArchiveTab />;
      case 'machinery':
        return <MachineryTab />;
      case 'milestones':
        return <MilestonesTab />;
      case 'analytics':
        return <AnalyticsTab />;
      case 'materials':
        return <MaterialsTab />;
      case 'expenses':
        return <ExpensesTab />;
      default:
        return <DailyLogTab />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        {!isAuthenticated ? (
          <LoginView />
        ) : (
          <div id="dashboard-view" className="space-y-5 sm:space-y-6">
            <Sidebar />
            <PageHeader />

            <Suspense fallback={<TabLoadingFallback />}>
              {renderActiveTab()}
            </Suspense>
          </div>
        )}
      </main>

      {isAuthenticated && <MobileBottomNav />}
      <ImageLightbox />
      <Toast />
      <AutoUpdateBanner />
    </div>
  );
};

export const App: React.FC = () => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const hide = (window as unknown as { __aeHideSplash?: () => void })
        .__aeHideSplash;
      if (typeof hide === 'function') hide();
    }, 450);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <AppProvider>
      <DashboardShell />
    </AppProvider>
  );
};

export default App;
