import { NextResponse } from "next/server";
import { getPhotoRepository } from "@/lib/server/photo-repository";
import { toFeedItems } from "@/lib/server/photo-feed";
import type { PhotoFeedResponse } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const afterRevision = Number(url.searchParams.get("afterRevision") ?? 0);
    const repository = getPhotoRepository();
    const photos = await repository.listFeed(Number.isFinite(afterRevision) ? afterRevision : 0);
    const feedItems = await toFeedItems(photos);
    const latestRevision = feedItems.reduce(
      (latest, photo) => Math.max(latest, photo.revision),
      Number.isFinite(afterRevision) ? afterRevision : 0
    );

    const response: PhotoFeedResponse = {
      photos: feedItems,
      latestRevision
    };

    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 }
    );
  }
}
