import type { Context, Telegraf } from "telegraf";

export const ADMIN_MENU_LABELS = {
  pending: "📝 Регистрация",
  requests: "🎲 Заявки и ходы",
  players: "📊 Список игроков",
  report: "📋 Отчёт за день",
  journal: "📥 Скачать историю ходов",
  coupon: "🎟 Списать промокод",
  help: "ℹ️ Команды администратора",
} as const;

type Action = keyof typeof ADMIN_MENU_LABELS;
type IsAdmin = (username?: string) => boolean;
type MenuHandler = (ctx: Context) => unknown | Promise<unknown>;
type MenuActions = Record<Action, MenuHandler>;

export function adminMenuMarkup() {
  const labels = ADMIN_MENU_LABELS;
  return {
    reply_markup: {
      keyboard: [
        [labels.pending, labels.requests],
        [labels.players, labels.report],
        [labels.journal],
        [labels.coupon],
        [labels.help],
      ].map((row) => row.map((text) => ({ text }))),
      resize_keyboard: true,
      one_time_keyboard: false,
      is_persistent: true,
    },
  };
}

/** A reply keyboard is never shown or handled outside the actor's own DM. */
export function isPrivateAdmin(ctx: Pick<Context, "chat" | "from">, isAdmin: IsAdmin) {
  const actor = ctx.from;
  return (
    !!actor &&
    actor.is_bot === false &&
    Number.isSafeInteger(actor.id) &&
    actor.id > 0 &&
    ctx.chat?.type === "private" &&
    ctx.chat.id === actor.id &&
    isAdmin(actor.username)
  );
}

export function registerPrivateAdminMenu(
  bot: Telegraf<Context>,
  isAdmin: IsAdmin,
  actions: MenuActions
) {
  const protectedAction =
    (action: MenuHandler) => async (ctx: Context, next: () => Promise<void>) => {
      // Let ordinary group messages continue through the existing pipeline.
      if (ctx.chat?.type !== "private") return next();
      if (!isPrivateAdmin(ctx, isAdmin)) {
        await ctx.reply("Меню доступно только уполномоченным администраторам.");
        return;
      }
      await action(ctx);
    };

  bot.command("menu", protectedAction((ctx) => ctx.reply("Меню администратора", adminMenuMarkup())));
  for (const key of Object.keys(ADMIN_MENU_LABELS) as Action[]) {
    bot.hears(ADMIN_MENU_LABELS[key], protectedAction(actions[key]));
  }
}
