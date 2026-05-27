"use client";

import { ArrowLeft, Image as ImageIcon, RefreshCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { blobUrlForPath } from "@/lib/local/asset-store";
import { getLocalDb } from "@/lib/local/db-client";
import type { LocalPhoto, RemotePhoto } from "@/lib/types";

type DetailState =
  | { status: "loading" }
  | { status: "missing" }
  | {
      status: "ready";
      source: "local" | "remote";
      photo: LocalPhoto | RemotePhoto;
      imageUrl: string | null;
    };

export function PhotoDetail({
  id,
  source
}: {
  id: string;
  source: "local" | "remote";
}) {
  const [detail, setDetail] = useState<DetailState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    async function load(): Promise<void> {
      const db = getLocalDb();
      await db.init();

      if (source === "local") {
        const photo = await db.getLocalPhoto(id);
        if (!photo) {
          setDetail({ status: "missing" });
          return;
        }
        objectUrl = await blobUrlForPath(photo.localImagePath);
        if (!cancelled) {
          setDetail({ status: "ready", source, photo, imageUrl: objectUrl });
        }
        return;
      }

      const photo = await db.getRemotePhoto(id);
      if (!photo) {
        setDetail({ status: "missing" });
        return;
      }
      if (photo.cachedThumbPath) {
        objectUrl = await blobUrlForPath(photo.cachedThumbPath);
      }
      if (!cancelled) {
        setDetail({ status: "ready", source, photo, imageUrl: photo.fullUrl || objectUrl });
      }
    }

    load().catch(() => {
      if (!cancelled) {
        setDetail({ status: "missing" });
      }
    });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [id, source]);

  return (
    <section className="detail-layout">
      <Link className="back-link" href="/gallery">
        <ArrowLeft size={18} />
        Gallery
      </Link>

      {detail.status === "loading" && (
        <div className="empty-state">
          <RefreshCcw className="spin" size={28} />
          <span>Loading</span>
        </div>
      )}

      {detail.status === "missing" && (
        <div className="empty-state">
          <ImageIcon size={32} />
          <span>Photo unavailable</span>
        </div>
      )}

      {detail.status === "ready" && (
        <article className="detail-photo">
          <div className="detail-image">
            {detail.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt={detail.photo.caption ?? "Photo"} src={detail.imageUrl} />
            ) : (
              <ImageIcon size={44} />
            )}
          </div>
          <div className="detail-meta">
            <h1>{detail.photo.caption || "Untitled"}</h1>
            <dl>
              <div>
                <dt>Owner</dt>
                <dd>{detail.photo.ownerName}</dd>
              </div>
              <div>
                <dt>Taken</dt>
                <dd>{new Date(detail.photo.takenAt).toLocaleString()}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>
                  {detail.photo.width} x {detail.photo.height}
                </dd>
              </div>
            </dl>
          </div>
        </article>
      )}
    </section>
  );
}
