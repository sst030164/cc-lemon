import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import * as repo from '../db/repo';
import { calcRecipe, type IngredientCalc, type RecipeCalc } from '../core/nutrition';
import { autoTags, guessCategory } from '../core/tags';
import {
  COOK_METHODS, DISH_CATEGORIES, NUTRIENT_KEYS, NUTRIENT_META, UNITS,
  type CookMethod, type DishCategory, type Food, type Ingredient, type Recipe, type Step,
} from '../core/types';
import { useApp } from '../store';
import { Button, Dialog, Icon, IconButton, LoadingIndicator, useObjectUrl, useSnack } from '../ui/components';
import { pickImage, toWebp } from '../lib/image';
import { exportA4 } from '../lib/pdf';
import { fmt } from './week';

const MAX_STEPS = 6;
const emptyIng = (): Ingredient => ({ label: '', foodId: null, amount: 0, unit: 'g', netWeight: false, methodOverride: null });
const emptyRecipe = (): Recipe => ({
  title: '', servings: 2, ingredients: [emptyIng()], steps: [{ text: '', photo: null }], thumbnail: null,
  tags: [], autoTags: [], hiddenTags: [], category: 'その他', perServing: { kcal: 0, prot: 0, fat: 0, carb: 0, nacl: 0 },
});

export function RecipeEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const snack = useSnack();
  const { foods, refreshRecipes } = useApp();
  const [r, setR] = useState<Recipe | null>(id ? null : emptyRecipe());
  const [catMode, setCatMode] = useState<'auto' | DishCategory>('auto');
  const [newTag, setNewTag] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    repo.getRecipe(Number(id)).then((x) => {
      if (!x) {
        snack('レシピが見つかりません', true);
        navigate('/recipes', { replace: true });
        return;
      }
      setR(x);
      setCatMode(x.category);
    });
  }, [id, navigate, snack]);

  const calc = useMemo(
    () => (r ? calcRecipe(foods, r.title, r.servings, r.ingredients, r.steps.map((s) => s.text)) : null),
    [foods, r],
  );
  const guessed = useMemo(
    () => (r && calc ? guessCategory(r.title, calc.items.map((c) => ({ grp: c.resolved?.food.grp, grams: c.edibleGrams }))) : 'その他'),
    [r, calc],
  );
  const category: DishCategory = catMode === 'auto' ? guessed : catMode;
  const auto = useMemo(
    () => (r && calc ? autoTags(r.title, category, calc.items, r.ingredients.map((i) => i.label), calc.perServing) : []),
    [r, calc, category],
  );

  if (!r || !calc) return <div className="center-fill"><LoadingIndicator /></div>;

  const set = (patch: Partial<Recipe>) => setR({ ...r, ...patch });
  const setIng = (i: number, patch: Partial<Ingredient>) => set({ ingredients: r.ingredients.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const setStep = (i: number, patch: Partial<Step>) => set({ steps: r.steps.map((x, k) => (k === i ? { ...x, ...patch } : x)) });

  const addImage = async (apply: (b: Blob) => void) => {
    const f = await pickImage();
    if (!f) return;
    try {
      setBusy(true);
      apply(await toWebp(f));
    } catch (e: any) {
      snack(String(e.message ?? e), true);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!r.title.trim()) return snack('レシピタイトルを入力してください', true);
    const ingredients = r.ingredients.filter((i) => i.label.trim());
    if (!ingredients.length) return snack('食材を1つ以上入力してください', true);
    const steps = r.steps.filter((s) => s.text.trim() || s.photo);
    const c = calcRecipe(foods, r.title, r.servings, ingredients, steps.map((s) => s.text));
    const tags = autoTags(r.title, category, c.items, ingredients.map((i) => i.label), c.perServing);
    setBusy(true);
    try {
      const newId = await repo.saveRecipe({ ...r, ingredients, steps, category, autoTags: tags, perServing: c.perServing });
      await refreshRecipes();
      snack('レシピを保存しました');
      if (!r.id) navigate(`/recipes/${newId}`, { replace: true });
      else setR({ ...r, ingredients, steps: steps.length ? steps : [{ text: '', photo: null }], category, autoTags: tags, perServing: c.perServing });
    } catch (e: any) {
      snack(String(e.message ?? e), true);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await repo.deleteRecipe(r.id!);
    await refreshRecipes();
    snack('レシピを削除しました');
    navigate('/recipes', { replace: true });
  };

  const visibleTags = [...new Set([...r.tags, ...auto.filter((t) => !r.hiddenTags.includes(t))])];

  return (
    <>
      <header className="top-bar">
        <IconButton icon="arrowBack" label="戻る" onClick={() => navigate('/recipes')} />
        <h1 className="title-large emph title" style={{ margin: 0 }}>{r.id ? 'レシピを編集' : '新しいレシピ'}</h1>
        {r.id && <IconButton icon="pdf" label="PDF出力（A4縦）" variant="tonal" onClick={() => setPdfOpen(true)} />}
        {r.id && <IconButton icon="del" label="削除" onClick={async () => setConfirmDel(await repo.recipeUsage(r.id!))} />}
        <Button icon="save" onClick={save} disabled={busy}>保存</Button>
      </header>

      <div className="page editor">
        <div className="stack" style={{ gap: 16 }}>
          {/* 基本情報 */}
          <section className="card section">
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div className="stack grow" style={{ minWidth: 240 }}>
                <div className="field">
                  <label htmlFor="title">レシピタイトル</label>
                  <input id="title" value={r.title} placeholder="例: 鶏の唐揚げ" onChange={(e) => set({ title: e.target.value })} style={{ fontSize: 20 }} />
                </div>
                <div className="row">
                  <span className="label-large">何人分</span>
                  <IconButton icon="remove" label="減らす" variant="outlined" size="xs" onClick={() => set({ servings: Math.max(1, r.servings - 1) })} />
                  <span className="title-large emph" style={{ minWidth: 28, textAlign: 'center' }}>{r.servings}</span>
                  <IconButton icon="add" label="増やす" variant="outlined" size="xs" onClick={() => set({ servings: Math.min(20, r.servings + 1) })} />
                  <span className="grow" />
                  <div className="field dense" style={{ width: 170 }}>
                    <label htmlFor="cat">料理区分</label>
                    <select id="cat" value={catMode} onChange={(e) => setCatMode(e.target.value as 'auto' | DishCategory)}>
                      <option value="auto">自動（{guessed}）</option>
                      {DISH_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <PhotoPick blob={r.thumbnail} width={260} label="サムネイル画像（任意）" onPick={() => addImage((b) => set({ thumbnail: b }))} onClear={() => set({ thumbnail: null })} />
            </div>
          </section>

          {/* 食材 */}
          <section className="card section">
            <div className="row">
              <h2 className="title-large emph grow" style={{ margin: 0 }}>食材と分量</h2>
              <span className="body-small muted">{r.servings}人分の分量を入力</span>
            </div>
            {r.ingredients.map((ing, i) => (
              <IngredientRow
                key={i}
                ing={ing}
                calc={calc.items[i]}
                onChange={(p) => setIng(i, p)}
                onRemove={() => set({ ingredients: r.ingredients.filter((_, k) => k !== i) })}
              />
            ))}
            <div className="row">
              <Button variant="tonal" icon="add" onClick={() => set({ ingredients: [...r.ingredients, emptyIng()] })}>食材を追加</Button>
              {calc.soup && <span className="chip small auto">汁物: ゆで・煮る食材は汁ごと摂る前提で「生」の値で計算</span>}
            </div>
          </section>

          {/* 手順 */}
          <section className="card section">
            <div className="row">
              <h2 className="title-large emph grow" style={{ margin: 0 }}>作り方</h2>
              <span className="body-small muted">最大{MAX_STEPS}手順・写真は任意</span>
            </div>
            {r.steps.map((s, i) => (
              <div key={i} className="step">
                <span className="step-no">{i + 1}</span>
                <div className="field">
                  <textarea aria-label={`手順${i + 1}`} value={s.text} placeholder={i === 0 ? '例: 鶏もも肉を一口大に切り、しょうゆと酒で下味をつける。' : ''} onChange={(e) => setStep(i, { text: e.target.value })} />
                  {r.steps.length > 1 && (
                    <div style={{ textAlign: 'right' }}>
                      <Button variant="text" size="xs" icon="del" onClick={() => set({ steps: r.steps.filter((_, k) => k !== i) })}>この手順を削除</Button>
                    </div>
                  )}
                </div>
                <div className="photo">
                  <PhotoPick blob={s.photo} label="写真" onPick={() => addImage((b) => setStep(i, { photo: b }))} onClear={() => setStep(i, { photo: null })} />
                </div>
              </div>
            ))}
            <div>
              <Button variant="tonal" icon="add" disabled={r.steps.length >= MAX_STEPS} onClick={() => set({ steps: [...r.steps, { text: '', photo: null }] })}>
                手順を追加（{r.steps.length}/{MAX_STEPS}）
              </Button>
            </div>
          </section>
        </div>

        {/* 栄養・タグ */}
        <aside className="side stack" style={{ gap: 16 }}>
          <section className="card section">
            <h2 className="title-medium emph" style={{ margin: 0 }}>1人分の栄養</h2>
            <div className="nut-card">
              {NUTRIENT_KEYS.map((k) => (
                <div key={k}>
                  <div className="v">{fmt(k, calc.perServing[k])}</div>
                  <div className="k">{NUTRIENT_META[k].label}<br />{NUTRIENT_META[k].unit}</div>
                </div>
              ))}
            </div>
            <Button variant="outlined" size="xs" icon="info" onClick={() => setDetailOpen(true)}>成分表の全項目を見る</Button>
            <p className="body-small muted" style={{ margin: 0 }}>
              日本食品標準成分表（八訂）増補2023年をもとに、廃棄率・調理法・重量変化を反映して計算しています。
            </p>
          </section>
          <section className="card section">
            <h2 className="title-medium emph" style={{ margin: 0 }}>タグ</h2>
            <div className="tags">
              {visibleTags.map((t) => {
                const manual = r.tags.includes(t);
                return (
                  <button
                    key={t}
                    className={`chip small state ${manual ? 'selected' : 'auto'}`}
                    title={manual ? '手動タグ（押すと削除）' : '自動タグ（押すと非表示）'}
                    onClick={() => (manual ? set({ tags: r.tags.filter((x) => x !== t) }) : set({ hiddenTags: [...r.hiddenTags, t] }))}
                  >
                    {!manual && <Icon name="sparkle" size="sm" />}
                    <span>{t}</span>
                    <Icon name="close" size="sm" />
                  </button>
                );
              })}
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                const t = newTag.trim();
                if (t && !r.tags.includes(t)) set({ tags: [...r.tags, t], hiddenTags: r.hiddenTags.filter((x) => x !== t) });
                setNewTag('');
              }}
            >
              <div className="field dense grow">
                <label htmlFor="tag">タグを追加</label>
                <input id="tag" value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="例: 作り置き" />
              </div>
              <IconButton type="submit" icon="add" label="タグを追加" variant="tonal" />
            </form>
            {r.hiddenTags.length > 0 && (
              <div className="body-small muted">
                非表示の自動タグ: {r.hiddenTags.map((t) => (
                  <button key={t} className="chip small state" style={{ margin: 2 }} onClick={() => set({ hiddenTags: r.hiddenTags.filter((x) => x !== t) })}>{t} を戻す</button>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {busy && <div className="scrim"><LoadingIndicator contained /></div>}
      <Dialog
        open={confirmDel != null}
        onClose={() => setConfirmDel(null)}
        title="レシピを削除しますか？"
        icon="del"
        actions={<><Button variant="text" onClick={() => setConfirmDel(null)}>キャンセル</Button><Button variant="error" onClick={remove}>削除</Button></>}
      >
        <p className="body-medium">「{r.title}」を削除します。{confirmDel ? `献立表で使われている ${confirmDel} 件からも削除されます。` : ''}</p>
      </Dialog>
      {detailOpen && <NutrientDetail calc={calc} servings={r.servings} onClose={() => setDetailOpen(false)} />}
      {pdfOpen && <PdfExport recipe={r} calc={calc} onDone={() => setPdfOpen(false)} />}
    </>
  );
}

function PhotoPick({ blob, label, width, onPick, onClear }: { blob: Blob | null; label: string; width?: number; onPick: () => void; onClear: () => void }) {
  const url = useObjectUrl(blob);
  return (
    <div style={{ width: width ?? '100%', maxWidth: '100%' }}>
      <button type="button" className="photo-pick state" onClick={onPick} aria-label={label}>
        {url ? <img src={url} alt="" /> : <span className="stack" style={{ alignItems: 'center', gap: 4 }}><Icon name="photo" /><span className="label-medium">{label}</span></span>}
        {url && (
          <span className="icon-btn xs rm" role="button" aria-label="画像を削除" onClick={(e) => { e.stopPropagation(); onClear(); }}>
            <Icon name="close" size="sm" />
          </span>
        )}
      </button>
    </div>
  );
}

function IngredientRow({ ing, calc, onChange, onRemove }: { ing: Ingredient; calc: IngredientCalc; onChange: (p: Partial<Ingredient>) => void; onRemove: () => void }) {
  const { foods } = useApp();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const [learned, setLearned] = useState<string[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const food = foods.get(ing.foodId);

  useEffect(() => {
    const t = setTimeout(() => ing.label.trim() && repo.learnedFoods(ing.label).then(setLearned), 150);
    return () => clearTimeout(t);
  }, [ing.label]);
  const candidates = useMemo(() => (open ? foods.search(ing.label, learned, 15) : []), [open, foods, ing.label, learned]);

  useEffect(() => {
    const h = (e: MouseEvent) => wrap.current && !wrap.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const pick = (f: Food) => {
    onChange({ foodId: f.id, label: ing.label.trim() || f.display.split(' ')[0] });
    setOpen(false);
  };

  const methodLabel = (m: CookMethod) => (m === 'レンジ' ? '電子レンジ' : m);

  return (
    <div className="ing-row">
      <div className="ac" ref={wrap}>
        <div className="field dense">
          <input
            aria-label="食材名"
            placeholder="食材名（例: 鶏もも肉）"
            value={ing.label}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onChange({ label: e.target.value });
              setOpen(true);
              setSel(0);
            }}
            onKeyDown={(e) => {
              if (!open || !candidates.length) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(candidates.length - 1, s + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === 'Enter') { e.preventDefault(); pick(candidates[sel]); }
              if (e.key === 'Escape') setOpen(false);
            }}
          />
        </div>
        {open && candidates.length > 0 && (
          <div className="ac-list" role="listbox">
            {candidates.map((f, k) => (
              <button key={f.id} type="button" role="option" aria-selected={k === sel} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(f)}>
                <span>{f.display}</span>
                <small>{f.kcal ?? '-'}kcal/100g{f.refuse ? ` 廃棄${f.refuse}%` : ''}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="field dense">
        <input aria-label="分量" type="number" inputMode="decimal" min={0} step="any" value={ing.unit === '少々' ? '' : ing.amount || ''} disabled={ing.unit === '少々'} onChange={(e) => onChange({ amount: Number(e.target.value) })} />
      </div>
      <div className="field dense">
        <select aria-label="単位" value={ing.unit} onChange={(e) => onChange({ unit: e.target.value as Ingredient['unit'] })}>
          {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div className="field dense ing-method">
        <select
          aria-label="調理法"
          title={`自動判定: ${methodLabel(calc.detected)}（${calc.detectedReason}）`}
          value={ing.methodOverride ?? ''}
          onChange={(e) => onChange({ methodOverride: (e.target.value || null) as CookMethod | null })}
        >
          <option value="">自動: {methodLabel(calc.detected)}</option>
          {COOK_METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
        </select>
      </div>
      <span className="label-large ing-kcal" style={{ textAlign: 'right', minWidth: 64 }}>{Math.round(calc.nutrients.kcal)} kcal</span>
      <IconButton size="xs" icon="close" label="食材を削除" onClick={onRemove} />
      <div className="ing-food">
        {food ? (
          <>
            <span>📗 {calc.resolved?.food.display ?? food.display}</span>
            {calc.grams != null && calc.grams > 0 && (
              <span>
                {Math.round(calc.grams)}g
                {calc.edibleGrams !== calc.grams && ` → 可食部 ${Math.round(calc.edibleGrams)}g`}
                {calc.resolved && calc.resolved.yieldRatio !== 1 && ` → 調理後 ${Math.round(calc.cookedGrams)}g`}
              </span>
            )}
            {calc.resolved?.note && <span className="chip small auto">{calc.resolved.note}</span>}
            {calc.excluded && <span className="chip small selected">計算から除外: {calc.excluded}</span>}
            {(food.refuse ?? 0) > 0 && (
              <label className="row" style={{ gap: 4 }}>
                <input type="checkbox" checked={ing.netWeight} onChange={(e) => onChange({ netWeight: e.target.checked })} />
                正味重量で入力（廃棄率{food.refuse}%を引かない）
              </label>
            )}
          </>
        ) : (
          ing.label.trim() && <span>成分表の食品を候補から選んでください</span>
        )}
        {calc.warning && food && <span className="warn">⚠ {calc.warning}</span>}
      </div>
    </div>
  );
}

/** 成分表の全項目（可食部100g当たりの表）を1人分に合算して表示 */
function NutrientDetail({ calc, servings, onClose }: { calc: RecipeCalc; servings: number; onClose: () => void }) {
  const [rows, setRows] = useState<{ title: string; items: { label: string; unit: string | null; value: number; partial: boolean }[] }[] | null>(null);
  useEffect(() => {
    (async () => {
      const used = calc.items.filter((c) => c.resolved && c.cookedGrams > 0);
      const details = await Promise.all(used.map((c) => repo.foodDetail(c.resolved!.food.id)));
      const per100 = ['main', 'amino1', 'fatty1', 'carb_main', 'carb_fiber', 'carb_organic'];
      const tables = new Map<string, { title: string; cols: { id: string; label: string; unit: string | null }[]; sum: number[]; missing: boolean[] }>();
      details.forEach((d, i) => {
        const g = used[i].cookedGrams / 100 / Math.max(1, servings);
        for (const t of d) {
          if (!per100.includes(t.id)) continue;
          const e = tables.get(t.id) ?? { title: t.title, cols: t.columns, sum: t.columns.map(() => 0), missing: t.columns.map(() => false) };
          t.values.forEach((v, k) => {
            if (v == null) e.missing[k] = true;
            else e.sum[k] += v * g;
          });
          tables.set(t.id, e);
        }
      });
      setRows(
        per100.filter((id) => tables.has(id)).map((id) => {
          const t = tables.get(id)!;
          return {
            title: t.title,
            items: t.cols.map((c, k) => ({ label: c.label, unit: c.unit, value: t.sum[k], partial: t.missing[k] }))
              .filter((x) => !['REFUSE'].includes(x.label)),
          };
        }),
      );
    })();
  }, [calc, servings]);
  return (
    <Dialog open onClose={onClose} title="1人分の成分（全項目）" icon="info">
      {!rows ? (
        <LoadingIndicator />
      ) : (
        <div className="stack">
          <p className="body-small muted">※ 調理後重量に換算して合算。「*」は一部の食材に収載値がない項目です。</p>
          {rows.map((t) => (
            <div key={t.title}>
              <h3 className="title-small emph">{t.title}</h3>
              <table className="detail-table">
                <tbody>
                  {t.items.map((x, i) => (
                    <tr key={i}>
                      <td>{x.label}</td>
                      <td>{x.value < 10 ? x.value.toFixed(2) : x.value.toFixed(1)} {x.unit?.replace('/100g', '')}{x.partial ? ' *' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}

/** A4縦1枚に収まるPDFを生成（画面外に描画してから画像化） */
function PdfExport({ recipe, calc, onDone }: { recipe: Recipe; calc: RecipeCalc; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const snack = useSnack();
  const thumb = useObjectUrl(recipe.thumbnail);
  const [stepUrls] = useState(() => recipe.steps.map((s) => (s.photo ? URL.createObjectURL(s.photo) : null)));
  useEffect(() => () => stepUrls.forEach((u) => u && URL.revokeObjectURL(u)), [stepUrls]);
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        await exportA4(ref.current!, `${recipe.title || 'recipe'}.pdf`);
        snack('PDFを出力しました');
      } catch (e: any) {
        snack(`PDF出力に失敗しました: ${e.message ?? e}`, true);
      } finally {
        onDone();
      }
    }, 100);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const steps = recipe.steps.filter((s) => s.text.trim() || s.photo);
  const tags = [...new Set([...recipe.tags, ...recipe.autoTags.filter((t) => !recipe.hiddenTags.includes(t))])];
  return (
    <>
      <div className="scrim"><LoadingIndicator contained label="PDFを作成中" /></div>
      {createPortal(
        <div className="pdf-host" aria-hidden>
          <div className="pdf-page" ref={ref}>
            <div className="pdf-inner">
              <h1>{recipe.title}</h1>
              <div className="pdf-nut">
                <span>{recipe.servings}人分</span>
                <span>{recipe.category}</span>
                {NUTRIENT_KEYS.map((k) => <span key={k}>{NUTRIENT_META[k].label} {fmt(k, calc.perServing[k])}{NUTRIENT_META[k].unit}</span>)}
              </div>
              {thumb && <img className="hero" src={thumb} alt="" />}
              <div className="pdf-cols">
                <div>
                  <h2>材料（{recipe.servings}人分）</h2>
                  <table>
                    <tbody>
                      {recipe.ingredients.filter((i) => i.label.trim()).map((i, k) => (
                        <tr key={k}><td>{i.label}</td><td>{i.unit === '少々' ? '少々' : ['大さじ', '小さじ', 'カップ'].includes(i.unit) ? `${i.unit}${i.amount}` : `${i.amount}${i.unit}`}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <h2>作り方</h2>
                  {steps.map((s, k) => (
                    <div key={k} className={`pdf-step ${stepUrls[recipe.steps.indexOf(s)] ? '' : 'nophoto'}`}>
                      <b>{k + 1}</b>
                      <div>{s.text}</div>
                      {stepUrls[recipe.steps.indexOf(s)] && <img src={stepUrls[recipe.steps.indexOf(s)]!} alt="" />}
                    </div>
                  ))}
                </div>
              </div>
              <div className="pdf-nut" style={{ marginTop: 10 }}>{tags.map((t) => <span key={t}>#{t}</span>)}</div>
              <div className="pdf-foot">栄養価は1人分。出典: 文部科学省「日本食品標準成分表（八訂）増補2023年」を加工して作成</div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
