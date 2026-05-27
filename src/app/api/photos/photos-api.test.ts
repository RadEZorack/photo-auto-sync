import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryPhotoRepository, setPhotoRepositoryForTests } from "@/lib/server/photo-repository";
import { GET as feed } from "@/app/api/photos/feed/route";
import { POST as completeUpload } from "@/app/api/photos/complete-upload/route";
import { POST as presignUpload } from "@/app/api/photos/presign-upload/route";

vi.mock("@/lib/server/storage", () => ({
  createUploadUrl: vi.fn(async (key: string) => `https://upload.test/${key}`),
  createDownloadUrl: vi.fn(async (key: string) => `https://download.test/${key}`)
}));

function jsonRequest(path: string, body: unknown): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

async function expectOk(response: Response): Promise<void> {
  if (response.status !== 200) {
    throw new Error(`Expected 200, got ${response.status}: ${JSON.stringify(await response.json())}`);
  }
}

const uploadBody = {
  clientPhotoId: "local-1",
  ownerName: "Travis",
  caption: "Basement",
  mimeType: "image/jpeg",
  width: 1200,
  height: 900,
  bytes: 300_000,
  takenAt: "2026-05-27T12:00:00.000Z"
};

describe("photo sync API routes", () => {
  beforeEach(() => {
    setPhotoRepositoryForTests(new MemoryPhotoRepository());
  });

  it("presigns idempotently for the same client photo id", async () => {
    const first = await presignUpload(jsonRequest("/api/photos/presign-upload", uploadBody));
    const second = await presignUpload(jsonRequest("/api/photos/presign-upload", uploadBody));

    await expectOk(first);
    await expectOk(second);

    const firstJson = await first.json();
    const secondJson = await second.json();
    expect(firstJson.photoId).toBe(secondJson.photoId);
    expect(firstJson.objectKey).toBe("shared/local-1/upload.jpg");
    expect(firstJson.alreadyUploaded).toBe(false);
  });

  it("completes once and returns feed revisions in order", async () => {
    const presign = await presignUpload(jsonRequest("/api/photos/presign-upload", uploadBody));
    const presignJson = await presign.json();

    const complete = await completeUpload(
      jsonRequest("/api/photos/complete-upload", {
        clientPhotoId: uploadBody.clientPhotoId,
        photoId: presignJson.photoId,
        objectKey: presignJson.objectKey
      })
    );

    await expectOk(complete);
    const completedJson = await complete.json();
    expect(completedJson.photo.revision).toBeGreaterThan(1);

    const duplicate = await completeUpload(
      jsonRequest("/api/photos/complete-upload", {
        clientPhotoId: uploadBody.clientPhotoId,
        photoId: presignJson.photoId,
        objectKey: presignJson.objectKey
      })
    );
    const duplicateJson = await duplicate.json();
    expect(duplicateJson.photo.revision).toBe(completedJson.photo.revision);

    const feedResponse = await feed(new Request("http://localhost/api/photos/feed?afterRevision=0"));
    const feedJson = await feedResponse.json();
    expect(feedJson.photos).toHaveLength(1);
    expect(feedJson.latestRevision).toBe(completedJson.photo.revision);
  });
});
