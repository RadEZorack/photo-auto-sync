const SAFE_ID = /[^a-zA-Z0-9_-]/g;

export function sanitizePathId(id: string): string {
  return id.replace(SAFE_ID, "_");
}

export function localImagePath(photoId: string): string {
  return `photos/${sanitizePathId(photoId)}/upload.jpg`;
}

export function localThumbPath(photoId: string): string {
  return `photos/${sanitizePathId(photoId)}/thumb.jpg`;
}

export function remoteThumbPath(photoId: string): string {
  return `remote-thumbs/${sanitizePathId(photoId)}.jpg`;
}
