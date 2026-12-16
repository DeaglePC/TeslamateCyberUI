import { useEffect, useState } from 'react';
import { useSettingsStore } from '@/store/settings';
import { getThemeColors } from '@/utils/theme';

// Only an opted-in iPhone renders a small, metadata-free copy of the applied
// crop. Never put the full wallpaper or its original into the native bridge.
async function thumbnail(source: string) {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 192;
  const context = canvas.getContext('2d');
  if (!context) return;
  const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
  const w = canvas.width / scale,
    h = canvas.height / scale;
  context.drawImage(
    image,
    (image.naturalWidth - w) / 2,
    (image.naturalHeight - h) / 2,
    w,
    h,
    0,
    0,
    canvas.width,
    canvas.height
  );
  for (const quality of [0.72, 0.46, 0.25]) {
    const jpeg = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    if (jpeg && jpeg.length <= 16 * 1024) return jpeg;
  }
}

export function useWatchAppearance() {
  const { theme, autoThemeFromBg, autoThemePrimaryColor, watchWallpaper, backgroundImage } =
    useSettingsStore();
  const source = watchWallpaper && window.webkit?.messageHandlers?.vehicleSnapshot ? backgroundImage : '';
  const [preview, setPreview] = useState<{ source: string; data?: string }>();
  useEffect(() => {
    if (!source) {
      setPreview(undefined);
      return;
    }
    let current = true;
    void thumbnail(source)
      .then((data) => {
        if (current) setPreview({ source, data });
      })
      .catch(() => {
        if (current) setPreview(undefined);
      });
    return () => {
      current = false;
    };
  }, [source]);
  // The wrist board always uses a dark surface, including in phone light mode.
  const themeAccent = getThemeColors(
    theme === 'light' ? 'dark' : theme,
    autoThemeFromBg ? autoThemePrimaryColor : ''
  ).primary;
  return { themeAccent, wallpaper: preview?.source === source ? preview.data : undefined };
}
