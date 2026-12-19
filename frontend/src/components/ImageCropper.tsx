import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Check, LoaderCircle, MonitorSmartphone, RotateCcw } from 'lucide-react';
import { useCopy } from '@/dashboard/format';

// Coordinates are fractions of the source image. A window resize or a tablet
// rotation changes the display size without changing any selected pixels.
const full = { left: 0, top: 0, right: 1, bottom: 1 };
type Bounds = typeof full;
const points = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof points)[number] | 'move';
type Selection = { id: number; handle: Handle; x: number; y: number; initial: Bounds };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

function adjust(current: Bounds, handle: Handle, dx: number, dy: number, rect: DOMRect): Bounds {
  const { left, top, right, bottom } = current;
  const x = dx / rect.width,
    y = dy / rect.height;
  if (handle === 'move') {
    const shiftX = clamp(x, -left, 1 - right),
      shiftY = clamp(y, -top, 1 - bottom);
    return { left: left + shiftX, top: top + shiftY, right: right + shiftX, bottom: bottom + shiftY };
  }
  const minW = Math.min(right - left, 68 / rect.width),
    minH = Math.min(bottom - top, 68 / rect.height);
  return {
    left: handle.includes('w') ? clamp(left + x, 0, right - minW) : left,
    right: handle.includes('e') ? clamp(right + x, left + minW, 1) : right,
    top: handle.includes('n') ? clamp(top + y, 0, bottom - minH) : top,
    bottom: handle.includes('s') ? clamp(bottom + y, top + minH, 1) : bottom,
  };
}

function renderCrop(image: HTMLImageElement, area: Bounds) {
  const x = Math.round(area.left * image.naturalWidth),
    y = Math.round(area.top * image.naturalHeight);
  const w = Math.max(1, Math.round(area.right * image.naturalWidth) - x);
  const h = Math.max(1, Math.round(area.bottom * image.naturalHeight) - y);
  // Keep the original for future crops, and bound the display copy for WebKit.
  let scale = Math.min(1, 4096 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  // The nginx request limit includes both base64 images and JSON framing.
  const available = 50 * 1024 * 1024 - image.src.length - 1024;
  for (let attempt = 0; attempt < 3; attempt++) {
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/jpeg', 0.9);
    if (!result.startsWith('data:image/')) break;
    if (result.length <= available) return result;
    scale *= 0.7;
  }
  throw new Error('Image could not be encoded');
}

interface Props {
  imageSrc: string;
  onCrop: (croppedImage: string) => void;
  onCancel: () => void;
  busy: boolean;
}

export function ImageCropper({ imageSrc, onCrop, onCancel, busy }: Props) {
  const copy = useCopy();
  const image = useRef<HTMLImageElement>(null);
  const drag = useRef<Selection>();
  const [size, setSize] = useState<{ w: number; h: number }>();
  const [area, setArea] = useState(full);
  const [failed, setFailed] = useState(false);
  const [encodeFailed, setEncodeFailed] = useState(false);
  const width = area.right - area.left,
    height = area.bottom - area.top;
  const names: Record<Handle, string> = {
    move: copy('移动裁剪框', 'Move selection'),
    nw: copy('左上角', 'Top left'),
    n: copy('上边', 'Top edge'),
    ne: copy('右上角', 'Top right'),
    e: copy('右边', 'Right edge'),
    se: copy('右下角', 'Bottom right'),
    s: copy('下边', 'Bottom edge'),
    sw: copy('左下角', 'Bottom left'),
    w: copy('左边', 'Left edge'),
  };
  function fitScreen() {
    if (!size) return;
    const ratio = window.innerWidth / window.innerHeight / (size.w / size.h);
    const x = (1 - Math.min(1, ratio)) / 2,
      y = (1 - Math.min(1, 1 / ratio)) / 2;
    setArea({ left: x, right: 1 - x, top: y, bottom: 1 - y });
  }
  function pointerStart(e: PointerEvent<HTMLButtonElement>, handle: Handle) {
    if (!e.isPrimary || e.button !== 0 || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, initial: area, handle };
  }
  function pointerMove(e: PointerEvent) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !image.current) return;
    setArea(
      adjust(d.initial, d.handle, e.clientX - d.x, e.clientY - d.y, image.current.getBoundingClientRect())
    );
  }
  function pointerEnd(e: PointerEvent) {
    if (drag.current?.id !== e.pointerId) return;
    // A WebView can coalesce the last frame of a fast touch drag.
    if (e.type === 'pointerup') pointerMove(e);
    drag.current = undefined;
  }
  function keyboard(e: KeyboardEvent, handle: Handle) {
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = delta[e.key];
    if (!step || !image.current) return;
    e.preventDefault();
    const amount = e.shiftKey ? 10 : 1;
    setArea(adjust(area, handle, amount * step[0], amount * step[1], image.current.getBoundingClientRect()));
  }
  function control(handle: Handle) {
    return (
      <button
        key={handle}
        type="button"
        className={`crop-${handle}`}
        aria-label={names[handle]}
        disabled={busy}
        onPointerDown={(e) => pointerStart(e, handle)}
        onKeyDown={(e) => keyboard(e, handle)}
      />
    );
  }
  function save() {
    if (!image.current || !size || busy) return;
    setEncodeFailed(false);
    try {
      onCrop(renderCrop(image.current, area));
    } catch {
      setEncodeFailed(true);
    }
  }
  return (
    <div className="wallpaper-editor">
      <div className="crop-tools between">
        <button type="button" className="text-action" onClick={fitScreen} disabled={busy || !size}>
          <MonitorSmartphone size={17} />
          {copy('适配屏幕', 'Fit screen')}
        </button>
        <button type="button" className="text-action" onClick={() => setArea(full)} disabled={busy || !size}>
          <RotateCcw size={15} />
          {copy('完整原图', 'Full image')}
        </button>
      </div>
      <div className="crop-stage">
        <div
          className="crop-photo"
          style={
            size
              ? {
                  aspectRatio: size.w / size.h,
                  width: `min(100%,calc(var(--crop-height) * ${size.w / size.h}))`,
                }
              : undefined
          }
        >
          <img
            ref={image}
            alt={copy('背景原图', 'Original photo')}
            src={imageSrc}
            draggable={false}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setFailed(true)}
          />
          {size && (
            <div
              className="crop-selection"
              style={{
                left: area.left * 100 + '%',
                top: area.top * 100 + '%',
                width: width * 100 + '%',
                height: height * 100 + '%',
              }}
              onPointerMove={pointerMove}
              onPointerUp={pointerEnd}
              onPointerCancel={pointerEnd}
              onLostPointerCapture={pointerEnd}
            >
              {control('move')}
              {points.map(control)}
            </div>
          )}
        </div>
        {!size && !failed && <LoaderCircle size={24} className="spinning" />}
      </div>
      {failed || encodeFailed ? (
        <p className="appearance-error" role="alert">
          {copy('图片无法处理，请尝试另一张图片。', 'Unable to process the image. Try another one.')}
        </p>
      ) : (
        <small className="crop-caption between">
          <span>
            {copy('拖动选框移动，拖动边角缩放。', 'Drag the selection to move it or drag an edge to resize.')}
          </span>
          {size && (
            <span>
              {Math.round(size.w * width)} × {Math.round(size.h * height)}
            </span>
          )}
        </small>
      )}
      <div className="wallpaper-actions">
        <button type="button" className="action" disabled={busy} onClick={onCancel}>
          {copy('取消', 'Cancel')}
        </button>
        <button type="button" className="action primary" disabled={busy || !size} onClick={save}>
          {busy ? <LoaderCircle size={16} className="spinning" /> : <Check size={17} />}
          {busy ? copy('正在保存…', 'Saving…') : copy('应用背景', 'Apply wallpaper')}
        </button>
      </div>
    </div>
  );
}
