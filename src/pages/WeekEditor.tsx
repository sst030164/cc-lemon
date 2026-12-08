import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import * as repo from '../db/repo';
import { addDays, parseYmd, weekMonth, weekStart, ymd } from '../core/dates';
import { problems, recommend, type DayDish, type Suggestion } from '../core/recommend';
import { MEAL_LABELS, NUTRIENT_META, type Meal } from '../core/types';
import { useApp } from '../store';
import { Button, Dialog, Icon, IconButton, useSnack } from '../ui/components';
import type { IconName } from '../ui/icons';
import { RecipePicker } from './RecipePicker';
import { cellKey, DayTotal, fmt, useWeek, WeekGrid } from './week';

const PORTIONS = [0.5, 0.75, 1, 1.5, 2, 3];

/** 献立入力画面: 1週間 × 朝昼夕 = 21 セル */
export function WeekEditor() {
  const { start: startParam } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const snack = useSnack();
  const { targets, recipes } = useApp();
  const start = weekStart(parseYmd(startParam!));
  const week = useWeek(start);
  const [picker, setPicker] = useState<{ date: string; meal: Meal } | null>(null);
  const [recoDate, setRecoDate] = useState<string | null>(null);
  const focus = params.get('focus');

  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`cell-${focus}`);
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [focus, week.loading]);

  const mutate = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      await week.reload();
    } catch (e: any) {
      snack(String(e.message ?? e), true);
    }
  };

  const { year, month } = weekMonth(start);
  const dayDishes = (date: string): DayDish[] =>
    ([0, 1, 2] as Meal[]).flatMap((meal) =>
      (week.cells.get(cellKey(date, meal)) ?? []).map((d) => ({ meal, itemId: d.item.id, recipe: d.recipe, portion: d.item.portion })),
    );

  const apply = (date: string, s: Suggestion) =>
    mutate(async () => {
      if (s.kind === 'replace') await repo.replaceMenuRecipe(s.itemId!, s.to!.id);
      if (s.kind === 'add') await repo.addMenuItem(date, s.meal, s.to!.id, 1);
      if (s.kind === 'remove') await repo.deleteMenuItem(s.itemId!);
      if (s.kind === 'portion') await repo.setPortion(s.itemId!, s.portion!);
      snack('献立を更新しました');
    });

  return (
    <>
      <header className="top-bar">
        <IconButton icon="arrowBack" label="献立表に戻る" onClick={() => navigate(`/?w=${ymd(start)}&ym=${year}-${month}`)} />
        <h1 className="title-large emph title" style={{ margin: 0 }}>
          献立入力　{start.getMonth() + 1}/{start.getDate()} 〜 {addDays(start, 6).getMonth() + 1}/{addDays(start, 6).getDate()}
        </h1>
        <Button variant="tonal" size="xs" icon="check" onClick={() => navigate(`/?w=${ymd(start)}&ym=${year}-${month}`)}>完了</Button>
      </header>
      <div className="page stack">
        {recipes.length === 0 && (
          <div className="card filled section row">
            <Icon name="info" />
            <span className="grow body-medium">献立に使うレシピがまだありません。先にレシピを登録してください。</span>
            <Button variant="filled" icon="add" onClick={() => navigate('/recipes/new')}>レシピを登録</Button>
          </div>
        )}
        <div className="week-wrap">
          <IconButton className="week-arrow" icon="chevronLeft" label="先週" variant="tonal" size="m" onClick={() => navigate(`/week/${ymd(addDays(start, -7))}`)} />
          <div className="week-scroll">
            <WeekGrid
              days={week.days}
              month={month}
              renderCell={(date, meal) => {
                const dishes = week.cells.get(cellKey(date, meal)) ?? [];
                const kcal = dishes.reduce((a, d) => a + d.nutrients.kcal, 0);
                return (
                  <div id={`cell-${cellKey(date, meal)}`} className={`cell edit-cell ${focus === cellKey(date, meal) ? 'focus' : ''}`}>
                    {dishes.map((d) => (
                      <div key={d.item.id} className="dish-chip">
                        <span className="name" title={`${d.recipe.title} ${Math.round(d.nutrients.kcal)}kcal`}>{d.recipe.title}</span>
                        <span className="ctrl">
                        <span className="label-small muted">{Math.round(d.nutrients.kcal)}kcal</span>
                        <select
                          aria-label="量（人前）"
                          value={d.item.portion}
                          onChange={(e) => mutate(() => repo.setPortion(d.item.id, Number(e.target.value)))}
                        >
                          {[...new Set([...PORTIONS, d.item.portion])].sort((a, b) => a - b).map((p) => <option key={p} value={p}>×{p}</option>)}
                        </select>
                        <IconButton size="xs" icon="close" label={`${d.recipe.title}を削除`} onClick={() => mutate(() => repo.deleteMenuItem(d.item.id))} />
                        </span>
                      </div>
                    ))}
                    <Button variant="text" size="xs" icon="add" onClick={() => setPicker({ date, meal })} disabled={!recipes.length}>追加</Button>
                    {dishes.length > 0 && <span className="kcal">{Math.round(kcal)} kcal</span>}
                  </div>
                );
              }}
              renderTotal={(date) => {
                const total = week.totals.get(date);
                const bad = total ? problems(total, targets).length > 0 : true;
                return (
                  <DayTotal total={total} targets={targets}>
                    <Button
                      variant={bad ? 'tertiary' : 'outlined'}
                      size="xs"
                      icon="sparkle"
                      disabled={!bad || !recipes.length}
                      onClick={() => setRecoDate(date)}
                      style={{ marginTop: 6 }}
                    >
                      レコメンド
                    </Button>
                  </DayTotal>
                );
              }}
            />
          </div>
          <IconButton className="week-arrow" icon="chevronRight" label="翌週" variant="tonal" size="m" onClick={() => navigate(`/week/${ymd(addDays(start, 7))}`)} />
        </div>
      </div>

      <RecipePicker
        open={!!picker}
        title={picker ? `${parseYmd(picker.date).getMonth() + 1}/${parseYmd(picker.date).getDate()} ${MEAL_LABELS[picker.meal]}に追加` : ''}
        onClose={() => setPicker(null)}
        onPick={(r) => {
          const p = picker!;
          setPicker(null);
          mutate(() => repo.addMenuItem(p.date, p.meal, r.id, 1));
        }}
      />
      {recoDate && (
        <RecommendDialog
          date={recoDate}
          dishes={dayDishes(recoDate)}
          onClose={() => setRecoDate(null)}
          onApply={(s) => {
            setRecoDate(null);
            apply(recoDate, s);
          }}
          total={week.totals.get(recoDate)}
        />
      )}
    </>
  );
}

const KIND_ICON: Record<Suggestion['kind'], IconName> = { replace: 'swap', add: 'add', remove: 'del', portion: 'remove' };

function RecommendDialog({
  date, dishes, total, onClose, onApply,
}: {
  date: string;
  dishes: DayDish[];
  total: import('../core/types').Nutrients | undefined;
  onClose: () => void;
  onApply: (s: Suggestion) => void;
}) {
  const { targets, recipes } = useApp();
  const t = total ?? { kcal: 0, prot: 0, fat: 0, carb: 0, nacl: 0 };
  const probs = problems(t, targets);
  const suggestions = recommend(dishes, t, targets, recipes, 6);
  const d = parseYmd(date);
  return (
    <Dialog open onClose={onClose} title={`${d.getMonth() + 1}/${d.getDate()} のレコメンド`} icon="sparkle">
      <div className="stack">
        <div className="tags">
          {probs.map((p) => (
            <span key={p.key} className="chip small selected">
              {NUTRIENT_META[p.key].label} {p.kind === 'over' ? '超過' : '不足'} {fmt(p.key, t[p.key])}/{fmt(p.key, targets[p.key])}
              {NUTRIENT_META[p.key].unit}
            </span>
          ))}
        </div>
        <p className="body-medium muted">
          {probs.some((p) => p.kind === 'over')
            ? '超過している栄養素を減らすために、変更すると効果の大きい料理と代わりの候補です。'
            : '不足している栄養素を補うのに向いている料理の候補です。'}
        </p>
        {suggestions.length === 0 && <p className="body-medium">登録済みのレシピからは改善できる組み合わせが見つかりませんでした。レシピを増やすと提案の幅が広がります。</p>}
        {suggestions.map((s, i) => (
          <div key={i} className="sugg">
            <span className="kind-badge"><Icon name={KIND_ICON[s.kind]} /></span>
            <span className="grow body-medium">
              <span className="label-medium muted">{MEAL_LABELS[s.meal]}</span>
              <br />
              {s.text}
            </span>
            <Button variant="filled" size="xs" onClick={() => onApply(s)}>適用</Button>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
