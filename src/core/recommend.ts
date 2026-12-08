import type { DishCategory, Meal, Nutrients, NutrientKey, RecipeSummary, Targets } from './types';
import { NUTRIENT_KEYS, NUTRIENT_META } from './types';
import { addNutrients } from './nutrition';
import { judge } from './targets';

/** 目標からのずれ（正規化二乗誤差）。±10%以内はほぼ無視できるよう緩く扱う */
export function deviation(n: Nutrients, t: Targets): number {
  let d = 0;
  for (const k of NUTRIENT_KEYS) {
    if (!t[k]) continue;
    let r = (n[k] - t[k]) / t[k];
    if (k === 'nacl' && r < 0) r = 0; // 食塩は少ない分には問題なし
    const w = k === 'kcal' ? 2 : 1;
    const ex = Math.max(0, Math.abs(r) - 0.05); // 誤差5%以内は0扱い
    d += w * ex * ex;
  }
  return d;
}

export interface DayDish {
  meal: Meal;
  itemId: number;
  recipe: RecipeSummary;
  portion: number;
}

export interface Suggestion {
  kind: 'replace' | 'add' | 'remove' | 'portion';
  meal: Meal;
  /** replace / remove / portion の対象 */
  itemId?: number;
  from?: RecipeSummary;
  to?: RecipeSummary;
  portion?: number;
  before: number;
  after: number;
  totalAfter: Nutrients;
  text: string;
}

function fmtDiff(before: Nutrients, after: Nutrients, t: Targets): string {
  const parts: string[] = [];
  for (const k of NUTRIENT_KEYS) {
    const jb = judge(k, before[k], t[k]);
    const ja = judge(k, after[k], t[k]);
    if (jb !== 'ok' && ja === 'ok') parts.push(`${NUTRIENT_META[k].label}が目標内に`);
  }
  const dk = Math.round(after.kcal - before.kcal);
  parts.unshift(`${dk >= 0 ? '+' : ''}${dk}kcal`);
  return parts.join('・');
}

/** 不足・超過している栄養素の一覧 */
export function problems(n: Nutrients, t: Targets): { key: NutrientKey; kind: 'over' | 'under'; ratio: number }[] {
  return NUTRIENT_KEYS.flatMap((k) => {
    const j = judge(k, n[k], t[k]);
    return j === 'ok' ? [] : [{ key: k, kind: j, ratio: t[k] ? n[k] / t[k] : 0 }];
  });
}

const MEAL_SHARE = [0.25, 0.35, 0.4];

/**
 * 1日の献立に対するレコメンド。
 * - 超過がある場合: 各料理を他レシピへ差し替え／量を減らす／削除 した結果を評価
 * - 不足がある場合: 各食事へレシピを追加した結果を評価
 * いずれも評価関数 deviation が最も下がる上位を返す。差し替えは同じ料理区分を優先。
 */
export function recommend(
  dishes: DayDish[],
  total: Nutrients,
  targets: Targets,
  recipes: RecipeSummary[],
  limit = 5,
): Suggestion[] {
  const before = deviation(total, targets);
  const probs = problems(total, targets);
  const hasOver = probs.some((p) => p.kind === 'over');
  const hasUnder = probs.some((p) => p.kind === 'under');
  const out: Suggestion[] = [];
  const usedIds = new Set(dishes.map((d) => d.recipe.id));
  const sameCat = (a: DishCategory, b: DishCategory) => a === b;

  if (hasOver || (hasUnder && dishes.length)) {
    for (const d of dishes) {
      const contrib: Nutrients = { ...d.recipe.perServing };
      const without = addNutrients(total, contrib, -d.portion);
      // 差し替え
      for (const r of recipes) {
        if (r.id === d.recipe.id || usedIds.has(r.id)) continue;
        const after = addNutrients(without, r.perServing, 1);
        let score = deviation(after, targets);
        if (!sameCat(r.category, d.recipe.category)) score += 0.08; // 区分が違う差し替えは控えめに
        if (score < before - 0.005) {
          out.push({
            kind: 'replace', meal: d.meal, itemId: d.itemId, from: d.recipe, to: r,
            before, after: score, totalAfter: after,
            text: `「${d.recipe.title}」→「${r.title}」（${fmtDiff(total, after, targets)}）`,
          });
        }
      }
      // 量の調整（超過時は減らす、不足時は増やす）
      for (const p of hasOver ? [0.5, 0.75] : [1.5, 2]) {
        if (p === d.portion) continue;
        const after = addNutrients(without, contrib, p);
        const score = deviation(after, targets);
        if (score < before - 0.005) {
          out.push({
            kind: 'portion', meal: d.meal, itemId: d.itemId, from: d.recipe, portion: p,
            before, after: score + 0.01, totalAfter: after,
            text: `「${d.recipe.title}」を${p}人前に（${fmtDiff(total, after, targets)}）`,
          });
        }
      }
      if (hasOver) {
        const score = deviation(without, targets);
        if (score < before - 0.005) {
          out.push({
            kind: 'remove', meal: d.meal, itemId: d.itemId, from: d.recipe,
            before, after: score + 0.06, totalAfter: without,
            text: `「${d.recipe.title}」をやめる（${fmtDiff(total, without, targets)}）`,
          });
        }
      }
    }
  }

  if (hasUnder) {
    // 追加する食事: 目標配分に対して最も足りない食事
    const mealKcal = [0, 0, 0];
    for (const d of dishes) mealKcal[d.meal] += d.recipe.perServing.kcal * d.portion;
    const meal = ([0, 1, 2] as Meal[]).sort(
      (a, b) => mealKcal[a] - targets.kcal * MEAL_SHARE[a] - (mealKcal[b] - targets.kcal * MEAL_SHARE[b]),
    )[0];
    const mealCats = new Set(dishes.filter((d) => d.meal === meal).map((d) => d.recipe.category));
    for (const r of recipes) {
      if (usedIds.has(r.id)) continue;
      const after = addNutrients(total, r.perServing, 1);
      let score = deviation(after, targets);
      if (mealCats.has(r.category) && r.category !== '副菜') score += 0.05; // 同じ食事に主食が2品などを避ける
      if (score < before - 0.005) {
        out.push({
          kind: 'add', meal, to: r, before, after: score, totalAfter: after,
          text: `${['朝食', '昼食', '夕食'][meal]}に「${r.title}」を追加（${fmtDiff(total, after, targets)}）`,
        });
      }
    }
  }

  out.sort((a, b) => a.after - b.after);
  // 同じレシピばかり並ばないよう重複を間引く
  const seen = new Set<string>();
  return out.filter((s) => {
    const key = s.kind === 'replace' || s.kind === 'add' ? `${s.kind}:${s.to!.id}:${s.itemId ?? ''}` : `${s.kind}:${s.from?.id}:${s.portion ?? ''}`;
    const k2 = s.to ? `to:${s.to.id}` : key;
    if (seen.has(key) || seen.has(k2)) return false;
    seen.add(key);
    seen.add(k2);
    return true;
  }).slice(0, limit);
}
