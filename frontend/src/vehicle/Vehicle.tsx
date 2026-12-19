import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { CarFront, Rotate3D } from 'lucide-react';
import type { Car } from '@/types';
import { carName, useCopy } from '@/dashboard/format';
import { catalog, factoryPaint, posters, vehicleAsset, vehicleBody } from './model';
import { dragYaw, homeAngle, returnYaw } from './orbit';
import { posterFrame, type Paint } from './paint';
import type { Studio } from './studio';

let loading: Promise<Studio> | undefined;
function acquire() {
  if (!loading) {
    loading = import('./studio')
      .then(({ Studio }) => new Studio())
      .catch((error) => {
        loading = undefined;
        throw error;
      });
  }
  return loading;
}

// Only the unconnected welcome screen has no car. Never substitute its
// example vehicle for an unidentified record returned by TeslaMate.
function artwork(car?: Car) {
  return car ? vehicleBody(car) : 'highland';
}

function defaultPaint(car?: Car): Paint {
  return car ? factoryPaint(car) : 'silver';
}

export function VehiclePoster({ car, paint = defaultPaint(car) }: { car?: Car; paint?: Paint }) {
  const body = artwork(car);
  const { group, row, count } = posterFrame(paint);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!failed) return;
    const retry = () => setFailed('');
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed]);
  const url = body ? vehicleAsset(body, group) : '';
  if (!body || url === failed) return <CarFront className="vehicle-placeholder" aria-hidden />;
  const { width, height } = posters[body];
  return (
    <svg
      className="car"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={catalog[body].name}
      data-body={body}
      data-paint={paint}
      overflow="hidden"
    >
      <svg width={width} height={height} overflow="hidden">
        <image
          key={url}
          href={url}
          y={-row * height}
          width={width}
          height={count * height}
          onError={() => setFailed(url)}
        />
      </svg>
    </svg>
  );
}

interface Props {
  car?: Car;
  paint?: Paint;
  className: string;
  active?: boolean;
  onOpen?: () => void;
  onAvailability?: (ready: boolean) => void;
  reset?: number;
}

// One on-demand scene is moved between the status board and inspector. The
// poster underneath remains available while the mesh loads or WebGL is lost.
export function Vehicle({
  car,
  paint = defaultPaint(car),
  active = true,
  className,
  onOpen,
  onAvailability,
  reset,
}: Props) {
  const copy = useCopy();
  const host = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  const [previewRequested, setPreviewRequested] = useState(false);
  const canPreview = !car && !!window.WebGL2RenderingContext;
  const showScene = active && (!!car || previewRequested);
  const dashboard = !!onOpen;
  const instance = useRef<Studio>();
  const drag = useRef<{ id: number; x: number; y: number; yaw: number }>();
  const consumed = useRef(false);
  const frame = useRef(0);
  const idle = useRef<number>();
  const returning = useRef(0);
  const body = artwork(car);
  const latestPaint = useRef(paint);
  function stopReturn() {
    window.clearTimeout(idle.current);
    cancelAnimationFrame(returning.current);
  }
  function scheduleReturn() {
    stopReturn();
    const studio = instance.current;
    if (!studio || drag.current || studio.yaw === homeAngle) return;
    idle.current = window.setTimeout(() => {
      const start = performance.now();
      const from = studio.yaw;
      const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.hidden;
      const tick = (now: number) => {
        const el = host.current;
        if (!el || studio.canvas.parentNode !== el || instance.current !== studio) return;
        const progress = animate ? Math.max(0, now - start) / 560 : 1;
        studio.yaw = returnYaw(from, progress);
        studio.draw(el.clientWidth, el.clientHeight);
        if (progress < 1) returning.current = requestAnimationFrame(tick);
      };
      tick(start);
    }, 5000);
  }
  const draw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = host.current,
        studio = instance.current;
      if (!studio || !el || studio.canvas.parentNode !== el) return;
      studio.draw(el.clientWidth, el.clientHeight);
    });
  };

  useLayoutEffect(() => {
    latestPaint.current = paint;
    if (instance.current) {
      instance.current.finish(paint);
      draw();
    }
  }, [paint]);

  useLayoutEffect(() => {
    if (!showScene || !body || !window.WebGL2RenderingContext || !host.current) return;
    const target = host.current;
    let disposed = false;
    const observer = new ResizeObserver(draw);
    // A mesh can finish decoding between WebKit's resize callbacks for the
    // dashboard. Subscribe on a frame boundary, independently of that promise.
    const observeFrame = requestAnimationFrame(() => observer.observe(target));
    const lost = (e: Event) => {
      e.preventDefault();
      stopReturn();
      drag.current = undefined;
      if (instance.current) instance.current.yaw = homeAngle;
      setReady(false);
    };
    const restored = () => {
      setReady(true);
      draw();
    };
    const mount = async () => {
      try {
        const studio = await acquire();
        if (disposed) return;
        await studio.select(body);
        if (disposed) return;
        instance.current = studio;
        studio.yaw = homeAngle;
        studio.finish(latestPaint.current);
        studio.canvas.addEventListener('webglcontextlost', lost);
        studio.canvas.addEventListener('webglcontextrestored', restored);
        target.append(studio.canvas);
        studio.draw(target.clientWidth, target.clientHeight);
        setReady(!studio.renderer.getContext().isContextLost());
      } catch {
        if (disposed) return;
        setReady(false);
        window.addEventListener('online', mount, { once: true });
      }
    };
    // Give the dashboard and lightweight poster a paint before starting Three.
    // Explicit requests (inspector or welcome preview) and warm scenes skip the wait.
    let startFrame: number | undefined;
    let startIdle: number | undefined;
    if (dashboard && !loading) {
      startFrame = requestAnimationFrame(() => {
        if (window.requestIdleCallback) {
          startIdle = window.requestIdleCallback(() => void mount(), { timeout: 1000 });
        } else {
          startFrame = requestAnimationFrame(() => void mount());
        }
      });
    } else {
      void mount();
    }
    return () => {
      disposed = true;
      if (startFrame !== undefined) cancelAnimationFrame(startFrame);
      if (startIdle !== undefined) window.cancelIdleCallback(startIdle);
      stopReturn();
      window.removeEventListener('online', mount);
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(observeFrame);
      observer.disconnect();
      const el = instance.current?.canvas;
      el?.removeEventListener('webglcontextlost', lost);
      el?.removeEventListener('webglcontextrestored', restored);
      if (el?.parentNode === target) el.remove();
      instance.current = undefined;
      drag.current = undefined;
      setReady(false);
    };
  }, [showScene, body, dashboard]);
  useEffect(() => {
    onAvailability?.(ready);
  }, [ready, onAvailability]);
  useEffect(() => {
    if (reset && instance.current) {
      stopReturn();
      drag.current = undefined;
      instance.current.yaw = homeAngle;
      draw();
    }
  }, [reset]);
  function start(e: PointerEvent<HTMLButtonElement>) {
    const s = instance.current;
    if (!s || !e.isPrimary || e.button !== 0) return;
    stopReturn();
    consumed.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: s.yaw };
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current,
      s = instance.current;
    if (!s || !d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!consumed.current && Math.hypot(dx, dy) < 5) return;
    consumed.current = true;
    s.yaw = dragYaw(d.yaw, dx, e.currentTarget.clientWidth);
    draw();
  }
  function release(e: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = undefined;
    scheduleReturn();
  }
  function keyboard(e: KeyboardEvent) {
    const s = instance.current;
    if (!s) return;
    switch (e.key) {
      case 'ArrowLeft':
        s.yaw -= 15;
        break;
      case 'ArrowRight':
        s.yaw += 15;
        break;
      case 'Home':
        s.yaw = homeAngle;
        break;
      default:
        return;
    }
    e.preventDefault();
    scheduleReturn();
    draw();
  }
  return (
    <button
      type="button"
      className={`vehicle-art ${className}${ready ? ' live' : ''}`}
      data-no-swipe
      data-body={body}
      data-paint={paint}
      aria-label={
        copy('车辆', 'Vehicle') +
        ' ' +
        (car ? carName(car) : 'Model 3') +
        (ready
          ? copy('，横拖或用左右键旋转', ', drag horizontally or use left and right arrows to rotate')
          : canPreview && !previewRequested ? copy('，点按加载 3D 预览', ', load 3D preview') : '') +
        (onOpen ? copy('，点按查看详情', ', open details') : '')
      }
      onClick={(e) => {
        if (canPreview) setPreviewRequested(true);
        if (!consumed.current || !e.detail) onOpen?.();
        consumed.current = false;
      }}
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={release}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={keyboard}
    >
      <VehiclePoster car={car} paint={paint} />
      <span className="scene-host" ref={host} />
      {(ready || (canPreview && !previewRequested)) && (
        <span className="orbit-indicator">
          <Rotate3D size={17} />
          360°
        </span>
      )}
    </button>
  );
}
