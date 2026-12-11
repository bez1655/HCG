import { describe, expect, it } from "vitest";
import * as cases from "./dropBoxes.server";

describe("issued case coupon values", () => {
  it("uses the actual issued value or the exact legacy generated title, not a note", () => {
    const [option] = cases.generateDropBoxOptions();
    expect([10, 15]).toContain(option.discountPercent);
    const issued = cases.issueDropCoupon(option);
    expect(issued.discountPercent).toBe(option.discountPercent);
    expect(issued.promoCode).toMatch(/^HAP-[0-9A-F]{32}$/);
    const legacy = { title: "Скидка 15% в Hapstore", description: "", type: "promo" as const };
    expect(cases.issueDropCoupon(legacy).discountPercent).toBe(15);
    expect(
      cases.issueDropCoupon({ ...legacy, title: "Обещали 15% в Hapstore" }).discountPercent
    ).toBeUndefined();
  });
});
