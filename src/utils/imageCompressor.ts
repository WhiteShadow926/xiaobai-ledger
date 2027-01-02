export interface CompressedImageResult {
  base64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  sizeKb: number;
}

/**
 * Downscales any phone screenshot client-side in <canvas> to max 1024px edge
 * JPEG (~45-75 KB), cutting Gemini visual token footprint by ~80% before upload.
 */
export function compressScreenshotToJpeg(
  file: File,
  maxDimension = 1024,
  quality = 0.72
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or unsupported image format.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const commaIdx = dataUrl.indexOf(',');
        const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        const sizeKb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));

        resolve({
          base64,
          mimeType: 'image/jpeg',
          width,
          height,
          sizeKb,
        });
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
