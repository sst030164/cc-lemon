import { useCallback, useEffect, useState, type ReactNode } from 'react';
import * as repo from '../db/repo';
import { addDays, weekDays, WEEKDAYS, ymd } from '../core/dates';
import { addNutrients } from '../core/nutrition';
import { judgeAll, type Judge } from '../core/targets';
import { MEAL_LABELS, NUTRIENT_KEYS, NUTRIENT_META, zeroNutrients, type Meal, type MenuItem, type Nutrients, type RecipeSummary, type Targets } from '../core/types';
import { useApp } from '../store';

export interface CellDish {
  item: MenuItem;
  recipe: RecipeSummary;
  nutrients: Nutrients;
}

export interface WeekData {
  days: Date[];
  cells: Map<string, CellDish[]>; // key: `${date}:${meal}`
  totals: Map<string, Nutrients>; // key: date
  reload: () => Promise<void>;
  loading: boolean;
}

export const cellKey = (date: string, meal: Meal) => `${date}:${meal}`;

export function useWeek(start: Date): WeekData {
  const { recipeMap } = useApp();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const from = ymd(start);
  const to = ymd(addDays(start, 6));
  const reload = useCallback(async () => {
    setItems(await repo.menuRange(from, to));
    setLoading(false);
  }, [from, to]);
  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  const cells = new Map<string, CellDish[]>();
  const totals = new Map<string, Nutrients>();
  for (const it of items) {
    const recipe = recipeMap.get(it.recipeId);
    if (!recipe) continue;
    const n = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, recipe.perServing[k] * it.portion])) as unknown as Nutrients;
    const k = cellKey(it.date, it.meal);
    cells.set(k, [...(cells.get(k) ?? []), { item: it, recipe, nutrients: n }]);
    totals.set(it.date, addNutrients(totals.get(it.date) ?? zeroNutrients(), n));
  }
  return { days: weekDays(start), cells, totals, reload, loading };
}

export function fmt(k: keyof Nutrients, v: number) {
  return v.toFixed(NUTRIENT_META[k].digits);
}

/** 1日の合計表示（±10% 以上ずれていれば赤字） */
export function DayTotal({ total, targets, children }: { total: Nutrients | undefined; targets: Targets; children?: ReactNode }) {
  const t = total ?? zeroNutrients();
  const j: Record<string, Judge> = total ? judgeAll(t, targets) : ({} as Record<string, Judge>);
  return (
    <div className="cell total">
      <dl className="nut-grid">
        {NUTRIENT_KEYS.map((k) => (
          <div key={k} style={{ display: 'contents' }}>
            <dt>{NUTRIENT_META[k].short === 'E' ? 'kcal' : NUTRIENT_META[k].short}</dt>
            <dd
              className={`${k === 'kcal' ? 'big' : ''} ${total && j[k] !== 'ok' ? 'ng' : ''}`}
              title={`${NUTRIENT_META[k].label} 目標 ${fmt(k, targets[k])}${NUTRIENT_META[k].unit}`}
            >
              {total ? fmt(k, t[k]) : '—'}
              {total && j[k] === 'over' && '↑'}
              {total && j[k] === 'under' && '↓'}
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}

/** 週グリッドの骨組み（列: 日〜土、行: 朝昼夕＋合計） */
export function WeekGrid({
  days, month, renderCell, renderTotal,
}: {
  days: Date[];
  month?: number;
  renderCell: (date: string, meal: Meal) => ReactNode;
  renderTotal: (date: string) => ReactNode;
}) {
  const today = ymd(new Date());
  return (
    <div className="week" role="grid">
      <div />
      {days.map((d, i) => (
        <div
          key={i}
          role="columnheader"
          className={`head ${i === 0 ? 'sun' : ''} ${i === 6 ? 'sat' : ''} ${ymd(d) === today ? 'today' : ''} ${month && d.getMonth() + 1 !== month ? 'out' : ''}`}
        >
          <div className="label-medium">{d.getMonth() + 1}月</div>
          <div className="date">{d.getDate()}</div>
          <div className="dow label-large">{WEEKDAYS[i]}</div>
        </div>
      ))}
      {([0, 1, 2] as Meal[]).map((m) => (
        <Row key={m} label={MEAL_LABELS[m]}>
          {days.map((d) => <div key={ymd(d)} style={{ display: 'contents' }}>{renderCell(ymd(d), m)}</div>)}
        </Row>
      ))}
      <Row label="1日合計" total>
        {days.map((d) => <div key={ymd(d)} style={{ display: 'contents' }}>{renderTotal(ymd(d))}</div>)}
      </Row>
    </div>
  );
}

function Row({ label, total, children }: { label: string; total?: boolean; children: ReactNode }) {
  return (
    <>
      <div role="rowheader" className={`rowhead ${total ? 'total' : ''}`}>{label}</div>
      {children}
    </>
  );
}
