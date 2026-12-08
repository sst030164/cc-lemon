import type { CookMethod, Food } from './types';
import { ingredientNeedles, normalize } from './normalize';

/** 調理動詞 → 調理法。先に書いたものほど優先して照合する（長い語を先に） */
const VERBS: [RegExp, CookMethod][] = [
  [/電子レンジ|レンジ|レンチン/, 'レンジ'],
  [/唐揚げ|から揚げ|からあげ|竜田揚げ|天ぷら|てんぷら|フライ|素揚げ|揚げ焼き|揚げる|揚げ|揚がる/, '揚げ'],
  [/炒め|いため|ソテー|炒る|炒り/, '油いため'],
  [/茹で|ゆで|湯がく|ゆがく|湯通し|下ゆで|ボイル/, 'ゆで'],
  [/煮込|煮る|煮て|煮え|煮立|煮詰|煮含|煮に|に煮|で煮|を煮|と煮|煮/, '水煮'],
  [/蒸し|蒸す|蒸して|蒸らし|ふかす|ふかし/, '蒸し'],
  [/焼き|焼く|焼いて|焼け|グリル|トースト|ロースト|あぶ|炙/, '焼き'],
];

/** 成分表の調理法表記 → アプリの分類 */
export function classifyFoodMethod(m: string | null): CookMethod | null {
  switch (m) {
    case '生':
      return '生';
    case 'ゆで':
      return 'ゆで';
    case '水煮':
      return '水煮';
    case '蒸し':
      return '蒸し';
    case '焼き':
      return '焼き';
    case '油いため':
    case 'ソテー':
      return '油いため';
    case '素揚げ':
    case '天ぷら':
    case 'フライ':
    case 'から揚げ':
    case 'とんかつ':
      return '揚げ';
    case '電子レンジ調理':
      return 'レンジ';
    default:
      return null;
  }
}

const SOUP_WORDS = /汁|スープ|鍋|ポタージュ|シチュー|ポトフ|雑煮|けんちん|味噌汁|みそ汁|すまし|吸い物|ミネストローネ|チゲ|おでん|ラーメン|うどん|そば/;

/** タイトルからみて汁ごと食べる料理か */
export function isSoupDish(title: string): boolean {
  return SOUP_WORDS.test(title);
}

/** 調理動詞を含むが食材・道具名である語（誤判定を防ぐため除去する） */
const NOUNS = /しょうゆ|しょう油|フライパン|フライ返し|ゆず|油揚げ|厚揚げ|生揚げ|揚げ油|焼き豆腐|焼きのり|焼き海苔|炒りごま|いりごま|煮汁|煮干し|蒸し器|焼き色|揚げ玉|天かす/g;

function detectVerb(text: string): CookMethod | null {
  const t = text.replace(NOUNS, '');
  for (const [re, m] of VERBS) if (re.test(t)) return m;
  return null;
}

/** 手順文を「。」などで文に分け、各文の中で最後に出てくる調理法を返す */
function sentenceMethods(step: string): { text: string; method: CookMethod | null }[] {
  return step
    .split(/[。．\n!！]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text) => ({ text, method: detectVerb(text) }));
}

export interface MethodDetection {
  method: CookMethod;
  /** 判定根拠（UIのチップに表示） */
  reason: string;
}

/**
 * 食材ごとの調理法を手順文から推定する。
 * 1) その食材名が含まれる文に調理動詞があれば、最後に出たものを採用
 *    （「茹でてから炒める」なら炒め）。
 *    食材名が無い文でも、直前の文で言及された食材は「それを」「を加えて」の流れで続くとみなす。
 * 2) タイトルが「唐揚げ」「天ぷら」等で、肉・魚介・卵・いも・野菜類なら揚げ
 * 3) どれにも当たらなければ生
 */
export function detectMethod(
  label: string,
  food: Food | undefined,
  steps: string[],
  title: string,
): MethodDetection {
  const needles = ingredientNeedles(label, food?.display);
  let found: MethodDetection | null = null;
  for (let si = 0; si < steps.length; si++) {
    // carry: 直前の文で言及されたが加熱されていない（「玉ねぎを加える。5分煮る。」）
    let carry = false;
    for (const s of sentenceMethods(steps[si])) {
      const n = normalize(s.text);
      const mentioned = needles.some((k) => n.includes(k));
      const continues = carry && (!/を/.test(s.text) || /それ|これ|全体|すべて|全て/.test(s.text));
      if ((mentioned || continues) && s.method) {
        found = { method: s.method, reason: `手順${si + 1}「${s.text.slice(0, 18)}」` };
      }
      carry = mentioned && !s.method;
    }
  }
  if (found) return found;
  const tm = detectVerb(title);
  if (tm === '揚げ' && food && [2, 6, 10, 11, 12].includes(food.grp)) {
    return { method: '揚げ', reason: `料理名「${title}」` };
  }
  return { method: '生', reason: '加熱の記載なし' };
}

/** 調理法が無い場合の代替順 */
const FALLBACK: Record<CookMethod, CookMethod[]> = {
  生: ['生'],
  ゆで: ['ゆで', '水煮', '蒸し', 'レンジ', '生'],
  水煮: ['水煮', 'ゆで', '蒸し', '生'],
  蒸し: ['蒸し', 'レンジ', 'ゆで', '水煮', '生'],
  レンジ: ['レンジ', '蒸し', 'ゆで', '生'],
  焼き: ['焼き', '油いため', '生'],
  油いため: ['油いため', '焼き', '生'],
  揚げ: ['揚げ', '油いため', '焼き', '生'],
};

/** 揚げ物の具体的な表記の優先順（料理名・手順に合わせる） */
function friedPreference(context: string): string[] {
  if (/唐揚げ|から揚げ|からあげ|竜田/.test(context)) return ['から揚げ', '素揚げ', '天ぷら', 'フライ', 'とんかつ'];
  if (/天ぷら|てんぷら/.test(context)) return ['天ぷら', '素揚げ', 'から揚げ', 'フライ'];
  if (/フライ|カツ|かつ/.test(context)) return ['フライ', 'とんかつ', '天ぷら', '素揚げ', 'から揚げ'];
  return ['素揚げ', 'から揚げ', '天ぷら', 'フライ', 'とんかつ'];
}

export interface ResolvedFood {
  /** 計算に使う成分表の品目 */
  food: Food;
  /** 実際に使った調理法（代替後） */
  method: CookMethod;
  /** 生の可食部重量に掛ける重量変化率 */
  yieldRatio: number;
  note?: string;
}

/**
 * 選択した食品（通常は生）と調理法から、計算に使う成分表の品目を決める。
 * soup=true の場合、ゆで・水煮は汁ごと食べるので生で計算する。
 */
export function resolveVariant(
  selected: Food,
  variants: Food[],
  method: CookMethod,
  soup: boolean,
  context = '',
): ResolvedFood {
  // 調理法トークンの無い品目（めし、調味料など）や、すでに調理済みの品目を選んだ場合はそのまま
  const rawLike = selected.method === '生' || (selected.method === null && variants.length > 1);
  if (!rawLike) {
    return { food: selected, method: classifyFoodMethod(selected.method) ?? '生', yieldRatio: 1 };
  }
  let m = method;
  let note: string | undefined;
  if (soup && (m === 'ゆで' || m === '水煮')) {
    m = '生';
    note = '汁物のため生で計算';
  }
  for (const cand of FALLBACK[m]) {
    let pool = variants.filter((v) => classifyFoodMethod(v.method) === cand);
    if (!pool.length) continue;
    if (cand === '揚げ') {
      const pref = friedPreference(context);
      pool = [...pool].sort((a, b) => pref.indexOf(a.method!) - pref.indexOf(b.method!));
    }
    // 括弧付きの特殊品（あめ色たまねぎ等）は後回し
    pool = [...pool].sort((a, b) => Number(/（/.test(a.display)) - Number(/（/.test(b.display)));
    const v = pool[0];
    if (cand === '生') return { food: selected, method: '生', yieldRatio: 1, note: note ?? (m !== '生' ? `${m}の値なし→生で計算` : undefined) };
    return {
      food: v,
      method: cand,
      yieldRatio: estimateYield(selected, v),
      note: note ?? (cand !== m ? `${m}の値なし→${cand}で計算` : undefined),
    };
  }
  return { food: selected, method: '生', yieldRatio: 1, note };
}

/**
 * 重量変化率（調理後重量 ÷ 調理前の可食部重量）を成分表の値から推定する。
 * - 肉・魚介・卵（たんぱく質が溶出しにくい）: たんぱく質の保存から求める
 * - 油を使う調理: 脂質を除いた乾物量の保存から求める（吸油分を除外）
 * - ゆで・水煮など: 乾物量の保存から求め、溶出分として 0.9 を掛ける
 */
export function estimateYield(raw: Food, cooked: Food): number {
  const clamp = (x: number) => Math.min(3.5, Math.max(0.2, x));
  const cm = classifyFoodMethod(cooked.method);
  const pr = raw.prot ?? 0;
  const pc = cooked.prot ?? 0;
  if ([10, 11, 12].includes(raw.grp) && pr >= 3 && pc >= 3) return clamp(pr / pc);
  const wr = raw.water;
  const wc = cooked.water;
  if (wr == null || wc == null) return 1;
  const oily = cm === '油いため' || cm === '揚げ' || cm === '焼き';
  const dryR = 100 - wr - (oily ? (raw.fat ?? 0) : 0);
  const dryC = 100 - wc - (oily ? (cooked.fat ?? 0) : 0);
  if (dryR <= 0.5 || dryC <= 0.5) return 1;
  const r = dryR / dryC;
  return clamp(cm === 'ゆで' || cm === '水煮' ? r * 0.9 : r);
}
