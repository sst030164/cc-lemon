import { call } from './client';
import type {
  DishCategory, Food, Ingredient, Meal, MenuItem, Nutrients, Profile, Recipe, RecipeSummary, Step, Targets, Unit, CookMethod,
} from '../core/types';
import { normalize } from '../core/normalize';

type Row = Record<string, any>;
const q = <T = Row>(sql: string, bind: unknown[] = []) => call<T[]>('query', sql, bind);
const run = (sql: string, bind: unknown[] = []) => call<{ changes: number; lastId: number }>('run', sql, bind);

export async function blobToBytes(b: Blob | null): Promise<Uint8Array | null> {
  return b ? new Uint8Array(await b.arrayBuffer()) : null;
}

export function bytesToBlob(u: Uint8Array | null | undefined): Blob | null {
  if (!u || !u.byteLength) return null;
  const webp = u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50;
  return new Blob([u as BlobPart], { type: webp ? 'image/webp' : 'image/jpeg' });
}

// ---------- 成分表 ----------
export const loadFoods = () => call<Food[]>('foodsAll');
export interface FoodTableDetail {
  id: string;
  title: string;
  columns: { id: string; label: string; unit: string | null }[];
  values: (number | null)[];
}
export const foodDetail = (id: string) => call<FoodTableDetail[]>('foodDetail', id);

// ---------- 設定 ----------
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const r = await q<{ value: string }>('SELECT value FROM settings WHERE key=?', [key]);
  if (!r.length) return fallback;
  try {
    return JSON.parse(r[0].value) as T;
  } catch {
    return fallback;
  }
}
export const setSetting = (key: string, value: unknown) =>
  run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', [key, JSON.stringify(value)]);

export interface TargetSettings {
  profile: Profile;
  overrides: Partial<Targets>;
}

// ---------- レシピ ----------
function toSummary(r: Row): RecipeSummary {
  const tags = [...JSON.parse(r.tags), ...JSON.parse(r.auto_tags).filter((t: string) => !JSON.parse(r.hidden_tags).includes(t))];
  return {
    id: r.id,
    title: r.title,
    category: r.category as DishCategory,
    tags: [...new Set<string>(tags)],
    perServing: JSON.parse(r.per_serving) as Nutrients,
    hasThumb: !!r.has_thumb,
  };
}

export async function listRecipes(): Promise<RecipeSummary[]> {
  const rows = await q(
    `SELECT id,title,category,tags,auto_tags,hidden_tags,per_serving,thumbnail IS NOT NULL AS has_thumb
     FROM recipes ORDER BY updated_at DESC`,
  );
  return rows.map(toSummary);
}

export async function getThumb(id: number): Promise<Blob | null> {
  const r = await q('SELECT thumbnail FROM recipes WHERE id=?', [id]);
  return bytesToBlob(r[0]?.thumbnail);
}

export async function getRecipe(id: number): Promise<Recipe | null> {
  const [r] = await q('SELECT * FROM recipes WHERE id=?', [id]);
  if (!r) return null;
  const ings = await q('SELECT * FROM recipe_ingredients WHERE recipe_id=? ORDER BY ord', [id]);
  const steps = await q('SELECT * FROM recipe_steps WHERE recipe_id=? ORDER BY ord', [id]);
  return {
    id: r.id,
    title: r.title,
    servings: r.servings,
    category: r.category,
    tags: JSON.parse(r.tags),
    autoTags: JSON.parse(r.auto_tags),
    hiddenTags: JSON.parse(r.hidden_tags),
    perServing: JSON.parse(r.per_serving),
    thumbnail: bytesToBlob(r.thumbnail),
    updatedAt: r.updated_at,
    ingredients: ings.map(
      (i): Ingredient => ({
        label: i.label,
        foodId: i.food_id,
        amount: i.amount,
        unit: i.unit as Unit,
        netWeight: !!i.net_weight,
        methodOverride: (i.method_override as CookMethod) ?? null,
      }),
    ),
    steps: steps.map((s): Step => ({ text: s.text, photo: bytesToBlob(s.photo) })),
  };
}

export async function saveRecipe(r: Recipe): Promise<number> {
  const now = Date.now();
  const thumb = await blobToBytes(r.thumbnail);
  const photos = await Promise.all(r.steps.map((s) => blobToBytes(s.photo)));
  const fields = [
    r.title.trim(), r.servings, r.category, JSON.stringify(r.tags), JSON.stringify(r.autoTags),
    JSON.stringify(r.hiddenTags), JSON.stringify(r.perServing), thumb,
  ];
  const stmts: { sql: string; bind?: unknown[] }[] = [];
  let idRef: unknown;
  if (r.id) {
    stmts.push({
      sql: `UPDATE recipes SET title=?,servings=?,category=?,tags=?,auto_tags=?,hidden_tags=?,per_serving=?,thumbnail=?,updated_at=? WHERE id=?`,
      bind: [...fields, now, r.id],
    });
    stmts.push({ sql: 'DELETE FROM recipe_ingredients WHERE recipe_id=?', bind: [r.id] });
    stmts.push({ sql: 'DELETE FROM recipe_steps WHERE recipe_id=?', bind: [r.id] });
    idRef = r.id;
  } else {
    stmts.push({
      sql: `INSERT INTO recipes(title,servings,category,tags,auto_tags,hidden_tags,per_serving,thumbnail,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
      bind: [...fields, now, now],
    });
    idRef = { $lastId: 0 };
  }
  r.ingredients.forEach((i, ord) => {
    stmts.push({
      sql: 'INSERT INTO recipe_ingredients VALUES(?,?,?,?,?,?,?,?)',
      bind: [idRef, ord, i.label.trim(), i.foodId, i.amount, i.unit, i.netWeight ? 1 : 0, i.methodOverride],
    });
    if (i.foodId && i.label.trim()) {
      stmts.push({
        sql: `INSERT INTO food_learn(label,food_id,n,last) VALUES(?,?,1,?)
              ON CONFLICT(label,food_id) DO UPDATE SET n=n+1,last=excluded.last`,
        bind: [normalize(i.label), i.foodId, now],
      });
    }
  });
  r.steps.forEach((s, ord) => {
    stmts.push({ sql: 'INSERT INTO recipe_steps VALUES(?,?,?,?)', bind: [idRef, ord, s.text, photos[ord]] });
  });
  const ids = await call<number[]>('tx', stmts);
  return r.id ?? ids[0];
}

export const deleteRecipe = (id: number) => run('DELETE FROM recipes WHERE id=?', [id]);
export async function recipeUsage(id: number): Promise<number> {
  const [r] = await q('SELECT count(*) AS n FROM menu_items WHERE recipe_id=?', [id]);
  return r?.n ?? 0;
}

/** 入力名から過去に選んだ食品番号（よく使う順） */
export async function learnedFoods(label: string): Promise<string[]> {
  const r = await q<{ food_id: string }>('SELECT food_id FROM food_learn WHERE label=? ORDER BY n DESC, last DESC LIMIT 5', [normalize(label)]);
  return r.map((x) => x.food_id);
}

// ---------- 献立 ----------
export async function menuRange(from: string, to: string): Promise<MenuItem[]> {
  const rows = await q('SELECT * FROM menu_items WHERE date BETWEEN ? AND ? ORDER BY date, meal, ord, id', [from, to]);
  return rows.map((r) => ({ id: r.id, date: r.date, meal: r.meal as Meal, ord: r.ord, recipeId: r.recipe_id, portion: r.portion }));
}

export async function addMenuItem(date: string, meal: Meal, recipeId: number, portion = 1) {
  return run(
    `INSERT INTO menu_items(date,meal,ord,recipe_id,portion)
     VALUES(?,?,(SELECT coalesce(max(ord),-1)+1 FROM menu_items WHERE date=? AND meal=?),?,?)`,
    [date, meal, date, meal, recipeId, portion],
  );
}
export const setPortion = (id: number, portion: number) => run('UPDATE menu_items SET portion=? WHERE id=?', [portion, id]);
export const replaceMenuRecipe = (id: number, recipeId: number) => run('UPDATE menu_items SET recipe_id=? WHERE id=?', [recipeId, id]);
export const deleteMenuItem = (id: number) => run('DELETE FROM menu_items WHERE id=?', [id]);

// ---------- バックアップ ----------
export const exportUserDb = () => call<Uint8Array>('exportUser');
export const importUserDb = (bytes: Uint8Array) => call<boolean>('importUser', bytes);
export const foodsMeta = () => call<{ key: string; value: string }[]>('foodsMeta');
