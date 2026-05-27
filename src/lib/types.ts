export type SyncStatus = "local" | "uploading" | "synced" | "failed";

export type LocalPhoto = {
  id: string;
  serverId: string | null;
  localImagePath: string;
  localThumbPath: string;
  ownerName: string;
  caption: string | null;
  takenAt: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
  retryCount: number;
  lastError: string | null;
  remoteObjectKey: string | null;
  width: number;
  height: number;
  mimeType: string;
  bytes: number;
};

export type PhotoFeedItem = {
  id: string;
  revision: number;
  ownerName: string;
  caption: string | null;
  thumbUrl: string;
  fullUrl: string;
  width: number;
  height: number;
  takenAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type RemotePhoto = PhotoFeedItem & {
  cachedThumbPath: string | null;
  cachedAt: string | null;
};

export type StorageEstimate = {
  usage: number;
  quota: number;
  persisted: boolean;
};

export type PresignUploadRequest = {
  clientPhotoId: string;
  ownerName: string;
  caption: string | null;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
  takenAt: string;
};

export type PresignUploadResponse = {
  photoId: string;
  objectKey: string;
  uploadUrl: string;
  alreadyUploaded: boolean;
};

export type CompleteUploadRequest = {
  clientPhotoId: string;
  photoId: string;
  objectKey: string;
};

export type CompleteUploadResponse = {
  photo: PhotoFeedItem;
};

export type PhotoFeedResponse = {
  photos: PhotoFeedItem[];
  latestRevision: number;
};
