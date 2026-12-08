/** 判定・合算に使う5栄養素（1食分や1日分の値） */
export interface Nutrients {
  kcal: number;
  prot: number;
  fat: number;
  carb: number;
  nacl: number;
}

export const NUTRIENT_KEYS = ['kcal', 'prot', 'fat', 'carb', 'nacl'] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export const NUTRIENT_META: Record<NutrientKey, { label: string; short: string; unit: string; digits: number }> = {
  kcal: { label: 'エネルギー', short: 'E', unit: 'kcal', digits: 0 },
  prot: { label: 'たんぱく質', short: 'P', unit: 'g', digits: 1 },
  fat: { label: '脂質', short: 'F', unit: 'g', digits: 1 },
  carb: { label: '炭水化物', short: 'C', unit: 'g', digits: 1 },
  nacl: { label: '食塩相当量', short: '塩', unit: 'g', digits: 1 },
};

export const zeroNutrients = (): Nutrients => ({ kcal: 0, prot: 0, fat: 0, carb: 0, nacl: 0 });

/** 成分表 foods テーブルの1行（可食部100g当たり） */
export interface Food {
  id: string;
  grp: number;
  name: string;
  display: string;
  base: string;
  method: string | null;
  skey: string;
  refuse: number | null;
  kcal: number | null;
  water: number | null;
  prot: number | null;
  fat: number | null;
  carb: number | null;
  fib: number | null;
  nacl: number | null;
}

/** アプリで扱う調理法（成分表の表記へ解決する前の抽象的な分類） */
export type CookMethod = '生' | 'ゆで' | '水煮' | '蒸し' | '焼き' | '油いため' | '揚げ' | 'レンジ';
export const COOK_METHODS: CookMethod[] = ['生', 'ゆで', '水煮', '蒸し', '焼き', '油いため', '揚げ', 'レンジ'];

export type Unit = 'g' | 'ml' | '大さじ' | '小さじ' | 'カップ' | '個' | '枚' | '本' | '少々';
export const UNITS: Unit[] = ['g', 'ml', '大さじ', '小さじ', 'カップ', '個', '枚', '本', '少々'];

export interface Ingredient {
  label: string;
  foodId: string | null;
  amount: number;
  unit: Unit;
  /** true: 入力した重量は正味（可食部）。false: 廃棄部込み（購入時の重量） */
  netWeight: boolean;
  /** 手動で選んだ調理法。null なら手順文から自動判定 */
  methodOverride: CookMethod | null;
}

export interface Step {
  text: string;
  photo: Blob | null;
}

export type DishCategory = '主食' | '主菜' | '副菜' | '汁物' | 'デザート' | 'その他';
export const DISH_CATEGORIES: DishCategory[] = ['主食', '主菜', '副菜', '汁物', 'デザート', 'その他'];

export interface Recipe {
  id?: number;
  title: string;
  servings: number;
  ingredients: Ingredient[];
  steps: Step[];
  thumbnail: Blob | null;
  /** 手動タグ */
  tags: string[];
  /** 自動タグ（保存時に計算） */
  autoTags: string[];
  /** 非表示にした自動タグ */
  hiddenTags: string[];
  category: DishCategory;
  /** 1人分の栄養（保存時に計算してキャッシュ） */
  perServing: Nutrients;
  updatedAt?: number;
}

/** 一覧・献立計算用の軽量なレシピ情報（画像や手順を含まない） */
export interface RecipeSummary {
  id: number;
  title: string;
  category: DishCategory;
  tags: string[];
  perServing: Nutrients;
  hasThumb: boolean;
}

export type Meal = 0 | 1 | 2;
export const MEAL_LABELS = ['朝食', '昼食', '夕食'] as const;

export interface MenuItem {
  id: number;
  date: string; // YYYY-MM-DD
  meal: Meal;
  ord: number;
  recipeId: number;
  portion: number;
}

export interface Targets extends Nutrients {}

export interface Profile {
  sex: 'male' | 'female';
  age: number;
  pal: 1 | 2 | 3;
}
