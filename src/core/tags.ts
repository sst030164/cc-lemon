import type { DishCategory, Nutrients } from './types';
import type { IngredientCalc } from './nutrition';
import { isSoupDish } from './cooking';
import { normalize } from './normalize';

const GROUP_TAG: Record<number, string> = {
  1: '穀類', 2: 'いも', 4: '大豆・豆', 6: '野菜', 7: '果物', 8: 'きのこ', 9: '海藻',
  10: '魚介', 11: '肉', 12: '卵', 13: '乳製品',
};

const STAPLE = /ごはん|ご飯|丼|カレー|チャーハン|炒飯|ピラフ|リゾット|おにぎり|寿司|すし|パスタ|スパゲッティ|うどん|そば|ラーメン|焼きそば|パン|トースト|サンドイッチ|ピザ|お好み焼き|雑炊|粥/;
const DESSERT = /ケーキ|プリン|ゼリー|クッキー|アイス|パフェ|団子|だんご|ようかん|羊羹|大福|タルト|マフィン|スコーン|ムース/;
const SIDE = /サラダ|和え|あえ|おひたし|お浸し|ナムル|漬け|酢の物|きんぴら|煮びたし|マリネ|ピクルス|白和え|ごま和え|浅漬け/;

/** 料理区分の自動判定（タイトル → 主材料の構成） */
export function guessCategory(title: string, items: { grp?: number; grams: number }[]): DishCategory {
  if (isSoupDish(title) && !/ラーメン|うどん|そば/.test(title)) return '汁物';
  if (DESSERT.test(title)) return 'デザート';
  if (STAPLE.test(title)) return '主食';
  if (SIDE.test(title)) return '副菜';
  const byGrp = new Map<number, number>();
  for (const it of items) if (it.grp) byGrp.set(it.grp, (byGrp.get(it.grp) ?? 0) + it.grams);
  const total = [...byGrp.values()].reduce((a, b) => a + b, 0) || 1;
  const share = (gs: number[]) => gs.reduce((a, g) => a + (byGrp.get(g) ?? 0), 0) / total;
  if (share([1]) >= 0.4) return '主食';
  if (share([10, 11, 12]) >= 0.25 || share([4]) >= 0.4) return '主菜';
  if (share([6, 8, 9, 2]) >= 0.4) return '副菜';
  return 'その他';
}

const METHOD_TAG: Record<string, string> = {
  揚げ: '揚げ物', 焼き: '焼き物', 油いため: '炒め物', 水煮: '煮物', 蒸し: '蒸し物', ゆで: 'ゆで料理', レンジ: 'レンジ調理',
};

/**
 * 検索に使う自動タグ。
 * 区分・主材料（食品群と重い食材上位3つ）・調理法・栄養特性・汁物。
 */
export function autoTags(
  title: string,
  category: DishCategory,
  calcItems: IngredientCalc[],
  labels: string[],
  perServing: Nutrients,
): string[] {
  const tags = new Set<string>();
  tags.add(category);
  const withFood = calcItems
    .map((c, i) => ({ c, label: labels[i] }))
    .filter((x) => x.c.resolved && x.c.edibleGrams > 0);
  // 食品群（調味料・油脂・嗜好飲料は除外）
  const grpWeight = new Map<number, number>();
  for (const x of withFood) {
    const g = x.c.resolved!.food.grp;
    grpWeight.set(g, (grpWeight.get(g) ?? 0) + x.c.edibleGrams);
  }
  [...grpWeight.entries()]
    .filter(([g, w]) => GROUP_TAG[g] && w >= 20)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .forEach(([g]) => tags.add(GROUP_TAG[g]));
  // 主な食材名（重い順に3つ、調味料以外）
  withFood
    .filter((x) => ![14, 16, 17].includes(x.c.resolved!.food.grp))
    .sort((a, b) => b.c.edibleGrams - a.c.edibleGrams)
    .slice(0, 3)
    .forEach((x) => {
      const name = x.label.replace(/[（(].*$/, '').trim();
      if (name && name.length <= 10) tags.add(name);
    });
  // 調理法（重量の大きい食材の加熱法）
  const methodW = new Map<string, number>();
  for (const x of withFood) {
    const m = x.c.method;
    if (m !== '生') methodW.set(m, (methodW.get(m) ?? 0) + x.c.edibleGrams);
  }
  [...methodW.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2)
    .forEach(([m]) => METHOD_TAG[m] && tags.add(METHOD_TAG[m]));
  if (/唐揚げ|から揚げ|天ぷら|フライ|カツ/.test(title)) tags.add('揚げ物');
  if (isSoupDish(title)) tags.add('汁物');
  // 栄養特性
  if (perServing.prot >= 20) tags.add('高たんぱく');
  if (perServing.kcal > 0 && perServing.kcal <= 150 && category !== '主食') tags.add('低カロリー');
  if (perServing.kcal >= 600) tags.add('ボリューム');
  if (perServing.nacl > 0 && perServing.nacl <= 1.0 && category !== 'デザート') tags.add('減塩');
  if (perServing.nacl >= 3.0) tags.add('塩分多め');
  return [...tags];
}

/** タイトル・タグを対象にしたレシピ検索のスコア（0 は不一致） */
export function recipeMatchScore(query: string, title: string, tags: string[]): number {
  const words = query.split(/[\s　]+/).map(normalize).filter(Boolean);
  if (!words.length) return 1;
  const t = normalize(title);
  const tg = tags.map(normalize);
  let score = 0;
  for (const w of words) {
    if (t.startsWith(w)) score += 5;
    else if (t.includes(w)) score += 3;
    else if (tg.some((x) => x === w)) score += 2;
    else if (tg.some((x) => x.includes(w))) score += 1;
    else return 0;
  }
  return score;
}
