/// <reference lib="webworker" />
/**
 * sqlite-wasm を動かす専用 Worker。
 * GitHub Pages では COOP/COEP ヘッダーを設定できないため、SharedArrayBuffer 不要の
 * opfs-sahpool VFS を使って OPFS に永続化する。OPFS が使えない環境ではメモリ DB で動く。
 *
 * - foods.sqlite : 成分表（読み取り専用。配信版が変わったら取り込み直す）
 * - user.sqlite  : レシピ・献立・設定
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { USER_SCHEMA, USER_SCHEMA_VERSION, migrate } from './schema';

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>;
type DB = InstanceType<Sqlite3['oo1']['DB']>;

let sqlite3: Sqlite3;
let pool: any = null;
let foods: DB;
let user: DB;
let persistent = false;

const FOODS = '/foods.sqlite';
const USER = '/user.sqlite';

async function fetchGz(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`成分表の取得に失敗しました (${res.status})`);
  // サーバーが Content-Encoding: gzip で返した場合は既に展開済み
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(ds).arrayBuffer());
  }
  return buf;
}

function openDb(name: string): DB {
  if (pool) return new pool.OpfsSAHPoolDb(name);
  return new sqlite3.oo1.DB(name, 'c');
}

async function init(foodsUrl: string, foodsVersion: string) {
  sqlite3 = await sqlite3InitModule();
  try {
    pool = await (sqlite3 as any).installOpfsSAHPoolVfs({ name: 'kondate', initialCapacity: 8 });
    persistent = true;
  } catch (e) {
    console.warn('OPFS が使えないためメモリ上で動作します', e);
    pool = null;
  }

  // ユーザー DB
  user = openDb(USER);
  user.exec('PRAGMA foreign_keys=ON;');
  migrate(user, USER_SCHEMA, USER_SCHEMA_VERSION);

  // 成分表 DB（版が変わったときだけ取り込み直す）
  const current = user.selectValue("SELECT value FROM settings WHERE key='foods_version'");
  const hasFile = pool ? pool.getFileNames().includes(FOODS) : false;
  if (!hasFile || current !== foodsVersion) {
    const bytes = await fetchGz(foodsUrl);
    if (pool) {
      await pool.importDb(FOODS, bytes);
    } else {
      const p = sqlite3.wasm.allocFromTypedArray(bytes);
      const db = new sqlite3.oo1.DB();
      const rc = sqlite3.capi.sqlite3_deserialize(
        db.pointer!, 'main', p, bytes.byteLength, bytes.byteLength,
        sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
      );
      db.checkRc(rc);
      foods = db;
    }
    user.exec({ sql: "INSERT OR REPLACE INTO settings(key,value) VALUES('foods_version',?)", bind: [foodsVersion] });
  }
  if (!foods) foods = openDb(FOODS);
  const n = foods.selectValue('SELECT count(*) FROM foods');
  return { persistent, foodCount: n };
}

function rows(db: DB, sql: string, bind: unknown[] = []) {
  return db.selectObjects(sql, bind as any);
}

const ops: Record<string, (...args: any[]) => unknown> = {
  init,
  foodsAll: () =>
    rows(foods, 'SELECT id,grp,name,display,base,method,skey,refuse,kcal,water,prot,fat,carb,fib,nacl FROM foods'),
  foodDetail: (id: string) => {
    const tables = rows(foods, 'SELECT id,title,columns FROM food_tables');
    const vals = rows(foods, 'SELECT table_id,vals FROM food_values WHERE food_id=?', [id]);
    return tables
      .map((t: any) => ({
        id: t.id,
        title: t.title,
        columns: JSON.parse(t.columns),
        values: JSON.parse((vals.find((v: any) => v.table_id === t.id) as any)?.vals ?? 'null'),
      }))
      .filter((t) => t.values);
  },
  foodsMeta: () => rows(foods, 'SELECT key,value FROM meta'),
  query: (sql: string, bind: unknown[] = []) => rows(user, sql, bind),
  run: (sql: string, bind: unknown[] = []) => {
    user.exec({ sql, bind: bind as any });
    return { changes: user.changes(), lastId: Number(user.selectValue('SELECT last_insert_rowid()')) };
  },
  /** 複数文をトランザクションで実行。各文の bind に {"$lastId": i} を入れると i 番目の文の lastId を参照できる */
  tx: (stmts: { sql: string; bind?: unknown[] }[]) => {
    const ids: number[] = [];
    user.transaction(() => {
      for (const s of stmts) {
        const bind = (s.bind ?? []).map((b: any) => (b && typeof b === 'object' && '$lastId' in b ? ids[b.$lastId] : b));
        user.exec({ sql: s.sql, bind: bind as any });
        ids.push(Number(user.selectValue('SELECT last_insert_rowid()')));
      }
    });
    return ids;
  },
  exportUser: () => {
    if (pool) return pool.exportFile(USER);
    return sqlite3.capi.sqlite3_js_db_export(user.pointer!);
  },
  importUser: async (bytes: Uint8Array) => {
    // 取り込む前に中身を検査する
    const check = new sqlite3.oo1.DB();
    const p = sqlite3.wasm.allocFromTypedArray(bytes);
    const rc = sqlite3.capi.sqlite3_deserialize(check.pointer!, 'main', p, bytes.byteLength, bytes.byteLength, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE);
    check.checkRc(rc);
    const ok = check.selectValue("SELECT count(*) FROM sqlite_master WHERE name IN ('recipes','menu_items')");
    check.close();
    if (ok !== 2) throw new Error('こんだて手帖のバックアップファイルではありません');
    const fv = user.selectValue("SELECT value FROM settings WHERE key='foods_version'");
    user.close();
    if (pool) {
      await pool.importDb(USER, bytes);
      user = openDb(USER);
    } else {
      user = new sqlite3.oo1.DB();
      const p2 = sqlite3.wasm.allocFromTypedArray(bytes);
      user.checkRc(sqlite3.capi.sqlite3_deserialize(user.pointer!, 'main', p2, bytes.byteLength, bytes.byteLength, sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE));
    }
    user.exec('PRAGMA foreign_keys=ON;');
    migrate(user, USER_SCHEMA, USER_SCHEMA_VERSION);
    user.exec({ sql: "INSERT OR REPLACE INTO settings(key,value) VALUES('foods_version',?)", bind: [fv as string] });
    return true;
  },
};

self.onmessage = async (e: MessageEvent) => {
  const { id, op, args } = e.data;
  try {
    const result = await ops[op](...(args ?? []));
    (self as unknown as Worker).postMessage({ id, result });
  } catch (err: any) {
    (self as unknown as Worker).postMessage({ id, error: String(err?.message ?? err) });
  }
};
