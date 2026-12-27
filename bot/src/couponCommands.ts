import { Markup, type Context, type MiddlewareFn, type Telegraf } from "telegraf";

export function registerCouponCommands(
  bot: Telegraf<Context>,
  requireAdmin: MiddlewareFn<Context>,
  requireCallbackAdmin: MiddlewareFn<Context>,
  internalFetch: (path: string, init?: RequestInit) => Promise<Response>
) {
  const usage = "Чтобы списать промокод: /redeem_coupon HAP-…";
  const waiting = new Map<string, { messageId: number; expiresAt: number }>();
  const promptKey = (chatId: number, actorId: number) => `${chatId}:${actorId}`;

  function confirmCode(ctx: Context, actorId: number, raw: string) {
    const code = raw.trim().toUpperCase();
    if (!/^HAP-[A-Z0-9]{1,32}$/.test(code)) return ctx.reply(usage);
    return ctx.reply(
      `Списать промокод ${code}? Повторно использовать его будет нельзя.`,
      Markup.inlineKeyboard([
        [Markup.button.callback("Подтвердить списание", `hcg_rc:${actorId}:${code}`)],
      ])
    );
  }

  bot.command("redeem_coupon", requireAdmin, (ctx) =>
    confirmCode(
      ctx,
      ctx.from.id,
      ctx.message.text.replace(/^\/redeem_coupon(?:@\S+)?(?:\s+|$)/i, "")
    )
  );

  async function promptCoupon(ctx: Context) {
    if (!ctx.chat || !ctx.from) return;
    const prompt = await ctx.reply("Ответь на это сообщение точным кодом HAP-…", {
      reply_markup: { force_reply: true, input_field_placeholder: "HAP-…" },
    });
    const now = Date.now();
    for (const [key, request] of waiting) {
      if (request.expiresAt <= now) waiting.delete(key);
    }
    const key = promptKey(ctx.chat.id, ctx.from.id);
    waiting.delete(key);
    if (waiting.size >= 128) {
      const oldest = waiting.keys().next().value;
      if (oldest !== undefined) waiting.delete(oldest);
    }
    waiting.set(key, { messageId: prompt.message_id, expiresAt: now + 5 * 60_000 });
  }

  bot.action("hcg_coupon_help", requireCallbackAdmin, async (ctx) => {
    await ctx.answerCbQuery().catch(() => undefined);
    await promptCoupon(ctx);
  });

  bot.on("text", async (ctx, next) => {
    if (ctx.message.text.startsWith("/")) return next();
    const key = promptKey(ctx.chat.id, ctx.from.id);
    const request = waiting.get(key);
    if (!request) return next();
    if (request.expiresAt <= Date.now()) {
      waiting.delete(key);
      return next();
    }
    if (ctx.message.reply_to_message?.message_id !== request.messageId) return next();
    waiting.delete(key);
    return requireAdmin(ctx, async () => {
      await confirmCode(ctx, ctx.from.id, ctx.message.text);
    });
  });

  bot.action(/^hcg_rc:([1-9]\d{0,15}):(HAP-[A-Z0-9]{1,32})$/, requireCallbackAdmin, async (ctx) => {
    if (String(ctx.from.id) !== ctx.match[1]) {
      return ctx.answerCbQuery("Подтвердить может тот, кто запросил списание.", {
        show_alert: true,
      });
    }
    await ctx.answerCbQuery();
    try {
      const response = await internalFetch("/api/admin/bot-redeem-coupon", {
        method: "POST",
        body: JSON.stringify({ code: ctx.match[2] }),
        signal: AbortSignal.timeout(10_000),
      });
      const result = (await response.json()) as {
        success?: boolean;
        alreadyRedeemed?: boolean;
        error?: string;
      };
      if (!response.ok || !result.success) return ctx.reply(result.error || "Промокод не списан.");
      return ctx.reply(
        result.alreadyRedeemed ? "Промокод уже списан ранее." : "✅ Промокод списан."
      );
    } catch {
      return ctx.reply("Не удалось подтвердить результат на сервере. Повтор безопасен.");
    }
  });

  // The private reply keyboard uses this same prompt and confirmation flow.
  return promptCoupon;
}
