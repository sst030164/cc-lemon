import type { CookMethod, Food, Ingredient, Nutrients } from './types';
import { NUTRIENT_KEYS, zeroNutrients } from './types';
import { detectMethod, isSoupDish, resolveVariant, type ResolvedFood } from './cooking';
import { toGrams } from './units';
import type { FoodIndex } from './foodSearch';

export interface IngredientCalc {
  /** 入力分量を g に換算した値（換算不可なら null） */
  grams: number | null;
  /** 可食部重量 g（調理前） */
  edibleGrams: number;
  /** 調理後重量 g（成分値を掛ける重量） */
  cookedGrams: number;
  detected: CookMethod;
  detectedReason: string;
  /** 実際に使った調理法（手動指定・代替を反映） */
  method: CookMethod;
  resolved: ResolvedFood | null;
  nutrients: Nutrients;
  warning?: string;
  /** 他の食材の成分値に含まれるため計算から除外した理由 */
  excluded?: string;
}

export interface RecipeCalc {
  soup: boolean;
  items: IngredientCalc[];
  total: Nutrients;
  perServing: Nutrients;
}

function foodNutrients(f: Food, grams: number): Nutrients {
  const r = grams / 100;
  return {
    kcal: (f.kcal ?? 0) * r,
    prot: (f.prot ?? 0) * r,
    fat: (f.fat ?? 0) * r,
    carb: (f.carb ?? 0) * r,
    nacl: (f.nacl ?? 0) * r,
  };
}

export function addNutrients(a: Nutrients, b: Nutrients, k = 1): Nutrients {
  const o = { ...a };
  for (const key of NUTRIENT_KEYS) o[key] += b[key] * k;
  return o;
}

export function scaleNutrients(a: Nutrients, k: number): Nutrients {
  const o = zeroNutrients();
  for (const key of NUTRIENT_KEYS) o[key] = a[key] * k;
  return o;
}

/**
 * レシピ全体の栄養を計算する。
 *  1. 分量を g に換算
 *  2. 廃棄部込みの場合は生の廃棄率を引いて可食部重量に
 *  3. 手順文から調理法を判定し、成分表の調理済み品目を選ぶ（汁物は生扱い）
 *  4. 可食部重量 × 重量変化率 = 調理後重量 に、その品目の100g当たり成分を掛ける
 */
export function calcRecipe(
  index: FoodIndex,
  title: string,
  servings: number,
  ingredients: Ingredient[],
  steps: string[],
): RecipeCalc {
  const soup = isSoupDish(title);
  const context = `${title} ${steps.join(' ')}`;
  const items = ingredients.map((ing): IngredientCalc => {
    const selected = index.get(ing.foodId);
    const grams = toGrams(ing.amount, ing.unit, ing.label, selected);
    const det = detectMethod(ing.label, selected, steps, title);
    const method = ing.methodOverride ?? det.method;
    if (!selected) {
      return {
        grams, edibleGrams: 0, cookedGrams: 0,
        detected: det.method, detectedReason: det.reason, method,
        resolved: null, nutrients: zeroNutrients(),
        warning: ing.label.trim() && !/^水$|^湯$|^お湯$/.test(ing.label.trim()) ? '成分表の食品が未選択' : undefined,
      };
    }
    // 生を選んだ場合は調理法に応じて調理済み品目へ解決。調理済み品を直接選んだ場合はそのまま
    const base = selected;
    const g = grams ?? 0;
    const refuse = ing.netWeight ? 0 : (base.refuse ?? 0);
    const edible = g * (1 - refuse / 100);
    const resolved = resolveVariant(base, index.variants(base), method, soup, context);
    const cooked = edible * resolved.yieldRatio;
    return {
      grams,
      edibleGrams: edible,
      cookedGrams: cooked,
      detected: det.method,
      detectedReason: det.reason,
      method: resolved.method,
      resolved,
      nutrients: foodNutrients(resolved.food, cooked),
      warning: grams == null ? 'g換算できない単位です（gで入力してください）' : undefined,
    };
  });
  excludeIncluded(items, ingredients, steps);
  const total = items.reduce((acc, it) => addNutrients(acc, it.nutrients), zeroNutrients());
  const perServing = scaleNutrients(total, 1 / Math.max(1, servings || 1));
  return { soup, items, total, perServing };
}

/** 衣・吸油・下味まで含んだ値で収載されている揚げ物 */
const COATED_FRY = ['から揚げ', '天ぷら', 'フライ', 'とんかつ'];

/**
 * 成分表の「から揚げ」「天ぷら」「フライ」「とんかつ」は衣・吸油・下味を含んだ値、
 * 「素揚げ」は吸油を含んだ値で収載されている。同じレシピに入力された
 * 揚げ油・衣の粉・下味の調味料を重ねて数えないよう除外する。
 */
function excludeIncluded(items: IngredientCalc[], ingredients: Ingredient[], steps: string[]) {
  const fried = items.filter((it) => it.resolved && it.resolved.method === '揚げ');
  if (!fried.length) return;
  const coated = fried.find((it) => COATED_FRY.includes(it.resolved!.food.method ?? ''));
  const anyFried = fried[0];
  const name = (it: IngredientCalc) => it.resolved!.food.method;
  const sentences = steps.flatMap((s) => s.split(/[。．\n]/));
  items.forEach((it, i) => {
    if (!it.resolved || fried.includes(it)) return;
    const f = it.resolved.food;
    const label = ingredients[i].label;
    let reason: string | undefined;
    if (f.grp === 14 && it.method !== '油いため' && it.method !== '焼き') {
      reason = `揚げ油の吸油分は「${name(coated ?? anyFried)}」の値に含む`;
    } else if (coated && (f.grp === 1 || f.grp === 2 || f.grp === 12) && /粉|でん粉|パン粉|卵|たまご/.test(label + f.display)) {
      const used = sentences.some((s) => s.includes(label) && /まぶ|付け|つけ|衣|はたい|からめ/.test(s));
      if (used || /粉|でん粉/.test(f.display)) reason = `衣は「${name(coated)}」の値に含む`;
    } else if (coated && (f.grp === 16 || f.grp === 17)) {
      const marinade = sentences.some((s) => s.includes(label) && /下味|漬け|もみ込|揉み込|まぶし/.test(s));
      if (marinade) reason = `下味は「${name(coated)}」の値に含む`;
    }
    if (reason) {
      it.excluded = reason;
      it.nutrients = zeroNutrients();
    }
  });
}

export function round(n: number, digits: number): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}
