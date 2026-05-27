"use client";

export type ProcessedImage = {
  imageBlob: Blob;
  thumbBlob: Blob;
  width: number;
  height: number;
  bytes: number;
};

const UPLOAD_MAX_WIDTH = 2400;
const THUMB_MAX_WIDTH = 520;
const JPEG_QUALITY = 0.86;
const THUMB_QUALITY = 0.78;

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the HTMLImageElement path for browsers with partial support.
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image."));
    };
    img.src = url;
  });
}

function scaledDimensions(width: number, height: number, maxWidth: number): {
  width: number;
  height: number;
} {
  if (width <= maxWidth) {
    return { width, height };
  }

  const ratio = maxWidth / width;
  return {
    width: Math.round(width * ratio),
    height: Math.round(height * ratio)
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not encode image."));
        }
      },
      type,
      quality
    );
  });
}

async function resizeToJpeg(
  image: ImageBitmap | HTMLImageElement,
  maxWidth: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number }> {
  const sourceWidth = image.width;
  const sourceHeight = image.height;
  const size = scaledDimensions(sourceWidth, sourceHeight, maxWidth);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;

  const context = canvas.getContext("2d", {
    alpha: false,
    desynchronized: true
  });
  if (!context) {
    throw new Error("Canvas is unavailable.");
  }

  context.drawImage(image, 0, 0, size.width, size.height);
  return {
    blob: await canvasToBlob(canvas, "image/jpeg", quality),
    width: size.width,
    height: size.height
  };
}

export async function processPhotoFile(file: File): Promise<ProcessedImage> {
  const image = await decodeImage(file);
  const upload = await resizeToJpeg(image, UPLOAD_MAX_WIDTH, JPEG_QUALITY);
  const thumb = await resizeToJpeg(image, THUMB_MAX_WIDTH, THUMB_QUALITY);

  if ("close" in image) {
    image.close();
  }

  return {
    imageBlob: upload.blob,
    thumbBlob: thumb.blob,
    width: upload.width,
    height: upload.height,
    bytes: upload.blob.size
  };
}
