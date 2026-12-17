import type { ImageQualityMeta, Language } from '@/lib/types';

const MAX_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export interface ProcessedImage {
  blob: Blob;
  dataUrl: string;
  meta: ImageQualityMeta;
}

/**
 * OpenCV-style pipeline (browser-native equivalents):
 * validate → measure sharpness (variance of Laplacian on grayscale) →
 * brightness analysis → color richness → quality score →
 * auto-enhance contrast (CLAHE-like) → resize to max 1024px → thumbnail.
 */
export async function processImage(
  file: File,
  language: Language
): Promise<ProcessedImage> {
  if (!ALLOWED_MIME.includes(file.type)) {
    throw new Error(language === 'fa' ? 'فقط فرمت JPEG، PNG یا WEBP مجاز است.' : 'Only JPEG, PNG or WEBP images are allowed.');
  }
  if (file.size > MAX_SIZE_BYTES) {
    throw new Error(language === 'fa' ? 'حجم تصویر باید کمتر از ۱۰ مگابایت باشد.' : 'Image must be under 10 MB.');
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const canvas = document.createElement('canvas');
  const maxEdge = 1024;
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = imageData.data;
  const { width, height } = imageData;

  // grayscale
  const gray = new Float32Array(width * height);
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    gray[p] = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
  }

  // Laplacian variance = sharpness
  let lapSum = 0, lapSqSum = 0, lapCount = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / lapCount;
  const sharpness = lapSqSum / lapCount - lapMean * lapMean;
  const isBlurry = sharpness < 100;

  // brightness (mean of gray)
  let brightSum = 0;
  for (let p = 0; p < gray.length; p++) brightSum += gray[p];
  const brightness = brightSum / gray.length;
  const lighting_status: ImageQualityMeta['lighting_status'] =
    brightness < 70 ? 'too_dark' : brightness > 200 ? 'overexposed' : 'optimal';

  // color richness: distinct hue buckets (approx by channel variance buckets)
  const buckets = new Set<number>();
  let colorSamples = 0;
  for (let i = 0; i < pixels.length; i += 4 * 16) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const bucket = Math.round((max - min) / 16) * 16 + Math.round(max / 32);
    buckets.add(bucket);
    colorSamples++;
  }
  const colorRichness = Math.min(100, Math.round((buckets.size / Math.max(1, colorSamples)) * 800));

  let quality_score = 100;
  if (isBlurry) quality_score -= 40;
  if (lighting_status === 'too_dark' || lighting_status === 'overexposed') quality_score -= 25;
  quality_score -= Math.max(0, 30 - colorRichness);
  quality_score = Math.max(5, Math.min(100, quality_score));

  const enhanced = lighting_status !== 'optimal';

  // CLAHE-like enhancement: contrast stretch on gray if lighting suboptimal
  if (enhanced) {
    const target = 128;
    const gain = Math.min(1.6, target / Math.max(1, brightness));
    for (let i = 0; i < pixels.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = (pixels[i + c] - 128) * gain + target;
        pixels[i + c] = Math.max(0, Math.min(255, v));
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.82)
  );

  const meta: ImageQualityMeta = {
    width: img.width,
    height: img.height,
    aspect_ratio: Math.round((img.width / img.height) * 100) / 100,
    sharpness: Math.round(sharpness),
    is_blurry: isBlurry,
    brightness: Math.round(brightness),
    lighting_status,
    color_richness: colorRichness,
    quality_score,
    enhanced,
    tips_en: buildTips(isBlurry, lighting_status, 'en'),
    tips_fa: buildTips(isBlurry, lighting_status, 'fa'),
  };

  return { blob, dataUrl: canvas.toDataURL('image/jpeg', 0.7), meta };
}

function buildTips(isBlurry: boolean, lighting: string, lang: 'en' | 'fa'): string[] {
  const tips: string[] = [];
  if (isBlurry) {
    tips.push(lang === 'fa' ? 'تصویر کمی تار است؛ دوربین را ثابت نگه دارید.' : 'Photo is slightly blurry; hold the camera steady.');
  }
  if (lighting === 'too_dark') {
    tips.push(lang === 'fa' ? 'نور کم بود؛ به‌طور خودکار بهبود پیدا کرد.' : 'Low light detected; auto-enhanced.');
  } else if (lighting === 'overexposed') {
    tips.push(lang === 'fa' ? 'نور بیش از حد بود؛ به‌طور خودکار اصلاح شد.' : 'Overexposed; auto-corrected.');
  } else {
    tips.push(lang === 'fa' ? 'کیفیت نور عالی است.' : 'Lighting is great.');
  }
  return tips;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}
