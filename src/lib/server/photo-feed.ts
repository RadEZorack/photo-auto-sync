import type { PhotoFeedItem } from "@/lib/types";
import { createDownloadUrl } from "@/lib/server/storage";
import type { StoredPhoto } from "@/lib/server/photo-repository";

export async function toFeedItem(photo: StoredPhoto): Promise<PhotoFeedItem> {
  const url = await createDownloadUrl(photo.objectKey);
  return {
    id: photo.id,
    revision: photo.revision,
    ownerName: photo.ownerName,
    caption: photo.caption,
    thumbUrl: url,
    fullUrl: url,
    width: photo.width,
    height: photo.height,
    takenAt: photo.takenAt,
    updatedAt: photo.updatedAt,
    deletedAt: photo.deletedAt
  };
}

export async function toFeedItems(photos: StoredPhoto[]): Promise<PhotoFeedItem[]> {
  return Promise.all(photos.map(toFeedItem));
}
