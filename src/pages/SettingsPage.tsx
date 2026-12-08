import { useEffect, useState } from 'react';
import * as repo from '../db/repo';
import { targetsFromProfile } from '../core/targets';
import { NUTRIENT_KEYS, NUTRIENT_META, type NutrientKey, type Profile } from '../core/types';
import { useApp } from '../store';
import { Button, ButtonGroup, Dialog, useSnack } from '../ui/components';

export function SettingsPage() {
  const { settings, saveSettings, targets, persistent, refreshRecipes } = useApp();
  const snack = useSnack();
  const [meta, setMeta] = useState<Record<string, string>>({});
  const [importBytes, setImportBytes] = useState<Uint8Array | null>(null);
  useEffect(() => {
    repo.foodsMeta().then((m) => setMeta(Object.fromEntries(m.map((x) => [x.key, x.value]))));
  }, []);

  const base = targetsFromProfile(settings.profile);
  const setProfile = (p: Partial<Profile>) => saveSettings({ ...settings, profile: { ...settings.profile, ...p } });
  const setOverride = (k: NutrientKey, v: string) => {
    const overrides = { ...settings.overrides };
    if (v === '') delete overrides[k];
    else overrides[k] = Number(v);
    saveSettings({ ...settings, overrides });
  };

  const exportDb = async () => {
    const bytes = await repo.exportUserDb();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.sqlite3' }));
    const d = new Date();
    a.download = `kondate-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.sqlite`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const chooseImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sqlite,.sqlite3,.db,application/octet-stream';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (f) setImportBytes(new Uint8Array(await f.arrayBuffer()));
    };
    input.click();
  };

  const doImport = async () => {
    try {
      await repo.importUserDb(importBytes!);
      setImportBytes(null);
      await refreshRecipes();
      saveSettings(await repo.getSetting('targets', settings));
      snack('バックアップから復元しました');
    } catch (e: any) {
      setImportBytes(null);
      snack(String(e.message ?? e), true);
    }
  };

  return (
    <>
      <header className="top-bar">
        <h1 className="headline-small emph title" style={{ margin: 0 }}>設定</h1>
      </header>
      <div className="page stack" style={{ maxWidth: 820, gap: 16 }}>
        <section className="card section">
          <h2 className="title-large emph" style={{ margin: 0 }}>1日の目標</h2>
          <p className="body-medium muted" style={{ margin: 0 }}>
            「日本人の食事摂取基準（2025年版）」の推定エネルギー必要量と、エネルギー比率 P15%・F25%・C60%、食塩相当量の目標量から自動で算出します。
          </p>
          <div className="row">
            <span className="label-large" style={{ width: 96 }}>性別</span>
            <ButtonGroup label="性別" value={settings.profile.sex} onChange={(sex) => setProfile({ sex })} options={[{ value: 'female', label: '女性' }, { value: 'male', label: '男性' }]} />
          </div>
          <div className="row">
            <span className="label-large" style={{ width: 96 }}>年齢</span>
            <div className="field dense" style={{ width: 120 }}>
              <input type="number" min={1} max={110} aria-label="年齢" value={settings.profile.age} onChange={(e) => setProfile({ age: Math.max(1, Number(e.target.value) || 1) })} />
            </div>
            <span className="body-medium">歳</span>
          </div>
          <div className="row">
            <span className="label-large" style={{ width: 96 }}>身体活動</span>
            <ButtonGroup
              label="身体活動レベル"
              value={settings.profile.pal}
              onChange={(pal) => setProfile({ pal })}
              options={[{ value: 1, label: '低い' }, { value: 2, label: 'ふつう' }, { value: 3, label: '高い' }]}
            />
          </div>
          <div className="stack" style={{ gap: 8 }}>
            {NUTRIENT_KEYS.map((k) => (
              <div key={k} className="row">
                <span className="label-large" style={{ width: 96 }}>{NUTRIENT_META[k].label}</span>
                <div className="field dense" style={{ width: 140 }}>
                  <input
                    type="number"
                    step="any"
                    aria-label={`${NUTRIENT_META[k].label}の目標`}
                    placeholder={String(base[k])}
                    value={settings.overrides[k] ?? ''}
                    onChange={(e) => setOverride(k, e.target.value)}
                  />
                </div>
                <span className="body-medium">{NUTRIENT_META[k].unit}{k === 'nacl' ? ' 未満' : ''}</span>
                <span className="body-small muted">
                  {settings.overrides[k] != null ? `（自動: ${base[k]}）` : `自動: ${targets[k]}`}
                </span>
              </div>
            ))}
            <p className="body-small muted" style={{ margin: 0 }}>空欄なら自動値を使います。値を入れるとその値で判定します。</p>
          </div>
        </section>

        <section className="card section">
          <h2 className="title-large emph" style={{ margin: 0 }}>データのバックアップ</h2>
          <p className="body-medium muted" style={{ margin: 0 }}>
            レシピ・献立・画像はこの端末のブラウザ内（OPFS）にだけ保存されています。
            {!persistent && <strong className="ng"> このブラウザでは永続保存ができないため、閉じるとデータが消えます。</strong>}
            別の端末へ移すときや、ブラウザのデータを消す前にバックアップしてください。
          </p>
          <div className="row">
            <Button icon="download" onClick={exportDb}>バックアップを保存</Button>
            <Button variant="tonal" icon="upload" onClick={chooseImport}>バックアップから復元</Button>
          </div>
        </section>

        <section className="card section">
          <h2 className="title-large emph" style={{ margin: 0 }}>成分表データ</h2>
          <p className="body-medium" style={{ margin: 0 }}>
            出典: {meta.publisher}「{meta.title}」（{meta.license}）を加工して作成。
            <br />
            <a href={meta.source_url} target="_blank" rel="noreferrer">{meta.source_url}</a>
          </p>
          <p className="body-small muted" style={{ margin: 0 }}>
            調理後の値を使う場合の重量変化率は、成分表の生・調理後の成分値（たんぱく質・乾物量）から推定しています。
          </p>
        </section>
      </div>
      <Dialog
        open={!!importBytes}
        onClose={() => setImportBytes(null)}
        title="バックアップから復元しますか？"
        icon="upload"
        actions={<><Button variant="text" onClick={() => setImportBytes(null)}>キャンセル</Button><Button variant="error" onClick={doImport}>復元する</Button></>}
      >
        <p className="body-medium">現在のレシピ・献立・設定はすべてバックアップの内容に置き換わります。</p>
      </Dialog>
    </>
  );
}
