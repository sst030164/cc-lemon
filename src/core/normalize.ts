/** 文字列正規化と、食材の通称 → 成分表表記の辞書 */

export function kataToHira(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** 全角英数→半角、カタカナ→ひらがな、記号・空白除去、小文字化 */
export function normalize(s: string): string {
  const half = s.normalize('NFKC');
  return kataToHira(half)
    .toLowerCase()
    .replace(/[<>()（）［］\[\]・、,.\s　「」『』【】＜＞]/g, '');
}

/**
 * 通称辞書。
 * keys: ユーザーが入力しがちな表記（正規化後に部分一致）
 * terms: 成分表の食品名を絞り込む検索語（すべてを含むものを優先）
 * prefer: その通称で最初に提示する既定の食品番号
 */
export interface Alias {
  keys: string[];
  terms: string[];
  prefer?: string;
}

export const ALIASES: Alias[] = [
  // 肉
  { keys: ['鶏もも', 'とりもも', '鶏モモ', 'もも肉'], terms: ['にわとり', '若どり', 'もも'], prefer: '11221' },
  { keys: ['鶏むね', 'とりむね', '鶏胸', 'むね肉'], terms: ['にわとり', '若どり', 'むね'], prefer: '11219' },
  { keys: ['ささみ', 'ササミ', '笹身'], terms: ['にわとり', 'ささみ'], prefer: '11227' },
  { keys: ['手羽元', '手羽先', '手羽'], terms: ['にわとり', '手羽'], prefer: '11218' },
  { keys: ['鶏ひき', '鶏挽', '鶏ミンチ', 'とりひき'], terms: ['にわとり', 'ひき肉'], prefer: '11230' },
  { keys: ['鶏肉', '鶏', 'とり肉', 'チキン'], terms: ['にわとり'], prefer: '11221' },
  { keys: ['豚バラ', '豚ばら', 'ぶたばら'], terms: ['ぶた', '大型種', 'ばら'], prefer: '11129' },
  { keys: ['豚ロース', 'とんかつ用'], terms: ['ぶた', '大型種', 'ロース'], prefer: '11123' },
  { keys: ['豚こま', '豚小間', '豚切り落とし', '豚もも'], terms: ['ぶた', '大型種', 'もも'], prefer: '11130' },
  { keys: ['豚ひき', '豚挽', '豚ミンチ'], terms: ['ぶた', 'ひき肉'], prefer: '11163' },
  { keys: ['合いびき', '合挽', '合びき', 'あいびき'], terms: ['ひき肉'], prefer: '11163' },
  { keys: ['豚肉', '豚', 'ポーク'], terms: ['ぶた', '大型種'], prefer: '11115' },
  { keys: ['牛ひき', '牛挽', '牛ミンチ'], terms: ['うし', 'ひき肉'], prefer: '11089' },
  { keys: ['牛こま', '牛小間', '牛切り落とし', '牛もも'], terms: ['うし', '乳用肥育牛肉', 'もも'], prefer: '11047' },
  { keys: ['牛肉', '牛', 'ビーフ'], terms: ['うし', '乳用肥育牛肉'], prefer: '11030' },
  { keys: ['ベーコン'], terms: ['ベーコン'], prefer: '11183' },
  { keys: ['ウインナー', 'ソーセージ', 'ウィンナー'], terms: ['ウインナーソーセージ'], prefer: '11186' },
  { keys: ['ハム'], terms: ['ロースハム'], prefer: '11176' },
  // 卵・乳
  { keys: ['卵', 'たまご', '玉子', '全卵'], terms: ['鶏卵', '全卵'], prefer: '12004' },
  { keys: ['卵黄', '黄身'], terms: ['鶏卵', '卵黄'] },
  { keys: ['卵白', '白身'], terms: ['鶏卵', '卵白'] },
  { keys: ['牛乳', 'ミルク'], terms: ['普通牛乳'], prefer: '13003' },
  { keys: ['生クリーム'], terms: ['クリーム', '乳脂肪'], prefer: '13014' },
  { keys: ['ピザ用チーズ', 'とろけるチーズ', 'チーズ'], terms: ['チーズ'], prefer: '13040' },
  { keys: ['バター'], terms: ['有塩バター'], prefer: '14017' },
  // 穀類
  { keys: ['ごはん', 'ご飯', '白米', 'ライス', 'めし'], terms: ['水稲めし', '精白米', 'うるち米'], prefer: '01088' },
  { keys: ['米', 'こめ', 'お米'], terms: ['水稲穀粒', '精白米'], prefer: '01083' },
  { keys: ['薄力粉', '小麦粉'], terms: ['小麦粉', '薄力粉'], prefer: '01015' },
  { keys: ['強力粉'], terms: ['小麦粉', '強力粉'] },
  { keys: ['片栗粉', 'かたくり粉'], terms: ['じゃがいもでん粉'], prefer: '02034' },
  { keys: ['パン粉'], terms: ['パン粉', '乾燥'], prefer: '01079' },
  { keys: ['食パン'], terms: ['角形食パン'], prefer: '01026' },
  { keys: ['スパゲッティ', 'スパゲティ', 'パスタ'], terms: ['スパゲッティ'], prefer: '01063' },
  { keys: ['うどん'], terms: ['うどん'], prefer: '01039' },
  { keys: ['中華麺', '中華めん', 'ラーメン'], terms: ['中華めん'], prefer: '01047' },
  // 大豆
  { keys: ['木綿豆腐', '豆腐', 'とうふ'], terms: ['木綿豆腐'], prefer: '04032' },
  { keys: ['絹豆腐', '絹ごし'], terms: ['絹ごし豆腐'], prefer: '04033' },
  { keys: ['油揚げ', 'あぶらあげ', 'お揚げ'], terms: ['油揚げ'], prefer: '04040' },
  { keys: ['厚揚げ', '生揚げ'], terms: ['生揚げ'], prefer: '04039' },
  { keys: ['納豆'], terms: ['糸引き納豆'], prefer: '04046' },
  // 野菜
  { keys: ['玉ねぎ', '玉葱', 'たまねぎ', 'タマネギ'], terms: ['たまねぎ', 'りん茎'], prefer: '06153' },
  { keys: ['人参', 'にんじん', 'ニンジン'], terms: ['にんじん', '根'], prefer: '06212' },
  { keys: ['じゃが芋', 'じゃがいも', 'ジャガイモ', '馬鈴薯'], terms: ['じゃがいも'], prefer: '02017' },
  { keys: ['さつま芋', 'さつまいも', 'サツマイモ'], terms: ['さつまいも'], prefer: '02045' },
  { keys: ['長ねぎ', '長ネギ', '白ねぎ', 'ねぎ', '葱'], terms: ['根深ねぎ'], prefer: '06226' },
  { keys: ['小ねぎ', '万能ねぎ', '青ねぎ', '細ねぎ'], terms: ['こねぎ'], prefer: '06228' },
  { keys: ['大根', 'だいこん'], terms: ['だいこん', '根'] },
  { keys: ['白菜', 'はくさい'], terms: ['はくさい', '結球葉'], prefer: '06233' },
  { keys: ['ほうれん草', 'ほうれんそう'], terms: ['ほうれんそう', '通年平均'], prefer: '06267' },
  { keys: ['小松菜', 'こまつな'], terms: ['こまつな'], prefer: '06086' },
  { keys: ['トマト'], terms: ['赤色トマト'], prefer: '06182' },
  { keys: ['ミニトマト', 'プチトマト'], terms: ['赤色ミニトマト'], prefer: '06183' },
  { keys: ['茄子', 'なす', 'ナス'], terms: ['なす', '果実'], prefer: '06191' },
  { keys: ['ピーマン'], terms: ['青ピーマン'], prefer: '06245' },
  { keys: ['生姜', 'しょうが', 'ショウガ'], terms: ['しょうが', '根茎'], prefer: '06103' },
  { keys: ['にんにく', 'ニンニク', '大蒜'], terms: ['にんにく', 'りん茎'], prefer: '06223' },
  { keys: ['南瓜', 'かぼちゃ', 'カボチャ'], terms: ['西洋かぼちゃ'], prefer: '06048' },
  { keys: ['胡瓜', 'きゅうり', 'キュウリ'], terms: ['きゅうり', '果実'], prefer: '06065' },
  { keys: ['いんげん', 'インゲン', 'さやいんげん'], terms: ['さやいんげん'], prefer: '06010' },
  { keys: ['もやし'], terms: ['りょくとうもやし'] },
  { keys: ['しめじ'], terms: ['ぶなしめじ'], prefer: '08016' },
  { keys: ['えのき'], terms: ['えのきたけ'], prefer: '08001' },
  { keys: ['椎茸', 'しいたけ', 'シイタケ'], terms: ['生しいたけ', '菌床栽培'], prefer: '08039' },
  { keys: ['わかめ', 'ワカメ', '乾燥わかめ', 'カットわかめ'], terms: ['カットわかめ'], prefer: '09044' },
  { keys: ['ひじき'], terms: ['ほしひじき'], prefer: '09050' },
  { keys: ['こんにゃく', '蒟蒻'], terms: ['板こんにゃく'], prefer: '02003' },
  { keys: ['ごま', '胡麻'], terms: ['ごま', 'いり'], prefer: '05018' },
  // 魚介
  { keys: ['鮭', 'さけ', 'サケ', 'サーモン'], terms: ['しろさけ'], prefer: '10134' },
  { keys: ['鯖', 'さば', 'サバ'], terms: ['まさば'], prefer: '10154' },
  { keys: ['鰤', 'ぶり', 'ブリ'], terms: ['ぶり', '成魚'], prefer: '10241' },
  { keys: ['鱈', 'たら', 'タラ'], terms: ['まだら'], prefer: '10205' },
  { keys: ['鯵', 'あじ', 'アジ'], terms: ['まあじ'], prefer: '10003' },
  { keys: ['海老', 'えび', 'エビ'], terms: ['えび'] },
  { keys: ['いか', 'イカ', '烏賊'], terms: ['するめいか'], prefer: '10345' },
  { keys: ['ツナ', 'シーチキン', 'ツナ缶'], terms: ['まぐろ', '缶詰'] },
  { keys: ['ちくわ', '竹輪'], terms: ['焼き竹輪'], prefer: '10381' },
  { keys: ['しらす'], terms: ['しらす干し'], prefer: '10055' },
  // 調味料
  { keys: ['塩', 'しお', '食塩'], terms: ['食塩'], prefer: '17012' },
  { keys: ['砂糖', 'さとう', '上白糖'], terms: ['上白糖'], prefer: '03003' },
  { keys: ['醤油', 'しょうゆ', 'しょう油', '濃口醤油'], terms: ['こいくちしょうゆ'], prefer: '17007' },
  { keys: ['薄口醤油', 'うすくち'], terms: ['うすくちしょうゆ'], prefer: '17008' },
  { keys: ['味噌', 'みそ', 'ミソ'], terms: ['米みそ', '淡色辛みそ'], prefer: '17045' },
  { keys: ['酒', '料理酒', '日本酒'], terms: ['料理酒'], prefer: '17138' },
  { keys: ['みりん', '味醂'], terms: ['本みりん'], prefer: '16025' },
  { keys: ['酢', 'お酢', '穀物酢'], terms: ['穀物酢'], prefer: '17015' },
  { keys: ['サラダ油', '油', 'サラダオイル', '揚げ油'], terms: ['調合油'], prefer: '14006' },
  { keys: ['ごま油', 'ごまあぶら', '胡麻油'], terms: ['ごま油'], prefer: '14002' },
  { keys: ['オリーブオイル', 'オリーブ油'], terms: ['オリーブ油'], prefer: '14001' },
  { keys: ['マヨネーズ'], terms: ['マヨネーズ', '全卵型'], prefer: '17042' },
  { keys: ['ケチャップ'], terms: ['トマトケチャップ'], prefer: '17036' },
  { keys: ['こしょう', '胡椒', 'コショウ'], terms: ['こしょう', '混合'], prefer: '17065' },
  { keys: ['ほんだし', 'だしの素', '和風だし'], terms: ['顆粒和風だし'], prefer: '17028' },
  { keys: ['だし', '出汁', 'だし汁'], terms: ['かつお', '昆布だし'] },
  { keys: ['コンソメ', 'ブイヨン'], terms: ['固形ブイヨン'], prefer: '17027' },
  { keys: ['鶏ガラスープ', '鶏がらスープの素', 'がらスープ'], terms: ['顆粒中華だし'], prefer: '17093' },
  { keys: ['ポン酢', 'ぽん酢'], terms: ['ぽん酢しょうゆ'], prefer: '17110' },
  { keys: ['めんつゆ'], terms: ['めんつゆ'], prefer: '17030' },
];

const ALIAS_INDEX: { key: string; alias: Alias }[] = ALIASES.flatMap((a) =>
  a.keys.map((k) => ({ key: normalize(k), alias: a })),
).sort((a, b) => b.key.length - a.key.length);

/** 入力文字列に最も長く一致する通称を返す（完全一致を優先） */
export function findAlias(input: string): Alias | null {
  const n = normalize(input);
  if (!n) return null;
  const exact = ALIAS_INDEX.find((e) => e.key === n);
  if (exact) return exact.alias;
  const partial = ALIAS_INDEX.find((e) => e.key.length >= 2 && n.includes(e.key));
  return partial ? partial.alias : null;
}

/** 手順文中で食材を探すための候補語（入力名・通称・成分表の先頭語） */
export function ingredientNeedles(label: string, foodDisplay?: string): string[] {
  const out = new Set<string>();
  const n = normalize(label);
  if (n) out.add(n);
  const alias = findAlias(label);
  if (alias) alias.keys.forEach((k) => out.add(normalize(k)));
  if (foodDisplay) {
    const head = foodDisplay.split(/[\s　]/)[0];
    if (head && head.length >= 2) out.add(normalize(head));
  }
  // 「鶏もも肉」→「鶏もも」「鶏肉」のような短縮形も拾う
  if (n.endsWith('肉') && n.length > 2) out.add(n.slice(0, -1));
  return [...out].filter((s) => s.length >= 1);
}
