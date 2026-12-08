import type { Nutrients, NutrientKey, Profile, Targets } from './types';

/**
 * 日本人の食事摂取基準（2025年版）推定エネルギー必要量 (kcal/日)
 * [年齢下限, 男性 I/II/III, 女性 I/II/III]。null は設定なし（II で代用）
 */
const EER: [number, (number | null)[], (number | null)[]][] = [
  [1, [null, 950, null], [null, 900, null]],
  [3, [null, 1300, null], [null, 1250, null]],
  [6, [1350, 1550, 1750], [1250, 1450, 1650]],
  [8, [1600, 1850, 2100], [1500, 1700, 1900]],
  [10, [1950, 2250, 2500], [1850, 2100, 2350]],
  [12, [2300, 2600, 2900], [2150, 2400, 2700]],
  [15, [2500, 2800, 3150], [2050, 2300, 2550]],
  [18, [2250, 2600, 3000], [1700, 1950, 2250]],
  [30, [2350, 2750, 3150], [1750, 2050, 2350]],
  [50, [2250, 2650, 3000], [1650, 1950, 2250]],
  [65, [2100, 2350, 2650], [1550, 1850, 2100]],
  [75, [1850, 2250, null], [1400, 1750, null]],
];

/** 食塩相当量の目標量 (g/日未満) */
function saltTarget(sex: Profile['sex'], age: number): number {
  if (age < 3) return 3.0;
  if (age < 6) return 3.5;
  if (age < 8) return 4.5;
  if (age < 10) return 5.0;
  if (age < 12) return 6.0;
  if (age < 15) return sex === 'male' ? 7.0 : 6.5;
  return sex === 'male' ? 7.5 : 6.5;
}

/** エネルギー比率（目標量の中央付近）: P 15%, F 25%, C 60% */
export const PFC_RATIO = { prot: 0.15, fat: 0.25, carb: 0.6 };

export function targetsFromProfile(p: Profile): Targets {
  const row = [...EER].reverse().find(([min]) => p.age >= min) ?? EER[0];
  const vals = p.sex === 'male' ? row[1] : row[2];
  const kcal = vals[p.pal - 1] ?? vals[1] ?? 2000;
  return {
    kcal,
    prot: Math.round((kcal * PFC_RATIO.prot) / 4),
    fat: Math.round((kcal * PFC_RATIO.fat) / 9),
    carb: Math.round((kcal * PFC_RATIO.carb) / 4),
    nacl: saltTarget(p.sex, p.age),
  };
}

export const DEFAULT_PROFILE: Profile = { sex: 'female', age: 35, pal: 2 };

export type Judge = 'ok' | 'over' | 'under';

/** ±10% 未満なら ok。食塩は上限型の目標量なので超過のみ判定する */
export function judge(key: NutrientKey, value: number, target: number): Judge {
  if (!target) return 'ok';
  const r = (value - target) / target;
  if (key === 'nacl') return r >= 0.1 ? 'over' : 'ok';
  if (r >= 0.1) return 'over';
  if (r <= -0.1) return 'under';
  return 'ok';
}

export function judgeAll(n: Nutrients, t: Targets): Record<NutrientKey, Judge> {
  return {
    kcal: judge('kcal', n.kcal, t.kcal),
    prot: judge('prot', n.prot, t.prot),
    fat: judge('fat', n.fat, t.fat),
    carb: judge('carb', n.carb, t.carb),
    nacl: judge('nacl', n.nacl, t.nacl),
  };
}
