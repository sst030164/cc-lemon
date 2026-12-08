import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { initDb } from './db/client';
import * as repo from './db/repo';
import { FoodIndex } from './core/foodSearch';
import type { RecipeSummary, Targets } from './core/types';
import { DEFAULT_PROFILE, targetsFromProfile } from './core/targets';

interface AppState {
  foods: FoodIndex;
  recipes: RecipeSummary[];
  recipeMap: Map<number, RecipeSummary>;
  refreshRecipes: () => Promise<void>;
  settings: repo.TargetSettings;
  targets: Targets;
  saveSettings: (s: repo.TargetSettings) => Promise<void>;
  persistent: boolean;
}

const Ctx = createContext<AppState | null>(null);
export const useApp = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider がありません');
  return v;
};

export function computeTargets(s: repo.TargetSettings): Targets {
  return { ...targetsFromProfile(s.profile), ...Object.fromEntries(Object.entries(s.overrides).filter(([, v]) => v != null && !Number.isNaN(v))) };
}

export type BootState = { phase: 'loading'; message: string } | { phase: 'error'; message: string } | { phase: 'ready' };

export function AppProvider({ children, onBoot }: { children: ReactNode; onBoot: (s: BootState) => void }) {
  const [foods, setFoods] = useState<FoodIndex | null>(null);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [settings, setSettings] = useState<repo.TargetSettings>({ profile: DEFAULT_PROFILE, overrides: {} });
  const [persistent, setPersistent] = useState(true);

  const refreshRecipes = useCallback(async () => setRecipes(await repo.listRecipes()), []);

  useEffect(() => {
    (async () => {
      try {
        onBoot({ phase: 'loading', message: '成分表データベースを準備しています…' });
        const r = await initDb();
        setPersistent(r.persistent);
        const list = await repo.loadFoods();
        setFoods(new FoodIndex(list));
        setSettings(await repo.getSetting('targets', { profile: DEFAULT_PROFILE, overrides: {} }));
        await refreshRecipes();
        onBoot({ phase: 'ready' });
      } catch (e: any) {
        console.error(e);
        onBoot({ phase: 'error', message: String(e?.message ?? e) });
      }
    })();
  }, [refreshRecipes, onBoot]);

  const saveSettings = useCallback(async (s: repo.TargetSettings) => {
    setSettings(s);
    await repo.setSetting('targets', s);
  }, []);

  const value = useMemo<AppState | null>(
    () =>
      foods && {
        foods,
        recipes,
        recipeMap: new Map(recipes.map((r) => [r.id, r])),
        refreshRecipes,
        settings,
        targets: computeTargets(settings),
        saveSettings,
        persistent,
      },
    [foods, recipes, refreshRecipes, settings, saveSettings, persistent],
  );
  if (!value) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
