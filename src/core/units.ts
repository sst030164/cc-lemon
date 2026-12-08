import type { Food, Unit } from './types';
import { normalize } from './normalize';

/** 大さじ1(15ml)あたりの重量 g。女子栄養大学「調味料の重量表」等で一般的な値 */
const TBSP_G: [string[], number][] = [
  [['しょうゆ', '醤油', 'みそ', '味噌', 'みりん', '食塩', '塩', 'ケチャップ', 'はちみつ', '蜂蜜', 'ぽん酢', 'めんつゆ', 'オイスター'], 18],
  [['砂糖', '上白糖', '三温糖', '小麦粉', '薄力粉', '強力粉', '片栗粉', 'かたくり', 'でん粉'], 9],
  [['グラニュー'], 12],
  [['油', 'オリーブ', 'バター', 'マヨネーズ'], 12],
  [['酒', '酢', '水', 'だし', '牛乳', 'ワイン'], 15],
  [['パン粉'], 3],
  [['ごま', '胡麻'], 9],
  [['こしょう', '胡椒'], 6],
  [['顆粒', 'だしの素', 'ほんだし', 'コンソメ', 'がらスープ'], 9],
];

/** 1個・1枚・1本あたりの目安重量 g（廃棄部込み） */
const PIECE_G: [string[], number][] = [
  [['卵', 'たまご', '玉子', '鶏卵'], 60],
  [['うずら'], 12],
  [['玉ねぎ', 'たまねぎ'], 200],
  [['にんじん', '人参'], 150],
  [['じゃがいも', 'じゃが芋'], 150],
  [['トマト'], 150],
  [['ミニトマト'], 10],
  [['なす', '茄子'], 80],
  [['ピーマン'], 35],
  [['きゅうり', '胡瓜'], 100],
  [['ブロッコリー'], 250],
  [['キャベツ'], 1000],
  [['白菜', 'はくさい'], 2000],
  [['大根', 'だいこん'], 1000],
  [['長ねぎ', 'ねぎ'], 100],
  [['にんにく'], 6],
  [['しょうが', '生姜'], 15],
  [['レモン'], 100],
  [['りんご'], 300],
  [['バナナ'], 150],
  [['食パン'], 60],
  [['ベーコン'], 17],
  [['ハム'], 10],
  [['ウインナー', 'ソーセージ'], 20],
  [['油揚げ'], 30],
  [['豆腐'], 300],
  [['しいたけ', '椎茸'], 15],
  [['鶏もも', 'もも肉'], 250],
  [['鶏むね', 'むね肉'], 250],
  [['ささみ'], 50],
  [['鮭', 'さけ', 'サーモン', 'さば', 'ぶり', 'たら'], 80],
  [['えび', '海老'], 20],
  [['のり', '海苔'], 3],
  [['スライスチーズ', 'チーズ'], 18],
  [['ごはん', 'ご飯'], 150],
];

function lookup(table: [string[], number][], label: string, food?: Food): number | null {
  const n = normalize(label) + (food ? normalize(food.display) : '');
  for (const [keys, g] of table) {
    if (keys.some((k) => n.includes(normalize(k)))) return g;
  }
  return null;
}

/** 入力の分量を g に換算する。換算できない場合 null */
export function toGrams(amount: number, unit: Unit, label: string, food?: Food): number | null {
  if (!Number.isFinite(amount) || amount < 0) return null;
  switch (unit) {
    case 'g':
      return amount;
    case 'ml':
      return amount * ((lookup(TBSP_G, label, food) ?? 15) / 15);
    case '大さじ':
      return amount * (lookup(TBSP_G, label, food) ?? 15);
    case '小さじ':
      return amount * ((lookup(TBSP_G, label, food) ?? 15) / 3);
    case 'カップ':
      return amount * ((lookup(TBSP_G, label, food) ?? 15) * (200 / 15));
    case '少々':
      return 0.5;
    case '個':
    case '枚':
    case '本': {
      const g = lookup(PIECE_G, label, food);
      return g == null ? null : amount * g;
    }
  }
}
