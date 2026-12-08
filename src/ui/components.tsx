import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ICONS, type IconName } from './icons';

export function Icon({ name, size }: { name: IconName; size?: 'sm' }) {
  return <span className={`icon ${size ?? ''}`} aria-hidden dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'filled' | 'tonal' | 'outlined' | 'text' | 'tertiary' | 'error';
  size?: 'xs' | 's' | 'm' | 'l';
  icon?: IconName;
  square?: boolean;
};

export function Button({ variant = 'filled', size = 's', icon, square, className = '', children, ...rest }: BtnProps) {
  return (
    <button type="button" className={`btn state ${variant} ${size} ${square ? 'square' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

type IconBtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  variant?: 'standard' | 'filled' | 'tonal' | 'outlined';
  size?: 'xs' | 's' | 'm' | 'l';
  wide?: boolean;
};

export function IconButton({ icon, label, variant = 'standard', size = 's', wide, className = '', ...rest }: IconBtnProps) {
  return (
    <button type="button" aria-label={label} title={label} className={`icon-btn state ${variant} ${size} ${wide ? 'wide' : ''} ${className}`} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

/** M3 Expressive の connected button group（単一選択） */
export function ButtonGroup<T extends string | number>({
  value, options, onChange, size, label,
}: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; size?: 's'; label: string }) {
  return (
    <div className={`btn-group ${size ?? ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className="state" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.value === value && <Icon name="check" size="sm" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function LoadingIndicator({ contained, label }: { contained?: boolean; label?: string }) {
  return (
    <div role="progressbar" aria-label={label ?? '読み込み中'} className={`loading ${contained ? 'contained' : ''}`}>
      <i />
    </div>
  );
}

export function Dialog({
  open, onClose, title, icon, children, actions,
}: { open: boolean; onClose: () => void; title: ReactNode; icon?: IconName; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="scrim" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal aria-label={typeof title === 'string' ? title : undefined} onClick={(e) => e.stopPropagation()}>
        <header>
          {icon && <span style={{ color: 'var(--md-sys-color-secondary)' }}><Icon name={icon} /></span>}
          <h2 className="headline-small" style={{ margin: 0, flex: 1 }}>{title}</h2>
          <IconButton icon="close" label="閉じる" onClick={onClose} />
        </header>
        <div className="body">{children}</div>
        {actions && <footer>{actions}</footer>}
      </div>
    </div>
  );
}

// ---------- Snackbar ----------
type Snack = { text: string; error?: boolean; id: number };
const SnackCtx = createContext<(text: string, error?: boolean) => void>(() => {});
export const useSnack = () => useContext(SnackCtx);

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack | null>(null);
  const timer = useRef<number>(0);
  const show = useCallback((text: string, error = false) => {
    window.clearTimeout(timer.current);
    setSnack({ text, error, id: Date.now() });
    timer.current = window.setTimeout(() => setSnack(null), error ? 6000 : 3000);
  }, []);
  return (
    <SnackCtx.Provider value={show}>
      {children}
      {snack && (
        <div key={snack.id} className={`snackbar body-medium ${snack.error ? 'error' : ''}`} role="status">
          <span className="grow">{snack.text}</span>
        </div>
      )}
    </SnackCtx.Provider>
  );
}

/** Blob を object URL に（アンマウント時に解放） */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
