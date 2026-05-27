"use client";

import { AlertTriangle, Clock, Image as ImageIcon, RefreshCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppContext } from "@/components/AppProviders";
import { blobUrlForPath } from "@/lib/local/asset-store";
import { getLocalDb } from "@/lib/local/db-client";
import type { LocalPhoto, RemotePhoto } from "@/lib/types";

type GalleryItem =
  | {
      kind: "local";
      id: string;
      title: string;
      caption: string | null;
      ownerName: string;
      takenAt: string;
      status: LocalPhoto["syncStatus"];
      thumbSrc: string | null;
    }
  | {
      kind: "remote";
      id: string;
      title: string;
      caption: string | null;
      ownerName: string;
      takenAt: string;
      status: "synced";
      thumbSrc: string | null;
    };

function sortByTakenAt(items: GalleryItem[]): GalleryItem[] {
  return [...items].sort(
    (a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime()
  );
}

function statusLabel(status: GalleryItem["status"]): string {
  switch (status) {
    case "local":
      return "Queued";
    case "uploading":
      return "Uploading";
    case "failed":
      return "Failed";
    case "synced":
      return "Synced";
  }
}

export function GalleryPanel() {
  const { localReady, syncNow, syncing, syncVersion } = useAppContext();
  const [localPhotos, setLocalPhotos] = useState<LocalPhoto[]>([]);
  const [remotePhotos, setRemotePhotos] = useState<RemotePhoto[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const loadGallery = useCallback(async () => {
    if (!localReady) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const db = getLocalDb();
    const [locals, remotes] = await Promise.all([
      db.listLocalPhotos(),
      db.listRemotePhotos()
    ]);
    setLocalPhotos(locals);
    setRemotePhotos(remotes);

    const nextThumbs: Record<string, string> = {};
    await Promise.all(
      locals.map(async (photo) => {
        try {
          nextThumbs[`local:${photo.id}`] = await blobUrlForPath(photo.localThumbPath);
        } catch {
          nextThumbs[`local:${photo.id}`] = "";
        }
      })
    );
    await Promise.all(
      remotes.map(async (photo) => {
        if (!photo.cachedThumbPath) {
          return;
        }
        try {
          nextThumbs[`remote:${photo.id}`] = await blobUrlForPath(photo.cachedThumbPath);
        } catch {
          nextThumbs[`remote:${photo.id}`] = "";
        }
      })
    );
    setThumbs((previous) => {
      Object.values(previous).forEach((url) => {
        if (url.startsWith("blob:")) {
          URL.revokeObjectURL(url);
        }
      });
      return nextThumbs;
    });
    setLoading(false);
  }, [localReady]);

  useEffect(() => {
    loadGallery().catch(() => setLoading(false));
    return () => {
      Object.values(thumbs).forEach((url) => {
        if (url.startsWith("blob:")) {
          URL.revokeObjectURL(url);
        }
      });
    };
    // thumbs is intentionally excluded so cleanup runs for the set current at unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadGallery, syncVersion]);

  const items = useMemo<GalleryItem[]>(() => {
    const localItems: GalleryItem[] = localPhotos.map((photo) => ({
      kind: "local",
      id: photo.id,
      title: photo.caption || "Local photo",
      caption: photo.caption,
      ownerName: photo.ownerName,
      takenAt: photo.takenAt,
      status: photo.syncStatus,
      thumbSrc: thumbs[`local:${photo.id}`] || null
    }));

    const syncedLocalServerIds = new Set(
      localPhotos.map((photo) => photo.serverId).filter(Boolean)
    );

    const remoteItems: GalleryItem[] = remotePhotos
      .filter((photo) => !syncedLocalServerIds.has(photo.id))
      .map((photo) => ({
        kind: "remote",
        id: photo.id,
        title: photo.caption || "Synced photo",
        caption: photo.caption,
        ownerName: photo.ownerName,
        takenAt: photo.takenAt,
        status: "synced",
        thumbSrc: thumbs[`remote:${photo.id}`] || photo.thumbUrl
      }));

    return sortByTakenAt([...localItems, ...remoteItems]);
  }, [localPhotos, remotePhotos, thumbs]);

  return (
    <section className="gallery-layout">
      <div className="gallery-head">
        <div>
          <h1>Gallery</h1>
          <p>{items.length} photo{items.length === 1 ? "" : "s"}</p>
        </div>
        <div className="gallery-actions">
          <button className="secondary-action" type="button" onClick={loadGallery}>
            <RefreshCcw size={18} />
            Refresh
          </button>
          <button className="primary-action small" type="button" onClick={syncNow} disabled={syncing}>
            <RefreshCcw className={syncing ? "spin" : ""} size={18} />
            Sync
          </button>
        </div>
      </div>

      {loading && <div className="empty-state">Loading</div>}

      {!loading && items.length === 0 && (
        <div className="empty-state">
          <ImageIcon size={32} />
          <span>No photos yet</span>
        </div>
      )}

      {!loading && items.length > 0 && (
        <div className="photo-grid">
          {items.map((item) => (
            <Link
              className="photo-card"
              href={`/photo/${item.id}?source=${item.kind}`}
              key={`${item.kind}:${item.id}`}
            >
              <div className="photo-thumb">
                {item.thumbSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt={item.title} src={item.thumbSrc} />
                ) : (
                  <ImageIcon size={34} />
                )}
              </div>
              <div className="photo-meta">
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.ownerName}</span>
                </div>
                <span className={`status-badge ${item.status}`}>
                  {item.status === "failed" ? <AlertTriangle size={14} /> : <Clock size={14} />}
                  {statusLabel(item.status)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
