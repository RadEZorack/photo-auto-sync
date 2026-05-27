import type { LocalPhoto, PhotoFeedItem, RemotePhoto, SyncStatus } from "@/lib/types";

export type LocalDbAction =
  | "init"
  | "putLocalPhoto"
  | "listLocalPhotos"
  | "getLocalPhoto"
  | "listPendingUploads"
  | "updateLocalSync"
  | "upsertRemotePhotos"
  | "listRemotePhotos"
  | "getRemotePhoto"
  | "setRemoteThumbPath"
  | "getAppState"
  | "setAppState";

export type LocalDbRequest = {
  id: string;
  action: LocalDbAction;
  payload?: unknown;
};

export type LocalDbResponse =
  | {
      id: string;
      ok: true;
      result: unknown;
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

export type InitResult = {
  mode: "opfs-sahpool";
  sqliteVersion: string;
};

export type PutLocalPhotoPayload = LocalPhoto;

export type UpdateLocalSyncPayload = {
  id: string;
  syncStatus: SyncStatus;
  serverId?: string | null;
  remoteObjectKey?: string | null;
  lastError?: string | null;
  incrementRetry?: boolean;
};

export type UpsertRemotePhotosPayload = {
  photos: PhotoFeedItem[];
};

export type SetRemoteThumbPathPayload = {
  id: string;
  cachedThumbPath: string;
};

export type AppStatePayload = {
  key: string;
  value: string | null;
};

export type LocalDbClientShape = {
  init(): Promise<InitResult>;
  putLocalPhoto(photo: LocalPhoto): Promise<void>;
  listLocalPhotos(): Promise<LocalPhoto[]>;
  getLocalPhoto(id: string): Promise<LocalPhoto | null>;
  listPendingUploads(): Promise<LocalPhoto[]>;
  updateLocalSync(payload: UpdateLocalSyncPayload): Promise<void>;
  upsertRemotePhotos(photos: PhotoFeedItem[]): Promise<void>;
  listRemotePhotos(): Promise<RemotePhoto[]>;
  getRemotePhoto(id: string): Promise<RemotePhoto | null>;
  setRemoteThumbPath(id: string, cachedThumbPath: string): Promise<void>;
  getAppState(key: string): Promise<string | null>;
  setAppState(key: string, value: string | null): Promise<void>;
};
