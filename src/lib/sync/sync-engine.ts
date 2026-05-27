"use client";

import { readBlob, writeBlob } from "@/lib/local/asset-store";
import { remoteThumbPath } from "@/lib/local/opfs-paths";
import type { LocalDbClientShape } from "@/lib/local/worker-protocol";
import type {
  CompleteUploadResponse,
  LocalPhoto,
  PhotoFeedResponse,
  PresignUploadResponse
} from "@/lib/types";

export type SyncProgress = {
  phase: "idle" | "uploading" | "pulling" | "done" | "failed";
  message: string;
};

export type SyncResult = {
  uploaded: number;
  downloaded: number;
  latestRevision: number;
};

type SyncOptions = {
  db: LocalDbClientShape;
  fetcher?: typeof fetch;
  onProgress?: (progress: SyncProgress) => void;
};

function report(options: SyncOptions, progress: SyncProgress): void {
  options.onProgress?.(progress);
}

async function postJson<T>(
  fetcher: typeof fetch,
  url: string,
  body: unknown
): Promise<T> {
  const response = await fetcher(url, {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    throw new Error(`${url} failed with ${response.status}`);
  }

  return response.json() as Promise<T>;
}

async function uploadPhoto(
  photo: LocalPhoto,
  options: SyncOptions,
  fetcher: typeof fetch
): Promise<void> {
  await options.db.updateLocalSync({
    id: photo.id,
    syncStatus: "uploading",
    lastError: null
  });

  const presign = await postJson<PresignUploadResponse>(
    fetcher,
    "/api/photos/presign-upload",
    {
      clientPhotoId: photo.id,
      ownerName: photo.ownerName,
      caption: photo.caption,
      mimeType: photo.mimeType,
      width: photo.width,
      height: photo.height,
      bytes: photo.bytes,
      takenAt: photo.takenAt
    }
  );

  if (!presign.alreadyUploaded) {
    const blob = await readBlob(photo.localImagePath);
    const upload = await fetcher(presign.uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": photo.mimeType
      },
      body: blob
    });

    if (!upload.ok) {
      throw new Error(`Object upload failed with ${upload.status}`);
    }
  }

  const completed = await postJson<CompleteUploadResponse>(
    fetcher,
    "/api/photos/complete-upload",
    {
      clientPhotoId: photo.id,
      photoId: presign.photoId,
      objectKey: presign.objectKey
    }
  );

  await options.db.updateLocalSync({
    id: photo.id,
    syncStatus: "synced",
    serverId: completed.photo.id,
    remoteObjectKey: presign.objectKey,
    lastError: null
  });
}

async function pullFeed(
  options: SyncOptions,
  fetcher: typeof fetch
): Promise<{ downloaded: number; latestRevision: number }> {
  const afterRevision = Number((await options.db.getAppState("lastRevision")) ?? 0);
  const response = await fetcher(`/api/photos/feed?afterRevision=${afterRevision}`);
  if (!response.ok) {
    throw new Error(`Feed pull failed with ${response.status}`);
  }

  const feed = (await response.json()) as PhotoFeedResponse;
  await options.db.upsertRemotePhotos(feed.photos);
  await options.db.setAppState("lastRevision", String(feed.latestRevision));

  for (const photo of feed.photos) {
    if (!photo.thumbUrl || photo.deletedAt) {
      continue;
    }

    try {
      const thumb = await fetcher(photo.thumbUrl);
      if (!thumb.ok) {
        continue;
      }
      const path = remoteThumbPath(photo.id);
      await writeBlob(path, await thumb.blob());
      await options.db.setRemoteThumbPath(photo.id, path);
    } catch {
      // Thumbnail caching is opportunistic; the remote URL can still render.
    }
  }

  return {
    downloaded: feed.photos.length,
    latestRevision: feed.latestRevision
  };
}

export async function syncNow(options: SyncOptions): Promise<SyncResult> {
  const fetcher = options.fetcher ?? fetch;
  let uploaded = 0;
  let latestRevision = Number((await options.db.getAppState("lastRevision")) ?? 0);

  report(options, { phase: "uploading", message: "Uploading queued photos" });
  const pending = await options.db.listPendingUploads();

  for (const photo of pending) {
    try {
      await uploadPhoto(photo, options, fetcher);
      uploaded += 1;
    } catch (error) {
      await options.db.updateLocalSync({
        id: photo.id,
        syncStatus: "failed",
        lastError: error instanceof Error ? error.message : String(error),
        incrementRetry: true
      });
    }
  }

  report(options, { phase: "pulling", message: "Refreshing gallery" });
  const pull = await pullFeed(options, fetcher);
  latestRevision = pull.latestRevision;

  report(options, {
    phase: "done",
    message: `Synced ${uploaded} upload${uploaded === 1 ? "" : "s"}`
  });

  return {
    uploaded,
    downloaded: pull.downloaded,
    latestRevision
  };
}
