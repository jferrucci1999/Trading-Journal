// Shrinks a chart screenshot in the browser before upload. 2560px keeps axis
// labels readable. Returns the original file if shrinking wouldn't make it smaller.
const MAX_EDGE = 2560;

const encode = (canvas, type, quality) => new Promise((res) => canvas.toBlob(res, type, quality));

export const shrinkImage = async (file) => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let blob = await encode(canvas, 'image/webp', 0.85);
    // Safari can't write WebP and hands back a PNG instead.
    if (!blob || blob.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg', 0.85);
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'chart'}.${ext}`, { type: blob.type });
  } catch (e) {
    return file; // a format this browser can't decode
  } finally {
    URL.revokeObjectURL(url);
  }
};
