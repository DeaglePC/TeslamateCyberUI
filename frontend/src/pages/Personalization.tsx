import { useLayoutEffect, useRef, useState, type CSSProperties, type ChangeEvent } from 'react';
import {
  Check,
  Crop,
  ImagePlus,
  ImageUp,
  LoaderCircle,
  Pipette,
  RotateCcw,
  Trash2,
  Watch,
} from 'lucide-react';
import { ImageCropper } from '@/components/ImageCropper';
import { Sheet } from '@/dashboard/UI';
import { appName, carName, formatted, lengthUnit, range, useCopy, valid } from '@/dashboard/format';
import { useVehicle } from '@/dashboard/VehicleData';
import { useMedia } from '@/dashboard/media';
import { defaultEffects, useSettingsStore, type AppearanceChange } from '@/store/settings';
import { themeConfigs, themeNames } from '@/utils/theme';
import { VehiclePoster } from '@/vehicle/Vehicle';
import '@/dashboard/appearance.css';

type Effects = typeof defaultEffects;
type Preset = keyof typeof themeConfigs;
const presets = Object.keys(themeConfigs) as Preset[];

function WallpaperPreview({ effects }: { effects: Effects }) {
  const { car, primary, paint, charging } = useVehicle();
  const { backgroundImage, unit, language } = useSettingsStore();
  const soc = primary?.hasBattery === false ? null : primary?.batteryLevel;
  const remaining = primary && range(primary, unit);
  const levelColor = charging ? 'var(--charge)' : valid(soc) && soc <= 20 ? 'var(--warn)' : 'var(--drive)';
  return (
    <div
      className={`wallpaper-preview${backgroundImage ? ' has-photo' : ''}`}
      style={
        {
          '--card-opacity': effects.cardOpacity + '%',
          '--card-blur': effects.cardBlur + 'px',
        } as CSSProperties
      }
      aria-hidden
    >
      {backgroundImage && <img className="wallpaper-photo" alt="" src={backgroundImage} />}
      <div className="wallpaper-card">
        <div className="wallpaper-reading">
          <strong>{car ? carName(car) : appName(language)}</strong>
          <div className="num">
            {valid(soc) ? soc : '—'}
            <span className="unit">%</span>
          </div>
          <div className="wallpaper-battery">
            <i style={{ width: (valid(soc) ? soc : 0) + '%', background: levelColor }} />
          </div>
          {valid(remaining) && (
            <small>
              {formatted(remaining)} {lengthUnit(unit)}
            </small>
          )}
        </div>
        <span className="wallpaper-car">
          <VehiclePoster car={car} paint={car ? paint : undefined} />
        </span>
      </div>
    </div>
  );
}

function EffectSlider({
  label,
  value,
  max,
  unit,
  onPreview,
  onCommit,
  disabled,
}: {
  label: string;
  value: number;
  max: number;
  unit: string;
  onPreview: (next: number) => void;
  onCommit: (next: number) => void;
  disabled: boolean;
}) {
  const changed = useRef(false);
  const commit = (input: HTMLInputElement) => {
    if (!changed.current) return;
    changed.current = false;
    onCommit(input.valueAsNumber);
  };
  return (
    <label className="appearance-slider">
      <span>{label}</span>
      <input
        type="range"
        min="0"
        max={max}
        step="1"
        value={value}
        disabled={disabled}
        aria-label={label}
        aria-valuetext={value + unit}
        style={{ '--progress': (value / max) * 100 + '%' } as CSSProperties}
        onChange={(e) => {
          changed.current = true;
          onPreview(e.currentTarget.valueAsNumber);
        }}
        onPointerUp={(e) => commit(e.currentTarget)}
        onPointerCancel={(e) => commit(e.currentTarget)}
        onKeyUp={(e) => commit(e.currentTarget)}
        onBlur={(e) => commit(e.currentTarget)}
      />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}

function ExtractedColors() {
  const copy = useCopy();
  const palette = [
    [copy('主题', 'Accent'), 'accent'],
    [copy('页面', 'Page'), 'page'],
    [copy('卡片', 'Card'), 'card'],
    [copy('驾驶', 'Drive'), 'drive'],
    [copy('充电', 'Charge'), 'charge'],
    [copy('电量', 'Battery'), 'energy'],
  ];
  return (
    <details className="appearance-palette">
      <summary>{copy('查看配色', 'View colors')}</summary>
      <div>
        {palette.map(([label, token]) => (
          <span key={token}>
            <i style={{ background: `var(--${token})` }} />
            {label}
          </span>
        ))}
      </div>
    </details>
  );
}

export default function Personalization({ onClose }: { onClose: () => void }) {
  const copy = useCopy();
  const solidCards = useMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
  const {
    theme,
    language,
    backgroundImage,
    backgroundOriginalImage,
    backgroundLoaded,
    cardOpacity,
    cardBlur,
    autoThemeFromBg: auto,
    autoThemePrimaryColor,
    saveAppearance,
    uploadBackgroundImage,
    deleteBackgroundImage,
    watchWallpaper,
    setWatchWallpaper,
  } = useSettingsStore();
  const file = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Effects>();
  const effects = draft ?? { cardOpacity, cardBlur };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [source, setSource] = useState('');
  const [removing, setRemoving] = useState(false);
  const stage = source ? 'crop' : removing ? 'remove' : 'main';
  const title =
    stage === 'crop'
      ? copy('裁剪背景', 'Crop wallpaper')
      : stage === 'remove'
        ? copy('删除背景', 'Delete wallpaper')
        : copy('主题与背景', 'Themes and wallpaper');

  // The native shell's Back button targets the open dialog. Keep all three
  // views in that same dialog so cropping never falls behind the top layer.
  useLayoutEffect(() => {
    const body = content.current?.closest<HTMLElement>('.sheet-body');
    if (body) {
      body.scrollTop = 0;
      body.focus({ preventScroll: true });
    }
  }, [stage]);
  useLayoutEffect(() => {
    if (error) content.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
  }, [error]);

  function back() {
    setError('');
    setSource('');
    setRemoving(false);
  }
  async function run(work: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch {
      setError(message);
    } finally {
      setBusy(false);
    }
  }
  const update = (change: AppearanceChange) =>
    run(
      async () => {
        try {
          await saveAppearance(change);
        } finally {
          setDraft(undefined);
        }
      },
      copy('保存失败，请检查连接后重试。', 'Could not save. Check your connection and try again.')
    );
  function choose(id: Preset) {
    if (!auto && id === theme) return;
    void update({ theme: id, autoThemeFromBg: false });
  }
  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const image = input.files?.[0];
    input.value = '';
    if (!image) return;
    if (!image.type.startsWith('image/')) return setError(copy('请选择图片文件。', 'Choose an image file.'));
    if (image.size > 30 * 1024 * 1024)
      return setError(copy('请选择不超过 30 MB 的图片。', 'Choose an image up to 30 MB.'));
    void run(
      async () => {
        const url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(image);
        });
        const preview = new Image();
        preview.src = url;
        await preview.decode();
        setSource(url);
      },
      copy('无法读取图片，请换一张试试。', 'This image could not be read. Try a different one.')
    );
  }
  const feedback = error && (
    <p className="appearance-error" role="alert">
      {error}
    </p>
  );
  return (
    <Sheet
      title={title}
      className={`appearance-sheet appearance-${stage}${backgroundImage ? ' with-wallpaper' : ''}`}
      closeDisabled={busy}
      onClose={stage === 'main' ? onClose : back}
    >
      <div ref={content} data-no-swipe>
        {source ? (
          <ImageCropper
            imageSrc={source}
            busy={busy}
            onCancel={back}
            onCrop={(image) =>
              void run(
                async () => {
                  await uploadBackgroundImage(image, source);
                  back();
                },
                copy('上传失败，请检查连接后重试。', 'Upload failed. Check your connection and try again.')
              )
            }
          />
        ) : removing ? (
          <div className="wallpaper-confirm">
            <img src={backgroundImage} alt="" />
            <p>
              {copy(
                '背景和原图将从服务器删除。连接到此服务器的所有设备都会恢复纯色背景。',
                'The wallpaper and original image will be deleted from the server. All connected devices will return to a solid background.'
              )}
            </p>
            <div className="wallpaper-actions">
              <button type="button" className="action" disabled={busy} onClick={back}>
                {copy('取消', 'Cancel')}
              </button>
              <button
                type="button"
                className="action delete-confirm"
                disabled={busy}
                onClick={() =>
                  void run(
                    async () => {
                      await deleteBackgroundImage();
                      back();
                    },
                    copy('删除失败，请稍后重试。', 'Could not delete the wallpaper. Try again.')
                  )
                }
              >
                {busy && <LoaderCircle className="spinning" size={16} />}
                {copy('确认删除', 'Delete wallpaper')}
              </button>
            </div>
            {feedback}
          </div>
        ) : (
          <div className="appearance-content">
            <section>
              <WallpaperPreview effects={effects} />
              <input
                ref={file}
                type="file"
                hidden
                accept="image/*"
                aria-label={copy('选择背景图片', 'Choose wallpaper')}
                onChange={selectFile}
              />
              <div className="wallpaper-actions">
                {!backgroundLoaded && !backgroundImage ? (
                  <span className="row soft" role="status">
                    <LoaderCircle size={16} className="spinning" />
                    {copy('正在加载背景…', 'Loading wallpaper…')}
                  </span>
                ) : backgroundImage ? (
                  <>
                    <button
                      type="button"
                      className="action"
                      disabled={busy}
                      onClick={() => file.current?.click()}
                    >
                      <ImagePlus size={17} />
                      {copy('更换', 'Replace')}
                    </button>
                    <button
                      type="button"
                      className="action"
                      disabled={busy}
                      onClick={() => {
                        setError('');
                        setSource(backgroundOriginalImage || backgroundImage);
                      }}
                    >
                      <Crop size={17} />
                      {copy('裁剪', 'Crop')}
                    </button>
                    <button
                      type="button"
                      className="action remove-wallpaper"
                      disabled={busy}
                      onClick={() => {
                        setError('');
                        setRemoving(true);
                      }}
                    >
                      <Trash2 size={17} />
                      {copy('删除背景', 'Delete')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="action add-wallpaper"
                    disabled={busy}
                    onClick={() => file.current?.click()}
                  >
                    <ImageUp size={17} />
                    {copy('上传背景图片', 'Upload wallpaper')}
                  </button>
                )}
              </div>
              <small className="wallpaper-note">
                {!backgroundImage && backgroundLoaded && copy('图片不超过 30 MB。', 'Up to 30 MB. ')}
                {copy(
                  '背景与主题会同步到连接此服务器的设备。',
                  'Wallpaper and theme sync across devices on this server.'
                )}
              </small>
              {feedback}
            </section>
            <section className="appearance-themes">
              <h3>{copy('主题', 'Theme')}</h3>
              <div role="group" aria-label={copy('主题', 'Theme')} className="theme-presets">
                {presets.map((id) => {
                  const colors = themeConfigs[id];
                  return (
                    <button
                      type="button"
                      key={id}
                      className="theme-preset"
                      aria-pressed={!auto && theme === id}
                      disabled={busy}
                      onClick={() => choose(id)}
                    >
                      <span
                        className="theme-sample"
                        style={
                          { '--sample-page': colors.cardBg, '--sample-ink': colors.primary } as CSSProperties
                        }
                      >
                        {!auto && theme === id && <Check size={19} strokeWidth={3} />}
                      </span>
                      {themeNames[id][language]}
                    </button>
                  );
                })}
              </div>
              {backgroundImage && (
                <>
                  <button
                    type="button"
                    className="adaptive-theme"
                    role="switch"
                    aria-checked={auto}
                    disabled={busy}
                    onClick={() => void update({ autoThemeFromBg: !auto })}
                  >
                    <Pipette size={18} />
                    {copy('从背景自动取色', 'Use wallpaper colors')}
                    {auto && autoThemePrimaryColor && (
                      <i
                        aria-hidden
                        className="sampled-color"
                        style={{ background: autoThemePrimaryColor }}
                      />
                    )}
                    <span aria-hidden className="appearance-switch" />
                  </button>
                  {auto && autoThemePrimaryColor && <ExtractedColors />}
                  {window.webkit?.messageHandlers?.vehicleSnapshot && (
                    <>
                      <button
                        type="button"
                        className="adaptive-theme"
                        role="switch"
                        aria-checked={watchWallpaper}
                        disabled={busy}
                        onClick={() => setWatchWallpaper(!watchWallpaper)}
                      >
                        <Watch size={18} />
                        {copy('在 Apple Watch 显示背景', 'Show on Apple Watch')}
                        <span aria-hidden className="appearance-switch" />
                      </button>
                      <small className="watch-note">
                        {copy(
                          '开启后，仅发送裁剪后的缩略图到配对的手表。',
                          'Sends a small copy of the crop to your paired watch.'
                        )}
                      </small>
                    </>
                  )}
                </>
              )}
            </section>
            {backgroundImage && (
              <section className="appearance-effects">
                <div className="between">
                  <h3>{copy('卡片效果', 'Cards')}</h3>
                  <button
                    className="text-action"
                    disabled={
                      busy ||
                      (effects.cardBlur === defaultEffects.cardBlur &&
                        effects.cardOpacity === defaultEffects.cardOpacity)
                    }
                    type="button"
                    onClick={() => void update(defaultEffects)}
                  >
                    <RotateCcw size={14} />
                    {copy('重置', 'Reset')}
                  </button>
                </div>
                {solidCards && (
                  <small>
                    {copy(
                      '此设备按系统偏好显示不透明卡片。',
                      'System accessibility settings keep cards opaque on this device.'
                    )}
                  </small>
                )}
                {(['cardOpacity', 'cardBlur'] as const).map((key) => {
                  const opacity = key === 'cardOpacity';
                  return (
                    <EffectSlider
                      key={key}
                      label={opacity ? copy('不透明度', 'Opacity') : copy('背景模糊', 'Blur')}
                      max={opacity ? 100 : 30}
                      unit={opacity ? '%' : ' px'}
                      disabled={busy}
                      value={effects[key]}
                      onPreview={(v) => setDraft({ ...effects, [key]: v })}
                      onCommit={(v) => void update({ [key]: v })}
                    />
                  );
                })}
              </section>
            )}
          </div>
        )}
        {source && feedback}
      </div>
    </Sheet>
  );
}
