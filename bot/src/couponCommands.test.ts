import { expect, it, vi } from "vitest";
import { registerCouponCommands } from "./couponCommands";
import { redeemExactBotCoupon } from "../../src/server/botCouponRedemption";
import type { Player } from "../../src/types";

it("unknown and ambiguous code preserve all prizes; exact redemption is idempotent", () => {
  const p = {
    role: "player",
    activeBonus: { name: "Prize" },
    prizeLog: [
      { name: "Other", extra: "HAP-OTHER" },
      { name: "Coupon", extra: "HAP-ABC" },
    ],
  } as Player;
  expect(redeemExactBotCoupon([p], "HAP-NOTFOUND")).toMatchObject({ success: false, status: 404 });
  expect(redeemExactBotCoupon([p, structuredClone(p)], "HAP-ABC")).toMatchObject({
    success: false,
    status: 409,
  });
  expect(p.prizeLog?.every((r) => !r.redeemed)).toBe(true);
  expect(redeemExactBotCoupon([p], "hap-abc", 10)).toMatchObject({
    success: true,
    alreadyRedeemed: false,
  });
  expect(redeemExactBotCoupon([p], "HAP-ABC", 100)).toMatchObject({
    success: true,
    alreadyRedeemed: true,
  });
  expect(p.prizeLog?.[1].redeemedAt).toBe(10);
  expect(p.prizeLog?.[0].redeemed).toBeUndefined();
  expect(p.activeBonus?.name).toBe("Prize");
});
it("registers separate command and callbacks; only confirmation by initiating admin mutates", async () => {
  const bot = { command: vi.fn(), action: vi.fn(), on: vi.fn() };
  const fetch = vi.fn(async () => Response.json({ success: true }));
  const guard = vi.fn();
  const callbackGuard = vi.fn();
  registerCouponCommands(bot as never, guard, callbackGuard, fetch);
  expect(bot.command.mock.calls[0].slice(0, 2)).toEqual(["redeem_coupon", guard]);
  expect(bot.action.mock.calls[0].slice(0, 2)).toEqual(["hcg_coupon_help", callbackGuard]);
  const [pattern, authorization, confirm] = bot.action.mock.calls[1];
  expect(authorization).toBe(callbackGuard);
  const ctx = {
    message: { text: "/redeem_coupon@hcg_bot hap-abc" },
    from: { id: 2 },
    reply: vi.fn(),
    answerCbQuery: vi.fn(),
  };
  await bot.command.mock.calls[0][2](ctx);
  expect(JSON.stringify(ctx.reply.mock.calls)).toContain("hcg_rc:2:HAP-ABC");
  expect(fetch).not.toHaveBeenCalled();
  const match = pattern.exec("hcg_rc:2:HAP-ABC");
  await confirm({ ...ctx, match, from: { id: 3 } });
  expect(fetch).not.toHaveBeenCalled();
  await confirm({ ...ctx, match });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(fetch.mock.calls)).toContain("/api/admin/bot-redeem-coupon");
});

it("the button accepts only a reply to its prompt from the same chat and user", async () => {
  const bot = { command: vi.fn(), action: vi.fn(), on: vi.fn() };
  const fetch = vi.fn();
  const guard = vi.fn(async (_ctx, next) => next());
  registerCouponCommands(bot as never, guard, guard, fetch);
  const ctx = {
    from: { id: 2 },
    chat: { id: 2 },
    answerCbQuery: vi.fn(async () => undefined),
    reply: vi.fn(async () => ({ message_id: 50 })),
  };
  await bot.action.mock.calls[0][2](ctx);
  expect(ctx.reply.mock.calls[0][1].reply_markup.force_reply).toBe(true);
  const replyTo = (messageId: number) => ({
    text: "hap-abc",
    reply_to_message: { message_id: messageId },
  });
  const consume = bot.on.mock.calls[0][1];
  const next = vi.fn();
  await consume({ ...ctx, chat: { id: 3 }, message: replyTo(50) }, next);
  await consume({ ...ctx, message: replyTo(49) }, next);
  expect(guard).not.toHaveBeenCalled();
  await consume({ ...ctx, message: replyTo(50) }, next);
  expect(guard).toHaveBeenCalledOnce();
  expect(ctx.reply.mock.calls[1][1].reply_markup.inline_keyboard[0][0].callback_data).toBe(
    "hcg_rc:2:HAP-ABC"
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("shares the text-menu coupon prompt without redeeming before confirmation", async () => {
  const bot = { command: vi.fn(), action: vi.fn(), on: vi.fn() };
  const fetch = vi.fn();
  const guard = vi.fn(async (_ctx, next) => next());
  const promptCoupon = registerCouponCommands(bot as never, guard, guard, fetch);
  const ctx = {
    from: { id: 2 },
    chat: { id: 2, type: "private" },
    reply: vi.fn(async () => ({ message_id: 50 })),
  };
  await promptCoupon(ctx as never);
  const consume = bot.on.mock.calls[0][1];
  await consume(
    { ...ctx, message: { text: "hap-abc", reply_to_message: { message_id: 50 } } },
    vi.fn()
  );
  expect(guard).toHaveBeenCalledOnce();
  expect(ctx.reply.mock.calls[1][1].reply_markup.inline_keyboard[0][0].callback_data).toBe(
    "hcg_rc:2:HAP-ABC"
  );
  expect(fetch).not.toHaveBeenCalled();
});
