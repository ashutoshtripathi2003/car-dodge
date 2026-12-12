/**
 * Shrink a photo in the browser before it is uploaded. Phone photos are often
 * 3-10 MB; at 1600 px on the longest side they stay sharp on the projector but
 * weigh a few hundred KB, which keeps storage well inside the free plan.
 *
 * Returns the original file when it is not a JPG/PNG/WebP image, is already
 * small, cannot be decoded, or would not get any smaller.
 */
export async function shrinkImage(
  file: File,
  { maxSide = 1600, quality = 0.85, keepBelowBytes = 500 * 1024 }: { maxSide?: number; quality?: number; keepBelowBytes?: number } = {},
): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    // "from-image" applies the camera's EXIF rotation, so portraits stay upright.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= keepBelowBytes) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  // JPEG has no transparency: put transparent PNGs on white rather than black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob || blob.size >= file.size) return file;
  const name = `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;
  return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
}
