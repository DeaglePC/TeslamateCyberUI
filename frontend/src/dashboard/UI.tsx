import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, ChevronRight, RefreshCw, X, type LucideIcon } from 'lucide-react';
import { formatDuration } from '@/utils/format';
import { useSettingsStore } from '@/store/settings';
import { appName, blank, useCopy, valid } from './format';

export function Brand() {
  return (
    <span className="brand">
      <img src="/cyber.svg" width="36" height="36" alt="" />
      {appName}
    </span>
  );
}

type SegmentProps<T extends string> = {
  label: string;
  choices: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
};
export function Segment<T extends string>({ choices, value, label, onChange, disabled }: SegmentProps<T>) {
  return (
    <div className="seg" role="group" aria-label={label} data-no-swipe>
      {choices.map(([id, name]) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === value}
          disabled={disabled}
          onClick={() => onChange(id)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function Sheet({
  title,
  onClose,
  children,
  className = '',
  closeDisabled = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  closeDisabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const copy = useCopy();
  useEffect(() => {
    const dialog = ref.current!;
    const active = document.activeElement;
    dialog.showModal();
    if (!dialog.querySelector('[autofocus]')) {
      dialog.focus({ preventScroll: true });
    }
    window.dispatchEvent(new Event('cyber-navigation'));
    return () => {
      dialog.close();
      if (active instanceof HTMLElement && active.isConnected) active.focus({ preventScroll: true });
      window.dispatchEvent(new Event('cyber-navigation'));
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`cy-sheet ${className}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) onClose();
      }}
    >
      <div className="sheet-frame">
        <header className="between">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-btn surface sheet-close"
            aria-label={copy('关闭', 'Close')}
            onClick={onClose}
            disabled={closeDisabled}
          >
            <X size={19} />
          </button>
        </header>
        <div className="sheet-body" tabIndex={0}>
          {children}
        </div>
      </div>
    </dialog>,
    document.body
  );
}

export function Metric({
  value,
  unit,
  className = '',
}: {
  value: ReactNode;
  unit?: string;
  className?: string;
}) {
  return (
    <span className={`num ${className}`}>
      {value}
      {unit && value !== '—' && <span className="unit">{unit}</span>}
    </span>
  );
}

// Keep each number with its unit so a long elapsed time can wrap between them.
export function FactDuration({ minutes }: { minutes?: number | null }) {
  const language = useSettingsStore((s) => s.language);
  if (!valid(minutes) || minutes < 0) return blank;
  const total = Math.floor(minutes);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  const hourLabel =
    language === 'zh'
      ? mins
        ? '时'
        : '小时'
      : language === 'zh-TW'
        ? mins
          ? '時'
          : '小時'
        : language === 'ja'
          ? '時間'
          : language === 'ko'
            ? '시간'
            : 'h';
  const minuteLabel =
    language === 'zh'
      ? hours
        ? '分'
        : '分钟'
      : language === 'zh-TW'
        ? hours
          ? '分'
          : '分鐘'
        : language === 'ja'
          ? '分'
          : language === 'ko'
            ? '분'
            : 'm';
  return (
    <time className="fact-duration" dateTime={`PT${total}M`} aria-label={formatDuration(total, language)}>
      {hours > 0 && (
        <span>
          {hours}
          <span className="unit">{hourLabel}</span>
        </span>
      )}
      {(hours === 0 || mins > 0) && (
        <span>
          {mins}
          <span className="unit">{minuteLabel}</span>
        </span>
      )}
    </time>
  );
}

export type Fact = [string, ReactNode, string?, LucideIcon?, string?];
export function Facts({ items }: { items: Fact[] }) {
  return (
    <dl className="facts">
      {items.map(([label, value, unit, Icon, hue]) => (
        <div key={label}>
          <dt>
            {Icon && <Icon size={15} style={{ color: `var(--${hue})` }} />}
            {label}
          </dt>
          <dd>
            <Metric value={value} unit={unit} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="kv">
      <span>{label}</span>
      <b>{children ?? '—'}</b>
    </div>
  );
}
export function SettingRow({
  icon: Icon,
  label,
  onClick,
  children,
  color = 'accent',
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  children: ReactNode;
  color?: string;
}) {
  const inner = (
    <>
      <span className="cfg-label">
        <Icon size={18} style={{ color: `var(--${color})` }} />
        {label}
      </span>
      <span className="cfg-value">{children}</span>
      {onClick && <ChevronRight size={15} />}
    </>
  );
  return onClick ? (
    <button type="button" className="pref-row" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="pref-row">{inner}</div>
  );
}
export function Notice({
  text,
  retry,
  children,
  loading = false,
}: {
  text: string;
  retry?: () => void;
  children?: ReactNode;
  loading?: boolean;
}) {
  const copy = useCopy();
  return (
    <div className="notice" role={retry ? 'alert' : 'status'}>
      {loading ? <RefreshCw size={18} className="spinning" /> : retry ? <AlertCircle size={19} /> : null}
      <span>{text}</span>
      {retry && (
        <button type="button" className="text-action" onClick={retry}>
          {copy('重试', 'Retry')}
        </button>
      )}
      {children}
    </div>
  );
}
