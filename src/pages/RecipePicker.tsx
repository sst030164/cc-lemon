import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { recipeMatchScore } from '../core/tags';
import { DISH_CATEGORIES, type DishCategory, type RecipeSummary } from '../core/types';
import { useApp } from '../store';
import { Dialog, Icon } from '../ui/components';

/** 献立セルに料理を追加するためのレシピ検索ダイアログ */
export function RecipePicker({
  open, title, onClose, onPick,
}: { open: boolean; title: string; onClose: () => void; onPick: (r: RecipeSummary) => void }) {
  const { recipes } = useApp();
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
    <Dialog open={open} onClose={onClose} title={title} icon="add">
      <div className="stack">
        <div className="search">
          <Icon name="search" />
          <input autoFocus placeholder="レシピ名・タグで検索（例: 鶏 揚げ物）" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="tags">
          {DISH_CATEGORIES.map((c) => (
            <button key={c} className="chip state" aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</button>
          ))}
        </div>
        <div className="stack" style={{ gap: 6 }}>
          {list.length === 0 && (
            <p className="body-medium muted">
              該当するレシピがありません。<Link to="/recipes/new">レシピを登録する</Link>
            </p>
          )}
          {list.slice(0, 60).map((r) => (
            <button key={r.id} className="sugg state" style={{ border: 0, textAlign: 'left', cursor: 'pointer', margin: 0 }} onClick={() => onPick(r)}>
              <span className="kind-badge label-medium">{r.category}</span>
              <span className="grow">
                <div className="title-small">{r.title}</div>
                <div className="body-small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.tags.slice(0, 5).join(' ・ ')}</div>
              </span>
              <span className="label-large">{Math.round(r.perServing.kcal)} kcal</span>
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
