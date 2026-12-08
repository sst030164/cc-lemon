import type { Food } from './types';
import { findAlias, normalize } from './normalize';

/** 成分表の食品をグループ（調理法違い）単位でまとめたインデックス */
export class FoodIndex {
  readonly byId = new Map<string, Food>();
  readonly byBase = new Map<string, Food[]>();
  /** 検索候補（各グループの代表 = 生 / 調理法なし） */
  readonly reps: Food[] = [];
  private repKeys: string[] = [];

  constructor(foods: Food[]) {
    for (const f of foods) {
      this.byId.set(f.id, f);
      const list = this.byBase.get(f.base) ?? [];
      list.push(f);
      this.byBase.set(f.base, list);
    }
    for (const f of foods) {
      // 調理済み品も検索結果に出す（例: 「めし」「ゆで卵」を直接選びたい場合）
      this.reps.push(f);
    }
    this.repKeys = this.reps.map((f) => normalize(f.display));
  }

  get(id: string | null | undefined): Food | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  variants(food: Food): Food[] {
    return this.byBase.get(food.base) ?? [food];
  }

  /** そのグループの「生（未調理）」の品目。なければ自身 */
  rawOf(food: Food): Food {
    const vs = this.variants(food);
    return vs.find((v) => v.method === '生') ?? vs.find((v) => v.method === null) ?? food;
  }

  /**
   * 食材名から候補を検索する。
   * learned: 以前ユーザーがこの入力名で選んだ食品番号（最優先）
   */
  search(query: string, learned: string[] = [], limit = 20): Food[] {
    const q = normalize(query);
    if (!q) return [];
    const alias = findAlias(query);
    const terms = alias ? alias.terms.map(normalize) : [];
    const scored: { f: Food; s: number }[] = [];
    for (let i = 0; i < this.reps.length; i++) {
      const f = this.reps[i];
      const key = this.repKeys[i];
      let s = 0;
      if (key.includes(q)) {
        s += 40 + q.length * 3;
        if (key.startsWith(q)) s += 25;
      } else if (f.skey.includes(q)) {
        s += 30;
      }
      if (terms.length) {
        const hit = terms.filter((t) => key.includes(t)).length;
        if (hit === terms.length) s += 50 + hit * 5;
        else if (hit > 0) s += hit * 8;
      }
      if (s === 0) {
        // 文字の重なりによるあいまい一致（表記ゆれ対策）
        const overlap = [...new Set(q)].filter((c) => key.includes(c)).length;
        if (q.length >= 2 && overlap >= Math.max(2, Math.ceil(q.length * 0.8))) s = overlap * 2;
        else continue;
      }
      if (alias?.prefer === f.id) s += 200;
      const li = learned.indexOf(f.id);
      if (li >= 0) s += 400 - li;
      if (f.method === '生') s += 12;
      else if (f.method === null) s += 8;
      s -= key.length * 0.3;
      scored.push({ f, s });
    }
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, limit).map((x) => x.f);
  }
}
