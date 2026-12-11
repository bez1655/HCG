import { randomInt, randomUUID } from "node:crypto";
import type { DropBoxOption } from "../types";

/** Server-only: every case awards a shop coupon; no code exists until selection. */
export function generateDropBoxOptions(): DropBoxOption[] {
  return Array.from({ length: 3 }, () => {
    const discount = randomInt(0, 2) === 0 ? 10 : 15;
    return {
      title: `Скидка ${discount}% в Hapstore`,
      description: `Купон на скидку ${discount}% при покупке в магазине!`,
      type: "promo" as const,
      discountPercent: discount,
    };
  });
}

export type IssuedDropCoupon = DropBoxOption & { promoCode: string };

export function issueDropCoupon(option: DropBoxOption): IssuedDropCoupon {
  const discount = option.discountPercent;
  const legacy = /^Скидка (10|15)% в Hapstore$/.exec(option.title);
  const discountPercent =
    typeof discount === "number" && Number.isInteger(discount) && discount >= 1 && discount <= 100
      ? discount
      : legacy
        ? Number(legacy[1])
        : undefined;
  return {
    ...option,
    discountPercent,
    promoCode: `HAP-${randomUUID().replace(/-/g, "").toUpperCase()}`,
  };
}
