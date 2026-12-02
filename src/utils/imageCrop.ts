export async function cropImageByNormalizedBox(
  sourceUrl: string,
  box: [number, number, number, number]
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const [rawYMin, rawXMin, rawYMax, rawXMax] = box;
        const ymin = Math.min(rawYMin, rawYMax);
        const ymax = Math.max(rawYMin, rawYMax);
        const xmin = Math.min(rawXMin, rawXMax);
        const xmax = Math.max(rawXMin, rawXMax);

        const pad = 16; // subtle padding in 0..1000 space
        const syMin = Math.max(0, ymin - pad) / 1000;
        const sxMin = Math.max(0, xmin - pad) / 1000;
        const syMax = Math.min(1000, ymax + pad) / 1000;
        const sxMax = Math.min(1000, xmax + pad) / 1000;

        const sx = Math.floor(sxMin * img.naturalWidth);
        const sy = Math.floor(syMin * img.naturalHeight);
        const sw = Math.max(24, Math.floor((sxMax - sxMin) * img.naturalWidth));
        const sh = Math.max(24, Math.floor((syMax - syMin) * img.naturalHeight));

        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(sw, sh));
        const cw = Math.max(1, Math.round(sw * scale));
        const ch = Math.max(1, Math.round(sh * scale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 180000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.55);
        }
        if (dataUrl.length > 180000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.38);
        }
        resolve(dataUrl.length <= 195000 ? dataUrl : '');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = sourceUrl;
  });
}

export async function fileToOptimizedDataUrl(file: File, maxWidth = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      if (!raw) {
        reject(new Error('Failed to read file'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.onerror = () => reject(new Error('Could not read uploaded image'));
    reader.readAsDataURL(file);
  });
}
