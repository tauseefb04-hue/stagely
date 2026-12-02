import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { closestAspectRatio, fitTo, InvalidImageError, normalizeUpload, outputSize } from "@/lib/images";
import { addDisclosureLabel } from "@/staging/watermark";
import { fakeRoomPhoto } from "./helpers";

const RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "16:9"] as const;

describe("closestAspectRatio", () => {
  it("maps common camera ratios", () => {
    expect(closestAspectRatio(6000, 4000, RATIOS)).toBe("3:2");
    expect(closestAspectRatio(4032, 3024, RATIOS)).toBe("4:3");
    expect(closestAspectRatio(1920, 1080, RATIOS)).toBe("16:9");
    expect(closestAspectRatio(3024, 4032, RATIOS)).toBe("3:4");
    expect(closestAspectRatio(1000, 1000, RATIOS)).toBe("1:1");
  });
});

describe("outputSize", () => {
  it("caps the long edge and keeps aspect", () => {
    expect(outputSize(6000, 4000, 2560)).toEqual({ width: 2560, height: 1707 });
    expect(outputSize(1200, 800, 2560)).toEqual({ width: 1200, height: 800 });
  });
});

describe("normalizeUpload", () => {
  it("returns an sRGB JPEG with dimensions", async () => {
    const png = await sharp({ create: { width: 1200, height: 900, channels: 4, background: "#88aa99" } }).png().toBuffer();
    const out = await normalizeUpload(png);
    expect(out.width).toBe(1200);
    expect(out.height).toBe(900);
    expect((await sharp(out.jpeg).metadata()).format).toBe("jpeg");
  });

  it("applies EXIF orientation", async () => {
    // Orientation 6 = rotate 90° CW on display.
    const raw = await sharp({ create: { width: 1200, height: 800, channels: 3, background: "#777" } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = await normalizeUpload(raw);
    expect(out.width).toBe(800);
    expect(out.height).toBe(1200);
  });

  it("rejects non-images and tiny images", async () => {
    await expect(normalizeUpload(Buffer.from("not an image"))).rejects.toBeInstanceOf(InvalidImageError);
    const tiny = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#777" } }).jpeg().toBuffer();
    await expect(normalizeUpload(tiny)).rejects.toThrow(/too small/);
  });
});

describe("fitTo", () => {
  it("crops a mismatched generation back to the exact target size", async () => {
    const square = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: "#abc" } }).png().toBuffer();
    const out = await fitTo(square, 1500, 1000);
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height]).toEqual([1500, 1000]);
  });
});

describe("addDisclosureLabel", () => {
  it("keeps dimensions and darkens the bottom-left corner", async () => {
    const photo = await fakeRoomPhoto(1500, 1000);
    const labeled = await addDisclosureLabel(photo, "Virtually Staged");
    const meta = await sharp(labeled).metadata();
    expect([meta.width, meta.height]).toEqual([1500, 1000]);

    const corner = async (buf: Buffer) => {
      const { data } = await sharp(buf).extract({ left: 40, top: 930, width: 200, height: 30 }).greyscale().raw().toBuffer({ resolveWithObject: true });
      return data.reduce((a, b) => a + b, 0) / data.length;
    };
    expect(await corner(labeled)).toBeLessThan((await corner(photo)) - 20);
  });

  it("fits long custom text inside narrow images", async () => {
    const photo = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#ddd" } }).jpeg().toBuffer();
    const labeled = await addDisclosureLabel(photo, "Virtually Staged — furniture not included with sale");
    expect((await sharp(labeled).metadata()).width).toBe(600);
  });
});
