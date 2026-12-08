# こんだて手帖 🍋

毎月の献立表と、レシピ・栄養計算をブラウザだけで完結させる Web アプリ。
GitHub Actions でビルドして GitHub Pages に配信します。サーバーは不要で、データは端末のブラウザ内（OPFS 上の SQLite）に保存されます。

## できること

- **献立表（top）** — 年月を選ぶと日〜土の週表示。朝・昼・夕の献立と 1 日合計（エネルギー・P・F・C・食塩）。左右の矢印で先週／翌週へ
- **献立入力** — 1 週間 × 3 食 = 21 セル。セル内の「追加」で登録済みレシピを検索して複数料理を追加、量（×0.5〜3）も変更可。目標の ±10 % 以上ずれた値は赤字。赤字の日は「レコメンド」で差し替え・追加候補を提案し、ワンタップで適用
- **レシピ入力** — タイトル、何人分、食材と分量（成分表をオートコンプリート検索）、手順（最大 6）、サムネイルと手順写真（1280×720 WebP に変換）、自動タグ＋手動タグ、A4 縦 1 枚の PDF 出力
- **栄養計算** — 文部科学省「日本食品標準成分表（八訂）増補2023年」約 2,538 品目。手順文から調理法（生／ゆで／水煮／蒸し／焼き／炒め／揚げ／レンジ）を判定して調理後の値を使用。汁物は汁ごと摂るので生で計算。廃棄率を引いた可食部で計算
- **設定** — 性別・年齢・身体活動レベルから「日本人の食事摂取基準（2025年版）」で目標を自動算出（手動上書き可）。データのバックアップ／復元

設計上の判断は [docs/DESIGN.md](docs/DESIGN.md) にまとめています。

## 開発

```bash
pip install openpyxl
npm install
npm run build:db   # data/source/*.xlsx → public/foods.sqlite.gz
npm run dev
```

```bash
npm test           # コアロジック（成分表の実データで検証）
npm run build
```

Node.js 22.13 以降（テストで `node:sqlite` を使用）、Python 3.10 以降。

## デプロイ（GitHub Pages）

1. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にする
2. `main` ブランチに push すると `.github/workflows/deploy.yml` が
   成分表 DB の生成 → テスト → ビルド → Pages へのデプロイ を行います

GitHub Pages は COOP/COEP ヘッダーを設定できないため、sqlite-wasm は SharedArrayBuffer 不要の `opfs-sahpool` VFS で動かしています。ルーティングは HashRouter なので、サブパス（`/<repo>/`）配信でも動作します。

## 成分表データの更新

`data/source/` の Excel 11 ファイル（本表・アミノ酸成分表 第1〜4表・脂肪酸成分表 第1〜3表・炭水化物成分表 本表／別表1／別表2）を新しい版に差し替えて push するだけです。ファイル名末尾の番号（`_02.xlsx` など）で表を識別します。配信される DB のハッシュが変わると、ブラウザ側は次回起動時に取り込み直します。

## 出典・ライセンス

- 文部科学省「日本食品標準成分表（八訂）増補2023年」（2026年3月27日更新版）を加工して利用しています（[政府標準利用規約 第2.0版](https://www.digital.go.jp/resources/open_data/public_data_license_v2.0)）。
  https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html
- アイコン: Material Symbols（Apache License 2.0）
