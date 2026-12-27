import { describe, expect, it, vi } from "vitest";
import type { Context } from "telegraf";
import {
  ADMIN_MENU_LABELS,
  adminMenuMarkup,
  isPrivateAdmin,
  registerPrivateAdminMenu,
} from "./adminMenu.js";

const isAdmin = (username?: string) => username === "qa_admin";

function context(username = "qa_admin", type = "private", chatId = 42, isBot = false) {
  return {
    from: { id: 42, username, is_bot: isBot },
    chat: { id: chatId, type },
    reply: vi.fn(async () => undefined),
  } as unknown as Context;
}

function fixtures() {
  const bot = { command: vi.fn(), hears: vi.fn() };
  const actions = {
    pending: vi.fn(),
    requests: vi.fn(),
    players: vi.fn(),
    report: vi.fn(),
    journal: vi.fn(),
    coupon: vi.fn(),
    help: vi.fn(),
  };
  registerPrivateAdminMenu(bot as never, isAdmin, actions);
  return { bot, actions };
}

describe("private persistent admin menu", () => {
  it("defines exactly seven persistent, resized text buttons", () => {
    const { reply_markup: markup } = adminMenuMarkup();
    expect(markup.is_persistent).toBe(true);
    expect(markup.one_time_keyboard).toBe(false);
    expect(markup.resize_keyboard).toBe(true);
    expect(markup.keyboard.flat().map((button) => button.text)).toEqual(
      Object.values(ADMIN_MENU_LABELS)
    );
  });

  it("displays the menu for the authorized actor and never calls an operation", async () => {
    const { bot, actions } = fixtures();
    const [command, handler] = bot.command.mock.calls[0];
    const ctx = context();
    expect(command).toBe("menu");
    await handler(ctx, vi.fn());
    expect(ctx.reply).toHaveBeenCalledWith("Меню администратора", adminMenuMarkup());
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
  });

  it("routes each exact button to its corresponding handler once", async () => {
    const { bot, actions } = fixtures();
    const ctx = context();
    for (const [key, label] of Object.entries(ADMIN_MENU_LABELS)) {
      const match = bot.hears.mock.calls.find(([trigger]) => trigger === label);
      expect(match).toBeDefined();
      await match![1](ctx, vi.fn());
      expect(actions[key as keyof typeof actions]).toHaveBeenCalledExactlyOnceWith(ctx);
    }
  });

  it.each([
    ["non-admin", context("normal_player")],
    ["missing handle", context("")],
    ["different private peer", context("qa_admin", "private", 43)],
    ["bot account", context("qa_admin", "private", 42, true)],
  ])("rejects %s, including typed menu labels", async (_name, ctx) => {
    const { bot, actions } = fixtures();
    expect(isPrivateAdmin(ctx, isAdmin)).toBe(false);
    await bot.command.mock.calls[0][1](ctx, vi.fn());
    for (const [, handler] of bot.hears.mock.calls) await handler(ctx, vi.fn());
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
    expect(ctx.reply).toHaveBeenCalledTimes(8);
    expect(ctx.reply).not.toHaveBeenCalledWith("Меню администратора", adminMenuMarkup());
  });

  it("leaves all group messages to the existing pipeline", async () => {
    const { bot, actions } = fixtures();
    const ctx = context("qa_admin", "supergroup", -42);
    const next = vi.fn();
    await bot.command.mock.calls[0][1](ctx, next);
    for (const [, handler] of bot.hears.mock.calls) await handler(ctx, next);
    expect(next).toHaveBeenCalledTimes(8);
    expect(ctx.reply).not.toHaveBeenCalled();
    for (const action of Object.values(actions)) expect(action).not.toHaveBeenCalled();
  });
});
