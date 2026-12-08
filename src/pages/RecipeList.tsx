import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as repo from '../db/repo';
import { recipeMatchScore } from '../core/tags';
import { DISH_CATEGORIES, type DishCategory } from '../core/types';
import { useApp } from '../store';
import { Icon, useObjectUrl } from '../ui/components';

const EMOJI: Record<DishCategory, string> = { 主食: '🍚', 主菜: '🍖', 副菜: '🥗', 汁物: '🍲', デザート: '🍮', その他: '🍽️' };

export function Thumb({ id, has, category }: { id: number; has: boolean; category: DishCategory }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    if (has) repo.getThumb(id).then(setBlob);
  }, [id, has]);
  const url = useObjectUrl(blob);
  return url ? <img className="thumb" src={url} alt="" loading="lazy" /> : <div className="thumb-ph" aria-hidden>{EMOJI[category]}</div>;
}

export function RecipeList() {
  const { recipes } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<DishCategory | null>(null);
  const list = useMemo(
    () =>
      recipes
        .filter((r) => !cat || r.category === cat)
        .map((r) => ({ r, s: recipeMatchScore(query, r.title, r.tags) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.r),
    [recipes, query, cat],
  );
  return (
    <>
      <header className="top-bar">
        <h1 className="headline-small emph title" style={{ margin: 0 }}>レシピ</h1>
        <span className="label-large muted">{recipes.length} 件</span>
      </header>
      <div className="page stack">
        <div className="search">
          <Icon name="search" />
          <input placeholder="レシピ名・タグ・食材で検索" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="レシピ検索" />
        </div>
        <div className="tags">
          {DISH_CATEGORIES.map((c) => (
            <button key={c} className="chip state" aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{EMOJI[c]} {c}</button>
          ))}
        </div>
        {recipes.length === 0 ? (
          <div className="center-fill" style={{ minHeight: '40vh' }}>
            <span style={{ fontSize: 56 }}>🍋</span>
            <p className="title-medium">最初のレシピを登録しましょう</p>
            <p className="body-medium muted">食材と分量・手順を入力すると、日本食品標準成分表から1人分の栄養を自動計算します。</p>
          </div>
        ) : (
          <div className="recipe-grid">
            {list.map((r) => (
              <Link key={r.id} to={`/recipes/${r.id}`} className="recipe-card state">
                <Thumb id={r.id} has={r.hasThumb} category={r.category} />
                <div className="meta">
                  <div className="title-medium emph">{r.title}</div>
                  <div className="label-medium muted">
                    1人分 {Math.round(r.perServing.kcal)} kcal ・ P{r.perServing.prot.toFixed(1)} F{r.perServing.fat.toFixed(1)} C{r.perServing.carb.toFixed(1)} ・ 塩{r.perServing.nacl.toFixed(1)}g
                  </div>
                  <div className="tags">{r.tags.slice(0, 5).map((t) => <span key={t} className="chip small auto">{t}</span>)}</div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
      <button className="fab state" onClick={() => navigate('/recipes/new')}>
        <Icon name="add" />
        新しいレシピ
      </button>
    </>
  );
}
