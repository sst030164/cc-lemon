import { useCallback, useState } from 'react';
import { HashRouter, NavLink, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AppProvider, type BootState } from './store';
import { Icon, LoadingIndicator, SnackbarProvider } from './ui/components';
import type { IconName } from './ui/icons';
import { TopPage } from './pages/TopPage';
import { WeekEditor } from './pages/WeekEditor';
import { RecipeList } from './pages/RecipeList';
import { RecipeEditor } from './pages/RecipeEditor';
import { SettingsPage } from './pages/SettingsPage';

const NAV: { to: string; label: string; icon: IconName; match: (p: string) => boolean }[] = [
  { to: '/', label: '献立表', icon: 'calendar', match: (p) => p === '/' || p.startsWith('/week') },
  { to: '/recipes', label: 'レシピ', icon: 'book', match: (p) => p.startsWith('/recipes') },
  { to: '/settings', label: '設定', icon: 'settings', match: (p) => p.startsWith('/settings') },
];

function Nav() {
  const { pathname } = useLocation();
  return (
    <nav className="nav-bar" aria-label="メイン">
      <div className="brand" aria-hidden>🍋</div>
      {NAV.map((n) => (
        <NavLink key={n.to} to={n.to} className={`nav-item ${n.match(pathname) ? 'active' : ''}`}>
          <span className="pill state"><Icon name={n.icon} /></span>
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** レシピが変わったら編集状態を作り直す */
function KeyedRecipeEditor() {
  const { id } = useParams();
  return <RecipeEditor key={id ?? 'new'} />;
}

export function App() {
  const [boot, setBoot] = useState<BootState>({ phase: 'loading', message: '起動中…' });
  const onBoot = useCallback((s: BootState) => setBoot(s), []);
  return (
    <SnackbarProvider>
      <HashRouter>
        {boot.phase !== 'ready' && (
          <div className="center-fill">
            {boot.phase === 'loading' ? <LoadingIndicator contained /> : <span style={{ fontSize: 48 }}>⚠️</span>}
            <p className={boot.phase === 'error' ? 'body-large ng' : 'body-large muted'}>{boot.message}</p>
            {boot.phase === 'error' && (
              <p className="body-medium muted">
                OPFS / Web Worker に対応したブラウザ（Chrome・Edge・Safari 17 以降・Firefox 111 以降）でお試しください。
              </p>
            )}
          </div>
        )}
        <AppProvider onBoot={onBoot}>
          <div className="app">
            <Nav />
            <main className="main">
              <Routes>
                <Route path="/" element={<TopPage />} />
                <Route path="/week/:start" element={<WeekEditor />} />
                <Route path="/recipes" element={<RecipeList />} />
                <Route path="/recipes/new" element={<KeyedRecipeEditor />} />
                <Route path="/recipes/:id" element={<KeyedRecipeEditor />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </main>
          </div>
        </AppProvider>
      </HashRouter>
    </SnackbarProvider>
  );
}
