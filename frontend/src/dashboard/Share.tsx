import { useCallback, useState, type RefObject } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { useSettingsStore } from '@/store/settings';
import { formatDate } from '@/utils/format';
import { useCopy } from './format';

export function Share({
  contentRef,
  detail,
}: {
  contentRef: RefObject<HTMLDivElement>;
  detail: { id: number; startDate: string };
}) {
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState(false);
  const { id } = detail;
  const copy = useCopy();
  const handleShare = useCallback(async () => {
    if (!contentRef.current || sharing) return;
    setSharing(true);
    setError(false);
    try {
      const { domToPng } = await import('modern-screenshot');
      const { backgroundImage } = useSettingsStore.getState();
      const pageColor = getComputedStyle(document.body).backgroundColor;
      const wallpaper = document.querySelector('.custom-backdrop');
      const padding = 24;
      const scaleFactor = 2;

      // Step 1: 原样截取内容（不修改任何样式）
      const contentDataUrl = await domToPng(contentRef.current, {
        scale: scaleFactor,
        filter: (node: Node) => {
          if (node instanceof HTMLElement) {
            return !node.hasAttribute('data-hide-on-share');
          }
          return true;
        },
      });

      // Step 2: 后期合成 — 在 canvas 上绘制背景 + 内容
      const contentImg = new Image();
      contentImg.src = contentDataUrl;
      await new Promise<void>((resolve, reject) => {
        contentImg.onload = () => resolve();
        contentImg.onerror = reject;
      });

      const canvasW = contentImg.width + padding * 2 * scaleFactor;
      const canvasH = contentImg.height + padding * 2 * scaleFactor;
      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d')!;

      // 绘制背景
      if (backgroundImage) {
        const bgImg = new Image();
        bgImg.src = backgroundImage;
        await new Promise<void>((resolve) => {
          bgImg.onload = () => resolve();
          bgImg.onerror = () => resolve(); // 背景加载失败则用纯色
        });
        if (bgImg.complete && bgImg.naturalWidth > 0) {
          // cover 模式绘制背景
          const scale = Math.max(canvasW / bgImg.width, canvasH / bgImg.height);
          const w = bgImg.width * scale;
          const h = bgImg.height * scale;
          ctx.drawImage(bgImg, (canvasW - w) / 2, (canvasH - h) / 2, w, h);
          // Match the actual light, dark or wallpaper-derived overlay.
          ctx.fillStyle = wallpaper ? getComputedStyle(wallpaper, '::after').backgroundColor : pageColor;
          ctx.fillRect(0, 0, canvasW, canvasH);
        } else {
          ctx.fillStyle = pageColor;
          ctx.fillRect(0, 0, canvasW, canvasH);
        }
      } else {
        ctx.fillStyle = pageColor;
        ctx.fillRect(0, 0, canvasW, canvasH);
      }

      // 绘制内容（居中，四周留白）
      ctx.drawImage(contentImg, padding * scaleFactor, padding * scaleFactor);

      // Step 3: 下载
      if (window.cyberNative === 'android') {
        window.cyberExport = canvas.toDataURL('image/png').split(',')[1];
      }
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const dateStr = detail ? formatDate(detail.startDate, 'YYYY-MM-DD') : '';
        link.download = `drive_detail_${id}_${dateStr}.png`;
        link.href = url;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }, 'image/png');
    } catch (err) {
      setError(true);
    } finally {
      setSharing(false);
    }
  }, [sharing, detail, id, contentRef]);

  return (
    <button className="text-action row" data-hide-on-share disabled={sharing} onClick={handleShare}>
      {sharing ? <LoaderCircle className="spinning" size={16} /> : <Download size={16} />}
      {error ? copy('下载失败，重试', 'Retry download') : copy('保存图片', 'Save image')}
    </button>
  );
}
