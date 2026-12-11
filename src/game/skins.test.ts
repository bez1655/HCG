import { describe, expect, it } from "vitest";
import {
  CHIP_ASSET_VERSION,
  CYBER_SKINS,
  chipAssetUrl,
  chipModelUrl,
  getSkinBySrc,
  normalizeChipImage,
  parseAppearancePatch,
} from "./skins";

describe("Issue #8: appearance compatibility", () => {
  it.each(Array.from({ length: 13 }, (_, index) => index + 1))(
    "preserves the identity of legacy chip_%i",
    (id) => {
      const canonical = `/chips/chip_${id}.svg`;
      expect(normalizeChipImage(canonical)).toBe(canonical);
      expect(normalizeChipImage(`/chips/chip_${id}.png?v=31`)).toBe(canonical);
      expect(getSkinBySrc(`/chips/chip_${id}.png?cache=old`).id).toBe(`chip_${id}`);
    }
  );

  it.each([14, 15, 16, 17])("serves the matched SVG and GLB for new chip_%i", (id) => {
    const src = `/chips/chip_${id}.svg`;
    expect(normalizeChipImage(src)).toBe(src);
    expect(chipAssetUrl(src)).toBe(`${src}?v=${CHIP_ASSET_VERSION}`);
    expect(chipModelUrl(src)).toBe(`/chips/models/chip_${id}.glb?v=${CHIP_ASSET_VERSION}`);
  });

  it("uses only unique catalog paths", () => {
    expect(new Set(CYBER_SKINS.map((skin) => skin.id)).size).toBe(CYBER_SKINS.length);
    expect(new Set(CYBER_SKINS.map((skin) => skin.src)).size).toBe(CYBER_SKINS.length);
  });

  it.each([
    "/chips/chip_0.svg",
    "/chips/chip_18.svg",
    "/chips/chip_01.svg",
    "/chips/../avatars/m_1.svg",
    "https://example.invalid/chips/chip_1.svg",
    "//example.invalid/chips/chip_1.svg",
    "data:image/svg+xml,test",
    null,
    1,
  ])("rejects unknown or nonlocal resource %s", (value) => {
    expect(normalizeChipImage(value)).toBeUndefined();
    expect(parseAppearancePatch({ chipImage: value })).toBeNull();
  });

  it.each(["red", "#abc", "#12345678", "#12345g", "url(test)", null, 123])(
    "rejects invalid color %s without applying a valid chip",
    (color) => {
      expect(parseAppearancePatch({ chipImage: "/chips/chip_2.svg", color })).toBeNull();
    }
  );

  it("normalizes valid input and ignores unrelated fields", () => {
    expect(
      parseAppearancePatch({
        chipImage: "/chips/chip_13.PNG?v=31",
        color: "#ABCDEF",
        id: "another-player",
        cell: 64,
        xp: 9999,
      })
    ).toEqual({ chipImage: "/chips/chip_13.svg", color: "#abcdef" });
  });

  it("does not mutate the input or unrelated game state", () => {
    const player = {
      chipImage: "/chips/chip_1.svg",
      color: "#00ffaa",
      cell: 37,
      characterClass: "analyst",
      characterStats: { str: 3, int: 8, lck: 4 },
      characterXp: 144,
      prizes: ["test-prize"],
      history: [{ cell: 37 }],
    };
    const before = structuredClone(player);
    const input = Object.freeze({ chipImage: "/chips/chip_12.png?v=31", color: "#AABBCC" });
    const patch = parseAppearancePatch(input);
    expect(patch).not.toBeNull();
    Object.assign(player, patch);
    expect(player).toEqual({ ...before, chipImage: "/chips/chip_12.svg", color: "#aabbcc" });
    expect(input.chipImage).toBe("/chips/chip_12.png?v=31");
  });

  it("accepts partial updates but rejects malformed payloads", () => {
    expect(parseAppearancePatch({ color: "#ABCDEF" })).toEqual({ color: "#abcdef" });
    expect(parseAppearancePatch({})).toEqual({});
    expect(parseAppearancePatch(null)).toBeNull();
    expect(parseAppearancePatch([])).toBeNull();
  });
});
