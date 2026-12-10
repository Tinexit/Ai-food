/** Client-side image validation and compression. */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_MB = Math.round(MAX_UPLOAD_BYTES / (1024 * 1024));
export const MAX_IMAGE_SIDE = 1600;
export const COMPRESS_THRESHOLD_BYTES = 1.2 * 1024 * 1024;

export interface FileValidation {
  ok: boolean;
  code?: string;
  message?: string;
  messageHi?: string;
}

const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|webp|bmp)$/i;
const ACCEPTED_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/bmp",
]);

export function validateImageFile(file: File): FileValidation {
  if (file.size === 0) {
    return {
      ok: false,
      code: "empty_file",
      message: "This file is empty. Choose another photo.",
      messageHi: "यह फाइल खाली है। दूसरी फोटो चुनें।",
    };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "file_too_large",
      message: `The photo is larger than ${MAX_UPLOAD_MB} MB. Choose a smaller one.`,
      messageHi: `फोटो ${MAX_UPLOAD_MB} MB से बड़ी है। छोटी फोटो चुनें।`,
    };
  }
  const typeOk = ACCEPTED_TYPES.has(file.type.toLowerCase());
  const extensionOk = ACCEPTED_EXTENSIONS.test(file.name);
  if (!typeOk && !extensionOk) {
    return {
      ok: false,
      code: "unsupported_file",
      message: "Use a JPG, PNG, WEBP or BMP photo.",
      messageHi: "JPG, PNG, WEBP या BMP फोटो इस्तेमाल करें।",
    };
  }
  return { ok: true };
}

function canvasToJpeg(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

/**
 * Decode (respecting EXIF orientation), cap the long side, and re-encode as
 * JPEG. Phone photos commonly drop from 4-8 MB to a few hundred KB.
 */
export async function compressImage(
  input: File,
  maxSide = MAX_IMAGE_SIDE,
  quality = 0.86
): Promise<File> {
  const validation = validateImageFile(input);
  if (!validation.ok) {
    throw new Error(validation.message ?? "Unsupported image.");
  }

  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(input, { imageOrientation: "from-image" });
    }
  } catch {
    bitmap = null;
  }

  if (bitmap) {
    const largest = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, maxSide / largest);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    // Small JPEGs can be sent untouched; the backend applies EXIF rotation.
    if (
      scale === 1 &&
      input.size <= COMPRESS_THRESHOLD_BYTES &&
      /jpe?g$/i.test(input.type || input.name)
    ) {
      bitmap.close();
      return input;
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return input;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await canvasToJpeg(canvas, quality);
    if (!blob) return input;
    return new File([blob], "food-photo.jpg", {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  }

  // Fallback for browsers without createImageBitmap.
  const url = URL.createObjectURL(input);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Could not decode this image."));
      element.src = url;
    });
    const largest = Math.max(image.naturalWidth, image.naturalHeight);
    const scale = Math.min(1, maxSide / largest);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return input;
    context.drawImage(image, 0, 0, width, height);
    const blob = await canvasToJpeg(canvas, quality);
    if (!blob) return input;
    return new File([blob], "food-photo.jpg", {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(blob);
  });
}
