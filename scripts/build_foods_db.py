#!/usr/bin/env python3
"""日本食品標準成分表（八訂）増補2023年 の Excel 11ファイルを SQLite に変換する。

使い方:
    python3 scripts/build_foods_db.py data/source public/foods.sqlite.gz

出力は gzip 圧縮した SQLite ファイル。ブラウザ側で DecompressionStream により展開し、
sqlite-wasm (opfs-sahpool) に取り込む。

テーブル:
  foods        本表の主要成分 (計算に使う列) と、調理法バリアントのグルーピング情報
  food_tables  取り込んだ表 (11表) のメタ情報と列定義 (JSON)
  food_values  各表の 1食品1行の値 (JSON 配列、列定義と同順)
  meta         版・出典など
"""
from __future__ import annotations

import gzip
import json
import os
import re
import sqlite3
import sys
import tempfile
from pathlib import Path

import openpyxl

# ファイル名末尾番号 -> (table_id, 表題)
TABLES = {
    "02": ("main", "本表（可食部100g当たり）"),
    "04": ("amino1", "アミノ酸成分表 第1表（可食部100g当たり）"),
    "05": ("amino2", "アミノ酸成分表 第2表（基準窒素1g当たり）"),
    "06": ("amino3", "アミノ酸成分表 第3表（アミノ酸組成によるたんぱく質1g当たり）"),
    "07": ("amino4", "アミノ酸成分表 第4表（基準窒素によるたんぱく質1g当たり）"),
    "09": ("fatty1", "脂肪酸成分表 第1表（可食部100g当たり）"),
    "10": ("fatty2", "脂肪酸成分表 第2表（脂肪酸100g当たり）"),
    "11": ("fatty3", "脂肪酸成分表 第3表（脂質1g当たり）"),
    "13": ("carb_main", "炭水化物成分表 本表（可食部100g当たり）"),
    "14": ("carb_fiber", "炭水化物成分表 別表1 食物繊維"),
    "15": ("carb_organic", "炭水化物成分表 別表2 有機酸"),
}

# 食品名の末尾に付く調理法トークン（成分表の表記そのもの）
METHOD_TOKENS = [
    "生", "ゆで", "水煮", "蒸し", "焼き", "油いため", "ソテー", "素揚げ",
    "天ぷら", "フライ", "から揚げ", "とんかつ", "電子レンジ調理", "ゆで後焼き",
    "油揚げ",  # 例: 「なす 果実 油いため」とは別に「…素揚げ」
]
# 「油揚げ」は食品そのもの（大豆製品）なので調理法としては扱わない
METHOD_SET = set(METHOD_TOKENS) - {"油揚げ"}

FOOD_NO = re.compile(r"^\d{5}$")
SPLIT = re.compile(r"[　 ]+")


def parse_value(v):
    """成分表の値表記を数値に変換する。

    (数値) は推計値 -> 数値, Tr/(Tr) は微量 -> 0, (0) -> 0,
    '-' 未測定, '*' 等は None。
    """
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip()
    if s in ("", "-", "*", "†"):
        return None
    s = s.strip("()（）").strip()
    if s in ("Tr", "TR", "tr"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return None


def split_method(name: str):
    """食品名を (base, method) に分ける。調理法トークンが無ければ method=None。"""
    tokens = [t for t in SPLIT.split(name.strip()) if t]
    # 末尾の括弧書き（例: （添付調味料等を含むもの））は調理法判定では読み飛ばす
    core = list(tokens)
    while core and core[-1].startswith(("（", "(")):
        core.pop()
    if core and core[-1] in METHOD_SET:
        method = core[-1]
        base = " ".join(core[:-1])
        return base, method
    # 「ウインナーソーセージ ウインナーソーセージ」のように末尾が重複する未調理品は、
    # 調理済み品（「ウインナーソーセージ ゆで」）と同じグループにする
    if len(core) >= 2 and core[-1] == core[-2]:
        return " ".join(core[:-1]), None
    return " ".join(tokens), None


def display_name(name: str) -> str:
    """＜鳥肉類＞ のような分類接頭辞を除いた表示名。"""
    s = re.sub(r"^＜[^＞]*＞[　 ]*", "", name.strip())
    s = re.sub(r"^（[^）]*）[　 ]*", "", s)
    return SPLIT.sub(" ", s).strip()


def kata_to_hira(s: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


def search_key(name: str) -> str:
    s = kata_to_hira(name)
    s = re.sub(r"[＜＞（）()［］\[\]・、,　 ]", "", s)
    return s


def read_table(path: Path):
    """1つの Excel の「表全体」シートを読み、(columns, rows) を返す。"""
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    rows = list(ws.iter_rows(values_only=True))
    wb.close()

    id_row = next(i for i, r in enumerate(rows) if len(r) > 3 and r[3] == "成分識別子")
    # 見出しは 成分識別子 行より上にある複数行。列ごとに上方向へ連結する
    header_start = next(
        i for i in range(id_row, -1, -1) if rows[i] and rows[i][0] == "食品群"
    ) if any(r and r[0] == "食品群" for r in rows[: id_row + 1]) else max(0, id_row - 8)
    unit_row = rows[id_row + 1] if id_row + 1 < len(rows) else ()
    ncol = len(rows[id_row])

    columns = []
    last_parent = {}
    for c in range(4, ncol):
        ident = rows[id_row][c]
        if ident is None:
            continue
        parts = []
        for r in range(header_start, id_row):
            v = rows[r][c] if c < len(rows[r]) else None
            if v is not None and str(v).strip():
                parts.append(re.sub(r"\s+", "", str(v)))
        label = "／".join(dict.fromkeys(parts)) or str(ident).strip()
        unit = unit_row[c] if c < len(unit_row) else None
        columns.append({
            "col": c,
            "id": str(ident).strip(),
            "label": label,
            "unit": (re.sub(r"[\s…()（）]+", "", str(unit)) if unit else None),
        })
    del last_parent

    data = []
    for r in rows[id_row + 1:]:
        if not r or len(r) < 4 or r[1] is None:
            continue
        no = str(r[1]).strip()
        if not FOOD_NO.match(no):
            continue
        data.append((no, str(r[0]).strip().zfill(2), str(r[2] or "").strip(), str(r[3]).strip(), r))
    return columns, data


def main(src_dir: str, out_path: str) -> None:
    src = Path(src_dir)
    files = {}
    for p in sorted(src.glob("*.xlsx")):
        m = re.search(r"_(\d{2})\.xlsx$", p.name)
        if m and m.group(1) in TABLES:
            files[m.group(1)] = p
    missing = [k for k in TABLES if k not in files]
    if missing:
        sys.exit(f"Excel が足りません: {missing}")

    tmp = tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False)
    tmp.close()
    db = sqlite3.connect(tmp.name)
    db.executescript(
        """
        PRAGMA page_size=4096;
        CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE foods(
          id TEXT PRIMARY KEY,      -- 食品番号
          grp INTEGER NOT NULL,     -- 食品群 1..18
          idx TEXT,                 -- 索引番号
          name TEXT NOT NULL,       -- 成分表の食品名
          display TEXT NOT NULL,    -- 表示用の食品名
          base TEXT NOT NULL,       -- 調理法を除いた名前（バリアントのグループキー）
          method TEXT,              -- 調理法トークン（生/ゆで/焼き…）または NULL
          skey TEXT NOT NULL,       -- 検索用キー（ひらがな化）
          refuse REAL,              -- 廃棄率 %
          kcal REAL, water REAL, prot REAL, fat REAL, carb REAL,
          fib REAL, nacl REAL, na REAL, k REAL, ca REAL, fe REAL,
          vita REAL, vitd REAL, vitb1 REAL, vitb2 REAL, vitc REAL
        );
        CREATE INDEX foods_base ON foods(base);
        CREATE TABLE food_tables(id TEXT PRIMARY KEY, title TEXT, source TEXT, columns TEXT);
        CREATE TABLE food_values(table_id TEXT, food_id TEXT, vals TEXT, PRIMARY KEY(table_id, food_id));
        """
    )

    for key, (table_id, title) in TABLES.items():
        path = files[key]
        columns, data = read_table(path)
        db.execute(
            "INSERT INTO food_tables VALUES (?,?,?,?)",
            (table_id, title, path.name,
             json.dumps([{k: c[k] for k in ("id", "label", "unit")} for c in columns], ensure_ascii=False)),
        )
        for no, grp, idx, name, r in data:
            vals = [parse_value(r[c["col"]] if c["col"] < len(r) else None) for c in columns]
            db.execute("INSERT INTO food_values VALUES (?,?,?)",
                       (table_id, no, json.dumps(vals, separators=(",", ":"))))
            if table_id == "main":
                col = {c["id"]: c["col"] for c in columns}

                def g(ident):
                    c = col.get(ident)
                    return parse_value(r[c]) if c is not None and c < len(r) else None

                base, method = split_method(name)
                disp = display_name(name)
                db.execute(
                    """INSERT INTO foods VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        no, int(grp), idx, name, disp, base, method,
                        search_key(disp),
                        g("REFUSE"), g("ENERC_KCAL"), g("WATER"),
                        g("PROT-"), g("FAT-"), g("CHOCDF-"), g("FIB-"), g("NACL_EQ"),
                        g("NA"), g("K"), g("CA"), g("FE"), g("VITA_RAE"), g("VITD"),
                        g("THIA"), g("RIBF"), g("VITC"),
                    ),
                )
        print(f"{table_id}: {len(data)} 食品, {len(columns)} 列", file=sys.stderr)

    db.executemany("INSERT INTO meta VALUES (?,?)", [
        ("title", "日本食品標準成分表（八訂）増補2023年"),
        ("publisher", "文部科学省"),
        ("license", "政府標準利用規約（第2.0版）"),
        ("source_url", "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html"),
        ("files", json.dumps(sorted(p.name for p in files.values()), ensure_ascii=False)),
    ])
    db.commit()
    db.execute("VACUUM")
    db.close()

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    raw = Path(tmp.name).read_bytes()
    with gzip.open(out, "wb", compresslevel=9) as f:
        f.write(raw)
    os.unlink(tmp.name)
    print(f"wrote {out} ({len(raw)//1024} KiB raw, {out.stat().st_size//1024} KiB gz)", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
