import type { Context } from "telegraf";

export function splitInfoReport(title: string, lines: string[], notice: string): string[] {
  const max = 3500;
  const body = lines.length ? lines : ["Подтверждённых записей пока нет."];
  const result: string[] = [];
  let page = `${title}\n${notice}`;
  for (const row of body) {
    if (page.length + row.length + 2 > max) {
      result.push(page);
      page = `${title} · продолжение`;
    }
    page += `\n\n${row}`;
  }
  result.push(page);
  return result;
}

export function registerInfoHandler(deps: {
  fetch: (pathname: string) => Promise<Response>;
  targetId?: string;
}) {
  return async (ctx: Context) => {
    if (ctx.chat?.type !== "private") {
      await ctx.reply("Команда /info доступна только в личном чате с ботом.");
      return;
    }
    const message = ctx.message && "text" in ctx.message ? ctx.message.text : "";
    const target = message.match(/^\/info(?:@[a-z0-9_]+)?\s+@?([a-z0-9_]{5,32})\s*$/i)?.[1];
    if (!target) {
      await ctx.reply("Использование: /info @username");
      return;
    }

    let report;
    try {
      const res = await deps.fetch(`/api/admin/player-info?target=${encodeURIComponent(target)}`);
      if (res.status === 404 || res.status === 409) {
        await ctx.reply(
          res.status === 404 ? "Игрок не найден." : "Найдено несколько игроков с этим именем."
        );
        return;
      }
      if (!res.ok) throw new Error("Report unavailable");
      report = (await res.json()) as { title: string; lines: string[]; notice: string };
    } catch {
      await ctx.reply("Не удалось получить историю игрока. Повторите позже.");
      return;
    }
    const pages = splitInfoReport(report.title, report.lines, report.notice);
    for (const page of pages) await ctx.reply(page, { protect_content: true });

    const destination = deps.targetId;
    if (!destination) {
      await ctx.reply("Копия не отправлена: отдельный закрытый чат отчётов не настроен.");
      return;
    }
    if (destination === String(ctx.chat.id)) {
      await ctx.reply("Отчёт уже в целевом чате; копия не нужна.");
      return;
    }
    if (!/^-\d{1,15}$/.test(destination)) {
      await ctx.reply("Копия не отправлена: укажите отдельную закрытую группу отчётов.");
      return;
    }
    let sent = 0;
    try {
      const chat = await ctx.telegram.getChat(destination);
      if (
        String(chat.id) !== destination ||
        (chat.type !== "group" && chat.type !== "supergroup") ||
        ("username" in chat && chat.username) ||
        ("active_usernames" in chat &&
          Array.isArray(chat.active_usernames) &&
          chat.active_usernames.length > 0) ||
        ("linked_chat_id" in chat && chat.linked_chat_id)
      ) {
        await ctx.reply(
          "Копия не отправлена: Telegram не подтвердил отдельную закрытую группу отчётов."
        );
        return;
      }
      for (const page of pages) {
        await ctx.telegram.sendMessage(destination, page, { protect_content: true });
        sent++;
      }
      await ctx.reply("Копия отправлена в закрытый чат отчётов.");
    } catch {
      await ctx.reply(
        sent > 0
          ? `В чат отчётов отправлено частей: ${sent} из ${pages.length}. Полный отчёт есть выше.`
          : "Копия не отправлена: проверьте доступ бота к закрытому чату отчётов."
      );
    }
  };
}
