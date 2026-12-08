import { describe, expect, it, beforeAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FoodIndex } from './foodSearch';
import { calcRecipe } from './nutrition';
import { detectMethod, isSoupDish } from './cooking';
import { ALIASES, normalize } from './normalize';
import { judge, targetsFromProfile } from './targets';
import { recommend } from './recommend';
import { autoTags, guessCategory } from './tags';
import { toGrams } from './units';
import type { Food, Ingredient, RecipeSummary } from './types';
import { firstWeekOfMonth, weekMonth, ymd } from './dates';

const DB = 'public/foods.sqlite.gz';
let index: FoodIndex;

beforeAll(() => {
  if (!existsSync(DB)) throw new Error('先に npm run build:db を実行してください');
  const dir = mkdtempSync(join(tmpdir(), 'foods-'));
  const file = join(dir, 'f.sqlite');
  writeFileSync(file, gunzipSync(readFileSync(DB)));
  const db = new DatabaseSync(file, { readOnly: true });
  const foods = db.prepare('SELECT id,grp,name,display,base,method,skey,refuse,kcal,water,prot,fat,carb,fib,nacl FROM foods').all() as unknown as Food[];
  index = new FoodIndex(foods);
});

const ing = (label: string, foodId: string | null, amount: number, unit: Ingredient['unit'] = 'g', extra: Partial<Ingredient> = {}): Ingredient => ({
  label, foodId, amount, unit, netWeight: false, methodOverride: null, ...extra,
});

describe('成分表データ', () => {
  it('2,538品目が読み込まれる', () => {
    expect(index.byId.size).toBe(2538);
  });
  it('通称辞書の既定食品がすべて存在する', () => {
    for (const a of ALIASES) if (a.prefer) expect(index.get(a.prefer), a.keys[0]).toBeDefined();
  });
});

describe('食材検索', () => {
  it.each([
    ['鶏もも肉', '11221'],
    ['玉ねぎ', '06153'],
    ['ブロッコリー', '06263'],
    ['しょうゆ', '17007'],
    ['ごはん', '01088'],
    ['卵', '12004'],
    ['にんじん', '06212'],
  ])('%s → %s', (q, id) => {
    expect(index.search(q)[0]?.id).toBe(id);
  });
  it('学習済みの対応を最優先する', () => {
    expect(index.search('鶏もも', ['11224'])[0].id).toBe('11224');
  });
});

describe('調理法の判定', () => {
  const broc = () => index.get('06263');
  it('手順の茹でるを拾う', () => {
    expect(detectMethod('ブロッコリー', broc(), ['ブロッコリーを小房に分け、塩を入れた湯で2分茹でる。'], 'ブロッコリーのサラダ').method).toBe('ゆで');
  });
  it('最後に施した加熱を採用（茹でてから炒める）', () => {
    expect(detectMethod('ブロッコリー', broc(), ['ブロッコリーを下茹でする。', 'フライパンでブロッコリーを炒める。'], '炒め物').method).toBe('油いため');
  });
  it('直前の文で入れた食材に続く加熱を適用', () => {
    expect(detectMethod('玉ねぎ', index.get('06153'), ['鍋に玉ねぎを加える。5分煮る。'], 'スープ').method).toBe('水煮');
  });
  it('料理名の唐揚げを肉に適用', () => {
    expect(detectMethod('鶏もも肉', index.get('11221'), ['鶏肉を一口大に切り、下味をつける。'], '鶏の唐揚げ').method).toBe('揚げ');
  });
  it('油揚げを「揚げる」と誤判定しない', () => {
    expect(detectMethod('わかめ', index.get('09044'), ['油揚げとわかめを入れる'], 'みそ汁').method).toBe('生');
  });
  it('汁物の判定', () => {
    expect(isSoupDish('豆腐とわかめの味噌汁')).toBe(true);
    expect(isSoupDish('鶏の唐揚げ')).toBe(false);
  });
});

describe('栄養計算', () => {
  it('廃棄率を引いた可食部で計算する（ブロッコリー 生 100g → 廃棄35%）', () => {
    const r = calcRecipe(index, 'ブロッコリー', 1, [ing('ブロッコリー', '06263', 100)], []);
    expect(r.items[0].edibleGrams).toBeCloseTo(65);
    expect(r.perServing.kcal).toBeCloseTo(37 * 0.65, 1);
  });
  it('正味重量入力なら廃棄率を引かない', () => {
    const r = calcRecipe(index, 'ブロッコリー', 1, [ing('ブロッコリー', '06263', 100, 'g', { netWeight: true })], []);
    expect(r.items[0].edibleGrams).toBeCloseTo(100);
  });
  it('茹でた場合はゆでの成分値と重量変化率で計算する', () => {
    const r = calcRecipe(index, 'ブロッコリーのおひたし', 1, [ing('ブロッコリー', '06263', 100)], ['ブロッコリーを茹でる']);
    const it0 = r.items[0];
    expect(it0.resolved?.food.id).toBe('06264');
    expect(it0.resolved!.yieldRatio).toBeGreaterThan(0.9);
    expect(it0.resolved!.yieldRatio).toBeLessThan(1.5);
  });
  it('汁物ではゆで・水煮を生で計算する', () => {
    const r = calcRecipe(index, '大根の味噌汁', 1, [ing('大根', '06132', 100)], ['大根を煮る']);
    expect(r.items[0].method).toBe('生');
    expect(r.items[0].resolved?.food.id).toBe('06132');
  });
  it('肉を焼くと重量が減る（たんぱく質保存）', () => {
    const r = calcRecipe(index, 'チキンソテー', 1, [ing('鶏もも肉', '11221', 100)], ['鶏もも肉を皮目から焼く']);
    expect(r.items[0].resolved?.food.id).toBe('11222');
    expect(r.items[0].cookedGrams).toBeGreaterThan(55);
    expect(r.items[0].cookedGrams).toBeLessThan(75);
  });
  it('人数で割って1人分にする', () => {
    const r = calcRecipe(index, 'ごはん', 2, [ing('ごはん', '01088', 300)], []);
    expect(r.perServing.kcal).toBeCloseTo(156 * 1.5, 0);
  });
  it('大さじ換算', () => {
    expect(toGrams(1, '大さじ', 'しょうゆ')).toBe(18);
    expect(toGrams(2, '小さじ', '砂糖')).toBe(6);
    expect(toGrams(1, '個', '卵')).toBe(60);
  });
});

describe('目標値と判定', () => {
  it('食事摂取基準から目標を算出', () => {
    const t = targetsFromProfile({ sex: 'male', age: 40, pal: 2 });
    expect(t.kcal).toBe(2750);
    expect(t.nacl).toBe(7.5);
  });
  it('±10%未満は ok、以上は over/under。食塩は超過のみ', () => {
    expect(judge('kcal', 2150, 2000)).toBe('ok');
    expect(judge('kcal', 2200, 2000)).toBe('over');
    expect(judge('kcal', 1800, 2000)).toBe('under');
    expect(judge('nacl', 3, 7.5)).toBe('ok');
    expect(judge('nacl', 8.3, 7.5)).toBe('over');
  });
});

describe('レコメンド', () => {
  const R = (id: number, title: string, category: RecipeSummary['category'], kcal: number, prot: number, fat: number, carb: number, nacl: number): RecipeSummary =>
    ({ id, title, category, tags: [], hasThumb: false, perServing: { kcal, prot, fat, carb, nacl } });
  const t = { kcal: 2000, prot: 75, fat: 56, carb: 300, nacl: 6.5 };
  const recipes = [
    R(1, 'ごはん', '主食', 234, 3.8, 0.5, 55, 0),
    R(2, '鶏の唐揚げ', '主菜', 600, 30, 40, 20, 2.5),
    R(3, '鮭の塩焼き', '主菜', 180, 22, 8, 0.5, 1.2),
    R(4, 'みそ汁', '汁物', 40, 3, 1, 4, 1.5),
    R(5, '冷奴', '副菜', 80, 7, 5, 2, 0.5),
  ];
  it('超過時は高カロリーの料理を低い同区分へ差し替える提案が出る', () => {
    const dishes = [
      { meal: 2 as const, itemId: 10, recipe: recipes[1], portion: 2 },
      { meal: 2 as const, itemId: 11, recipe: recipes[0], portion: 3 },
      { meal: 1 as const, itemId: 12, recipe: recipes[1], portion: 1.5 },
    ];
    const total = { kcal: 600 * 3.5 + 234 * 3, prot: 30 * 3.5 + 3.8 * 3, fat: 40 * 3.5 + 1.5, carb: 20 * 3.5 + 165, nacl: 2.5 * 3.5 };
    const s = recommend(dishes, total, t, recipes);
    expect(s.length).toBeGreaterThan(0);
    expect(s[0].after).toBeLessThan(s[0].before);
    expect(s.some((x) => x.from?.title === '鶏の唐揚げ')).toBe(true);
  });
  it('不足時は追加の提案が出る', () => {
    const dishes = [{ meal: 0 as const, itemId: 1, recipe: recipes[0], portion: 1 }];
    const s = recommend(dishes, recipes[0].perServing, t, recipes);
    expect(s.some((x) => x.kind === 'add' || x.kind === 'portion' || x.kind === 'replace')).toBe(true);
  });
});

describe('自動タグ', () => {
  it('唐揚げに区分・主材料・揚げ物・高たんぱくが付く', () => {
    const ings = [ing('鶏もも肉', '11221', 500), ing('しょうゆ', '17007', 2, '大さじ'), ing('片栗粉', '02034', 4, '大さじ'), ing('サラダ油', '14006', 30)];
    const steps = ['鶏もも肉を一口大に切り、しょうゆで下味をつける。', '片栗粉をまぶし、170℃の油で揚げる。'];
    const r = calcRecipe(index, '鶏の唐揚げ', 2, ings, steps);
    const cat = guessCategory('鶏の唐揚げ', r.items.map((c) => ({ grp: c.resolved?.food.grp, grams: c.edibleGrams })));
    expect(cat).toBe('主菜');
    const tags = autoTags('鶏の唐揚げ', cat, r.items, ings.map((i) => i.label), r.perServing);
    expect(tags).toContain('主菜');
    expect(tags).toContain('肉');
    expect(tags).toContain('揚げ物');
    expect(tags).toContain('高たんぱく');
    expect(r.items[0].resolved?.food.id).toBe('11289'); // から揚げ
    // から揚げの値は衣・吸油・下味を含むので、片栗粉・揚げ油・しょうゆは除外される
    expect(r.items[1].excluded).toBeDefined();
    expect(r.items[2].excluded).toBeDefined();
    expect(r.items[3].excluded).toBeDefined();
    expect(r.perServing.kcal).toBeGreaterThan(450);
    expect(r.perServing.kcal).toBeLessThan(600);
  });
});

describe('日付', () => {
  it('年月の最初の週は1日を含む日曜始まり', () => {
    expect(ymd(firstWeekOfMonth(2026, 12))).toBe('2026-11-29');
    expect(weekMonth(firstWeekOfMonth(2026, 12)).month).toBe(12);
  });
  it('normalize', () => {
    expect(normalize('ブロッコリー（生）')).toBe('ぶろっこりー生');
  });
});
