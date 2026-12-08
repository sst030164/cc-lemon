import { useNavigate, useSearchParams } from 'react-router-dom';
import { addDays, firstWeekOfMonth, parseYmd, weekMonth, weekStart, ymd } from '../core/dates';
import { useApp } from '../store';
import { Button, Icon, IconButton } from '../ui/components';
import { cellKey, DayTotal, useWeek, WeekGrid } from './week';

/**
 * top 画面: 年月を選ぶと週表示。左右の矢印で先週・翌週へ。
 * 閲覧専用で、セルを押すとその週の献立入力画面（21 セル）へ遷移する。
 */
export function TopPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { targets } = useApp();
  const start = params.get('w') ? weekStart(parseYmd(params.get('w')!)) : weekStart(new Date());
  const ymParam = params.get('ym');
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  // 選択中の年月がこの週に含まれていればそれを、含まれなければ週の代表月を表示
  let { year, month } = weekMonth(start);
  if (ymParam) {
    const [y, m] = ymParam.split('-').map(Number);
    if (days.some((d) => d.getFullYear() === y && d.getMonth() + 1 === m)) {
      year = y;
      month = m;
    }
  }
  const week = useWeek(start);

  const go = (w: Date, ym?: { year: number; month: number }) => {
    const p: Record<string, string> = { w: ymd(w) };
    const sel = ym ?? { year, month };
    p.ym = `${sel.year}-${sel.month}`;
    setParams(p, { replace: true });
  };
  const selectYm = (y: number, m: number) => go(firstWeekOfMonth(y, m), { year: y, month: m });
  const openEditor = (focus?: string) => navigate(`/week/${ymd(start)}${focus ? `?focus=${focus}` : ''}`);
  const thisYear = new Date().getFullYear();

  return (
    <>
      <header className="top-bar">
        <h1 className="headline-small emph title" style={{ margin: 0 }}>献立表</h1>
        <Button variant="tonal" size="xs" icon="today" onClick={() => setParams({}, { replace: true })}>今週</Button>
      </header>
      <div className="page stack">
        <div className="row">
          <div className="field" style={{ width: 120 }}>
            <label htmlFor="year">年</label>
            <select id="year" value={year} onChange={(e) => selectYm(Number(e.target.value), month)}>
              {Array.from({ length: 7 }, (_, i) => thisYear - 3 + i).map((y) => <option key={y} value={y}>{y}年</option>)}
            </select>
          </div>
          <div className="field" style={{ width: 100 }}>
            <label htmlFor="month">月</label>
            <select id="month" value={month} onChange={(e) => selectYm(year, Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}月</option>)}
            </select>
          </div>
          <div className="grow title-medium muted">
            {start.getMonth() + 1}/{start.getDate()}（日）〜 {days[6].getMonth() + 1}/{days[6].getDate()}（土）
          </div>
          <Button variant="filled" icon="edit" onClick={() => openEditor()}>この週の献立を入力</Button>
        </div>
        <div className="week-wrap">
          <IconButton className="week-arrow" icon="chevronLeft" label="先週" variant="tonal" size="m" onClick={() => go(addDays(start, -7))} />
          <div className="week-scroll">
            <WeekGrid
              days={week.days}
              month={month}
              renderCell={(date, meal) => {
                const dishes = week.cells.get(cellKey(date, meal)) ?? [];
                const kcal = dishes.reduce((a, d) => a + d.nutrients.kcal, 0);
                return (
                  <button className={`cell state ${dishes.length ? '' : 'empty'}`} onClick={() => openEditor(cellKey(date, meal))} aria-label={`${date} の献立を編集`}>
                    {dishes.length ? (
                      <>
                        {dishes.map((d) => <span key={d.item.id} className="dish">{d.recipe.title}{d.item.portion !== 1 ? ` ×${d.item.portion}` : ''}</span>)}
                        <span className="kcal">{Math.round(kcal)} kcal</span>
                      </>
                    ) : (
                      <Icon name="add" />
                    )}
                  </button>
                );
              }}
              renderTotal={(date) => <DayTotal total={week.totals.get(date)} targets={targets} />}
            />
          </div>
          <IconButton className="week-arrow" icon="chevronRight" label="翌週" variant="tonal" size="m" onClick={() => go(addDays(start, 7))} />
        </div>
        <p className="body-small muted">
          1日の目標: {Math.round(targets.kcal)} kcal ・ P {targets.prot}g ・ F {targets.fat}g ・ C {targets.carb}g ・ 食塩 {targets.nacl}g 未満。
          目標の±10%以上ずれている値は<span className="ng">赤字</span>で表示します（食塩は超過のみ）。
        </p>
      </div>
    </>
  );
}
