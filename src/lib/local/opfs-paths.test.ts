import { describe, expect, it } from "vitest";
import { localImagePath, localThumbPath, remoteThumbPath, sanitizePathId } from "./opfs-paths";

describe("OPFS path helpers", () => {
  it("keeps generated asset paths scoped and stable", () => {
    expect(sanitizePathId("abc/../def:ghi")).toBe("abc____def_ghi");
    expect(localImagePath("photo-1")).toBe("photos/photo-1/upload.jpg");
    expect(localThumbPath("photo-1")).toBe("photos/photo-1/thumb.jpg");
    expect(remoteThumbPath("photo-1")).toBe("remote-thumbs/photo-1.jpg");
  });
});
