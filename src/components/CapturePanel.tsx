"use client";

import { Camera, Check, ImagePlus, RefreshCcw, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { getLocalDb } from "@/lib/local/db-client";
import { localImagePath, localThumbPath } from "@/lib/local/opfs-paths";
import { processPhotoFile } from "@/lib/local/image-processing";
import { writeBlob } from "@/lib/local/asset-store";
import { useAppContext } from "@/components/AppProviders";
import type { LocalPhoto } from "@/lib/types";

type SaveState =
  | { type: "idle"; message: string }
  | { type: "busy"; message: string }
  | { type: "success"; message: string }
  | { type: "error"; message: string };

export function CapturePanel() {
  const { displayName, online, localReady, syncNow, refreshStorage } = useAppContext();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [caption, setCaption] = useState("");
  const [state, setState] = useState<SaveState>({
    type: "idle",
    message: "Ready"
  });

  async function saveFile(file: File): Promise<void> {
    if (!localReady) {
      setState({ type: "error", message: "Local store unavailable" });
      return;
    }

    setState({ type: "busy", message: "Saving" });
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const takenAt = file.lastModified ? new Date(file.lastModified).toISOString() : createdAt;

    try {
      const processed = await processPhotoFile(file);
      const imagePath = localImagePath(id);
      const thumbPath = localThumbPath(id);
      await writeBlob(imagePath, processed.imageBlob);
      await writeBlob(thumbPath, processed.thumbBlob);

      const photo: LocalPhoto = {
        id,
        serverId: null,
        localImagePath: imagePath,
        localThumbPath: thumbPath,
        ownerName: displayName,
        caption: caption.trim() || null,
        takenAt,
        createdAt,
        updatedAt: createdAt,
        syncStatus: "local",
        retryCount: 0,
        lastError: null,
        remoteObjectKey: null,
        width: processed.width,
        height: processed.height,
        mimeType: "image/jpeg",
        bytes: processed.bytes
      };

      await getLocalDb().putLocalPhoto(photo);
      await refreshStorage();
      setCaption("");
      setState({
        type: "success",
        message: online ? "Saved locally" : "Queued offline"
      });

      if (online) {
        await syncNow();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setState({
        type: "error",
        message: message.includes("Quota") ? "Storage quota reached" : message
      });
    } finally {
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  return (
    <section className="workspace-grid capture-grid">
      <div className="capture-stage">
        <div className="capture-lens">
          <Camera size={72} />
        </div>
        <input
          ref={inputRef}
          className="sr-only"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              saveFile(file).catch(() => undefined);
            }
          }}
        />
        <button
          className="primary-action"
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!localReady || state.type === "busy"}
        >
          <ImagePlus size={20} />
          Take Photo
        </button>
      </div>

      <aside className="side-panel">
        <label className="field-block">
          <span>Caption</span>
          <textarea
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            rows={5}
            maxLength={1000}
            placeholder="Optional"
          />
        </label>

        <div className={`capture-state ${state.type}`}>
          {state.type === "busy" && <RefreshCcw className="spin" size={20} />}
          {state.type === "success" && <Check size={20} />}
          {state.type === "error" && <TriangleAlert size={20} />}
          {state.type === "idle" && <Camera size={20} />}
          <span>{state.message}</span>
        </div>
      </aside>
    </section>
  );
}
