/** ユーザー DB のスキーマ。版を上げるときは配列に追記する */
export const USER_SCHEMA: string[] = [
  /* v1 */ `
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS recipes(
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    servings REAL NOT NULL DEFAULT 2,
    category TEXT NOT NULL DEFAULT 'その他',
    tags TEXT NOT NULL DEFAULT '[]',
    auto_tags TEXT NOT NULL DEFAULT '[]',
    hidden_tags TEXT NOT NULL DEFAULT '[]',
    per_serving TEXT NOT NULL,
    thumbnail BLOB,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS recipe_ingredients(
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    ord INTEGER NOT NULL,
    label TEXT NOT NULL,
    food_id TEXT,
    amount REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'g',
    net_weight INTEGER NOT NULL DEFAULT 0,
    method_override TEXT,
    PRIMARY KEY(recipe_id, ord)
  );
  CREATE TABLE IF NOT EXISTS recipe_steps(
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    ord INTEGER NOT NULL,
    text TEXT NOT NULL,
    photo BLOB,
    PRIMARY KEY(recipe_id, ord)
  );
  CREATE TABLE IF NOT EXISTS menu_items(
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL,
    meal INTEGER NOT NULL,
    ord INTEGER NOT NULL DEFAULT 0,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    portion REAL NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS menu_items_date ON menu_items(date);
  CREATE TABLE IF NOT EXISTS food_learn(
    label TEXT NOT NULL,
    food_id TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 1,
    last INTEGER NOT NULL,
    PRIMARY KEY(label, food_id)
  );
  `,
];
export const USER_SCHEMA_VERSION = USER_SCHEMA.length;

export function migrate(db: any, schema: string[], version: number) {
  const cur = Number(db.selectValue('PRAGMA user_version') ?? 0);
  for (let v = cur; v < version; v++) {
    db.transaction(() => {
      db.exec(schema[v]);
      db.exec(`PRAGMA user_version=${v + 1}`);
    });
  }
}
