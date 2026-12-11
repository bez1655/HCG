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

const ISSUED_COUPON = /^HAP-[0-9A-F]{32}$/;
type InfoReport = {
  title: string;
  lines: string[];
  notice: string;
  couponCodes?: { index: number; code: string }[];
};

function reportWithCodes(report: InfoReport) {
  const codes = new Map<number, string>();
  for (const row of report.couponCodes || []) {
    if (
      Number.isInteger(row.index) &&
      row.index >= 0 &&
      row.index < report.lines.length &&
      typeof row.code === "string" &&
      ISSUED_COUPON.test(row.code)
    )
      codes.set(row.index, row.code);
  }
  return report.lines.map((line, index) => {
    const code = codes.get(index);
    return code ? `${line} · код: ${code}` : line;
  });
}

function allowedHumanIds(raw?: string): Set<number> {
  const tokens = raw?.trim().split(/[\s,]+/) || [];
  if (tokens.length === 0 || tokens.some((id) => !/^[1-9]\d{0,14}$/.test(id))) return new Set();
  return new Set(tokens.map(Number));
}

async function verifiedCouponAudience(
  ctx: Context,
  target: string,
  config: { couponAdminIds?: string; isAdmin: (username?: string) => boolean },
  chat: Awaited<ReturnType<Context["telegram"]["getChat"]>>
): Promise<boolean> {
  const allowed = allowedHumanIds(config.couponAdminIds);
  if (
    !allowed.size ||
    !ctx.botInfo?.id ||
    chat.type !== "supergroup" ||
    ("has_visible_history" in chat && chat.has_visible_history === true)
  )
    return false;
  try {
    const [admins, count, own] = await Promise.all([
      ctx.telegram.getChatAdministrators(target),
      ctx.telegram.callApi("getChatMemberCount", { chat_id: target }),
      ctx.telegram.getChatMember(target, ctx.botInfo.id),
    ]);
    if (own.user?.id !== ctx.botInfo.id || !own.user.is_bot || own.status !== "administrator")
      return false;
    const humans = admins.filter((m) => !m.user.is_bot);
    const ids = new Set(humans.map((m) => m.user.id));
    return (
      ids.size > 0 &&
      ids.size === humans.length &&
      count === ids.size + 1 &&
      admins.every((m) => !m.user.is_bot || m.user.id === ctx.botInfo.id) &&
      humans.every((m) => allowed.has(m.user.id) && config.isAdmin(m.user.username))
    );
  } catch {
    return false;
  }
}

export function registerInfoHandler(deps: {
  fetch: (pathname: string) => Promise<Response>;
  targetId?: string;
  couponAdminIds?: string;
  isAdmin: (username?: string) => boolean;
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
      report = (await res.json()) as InfoReport;
    } catch {
      await ctx.reply("Не удалось получить историю игрока. Повторите позже.");
      return;
    }
    const privateLines = reportWithCodes(report);
    const pages = splitInfoReport(report.title, privateLines, report.notice);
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
    let targetPages = pages;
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
      const hasCodes = privateLines.some((line, index) => line !== report.lines[index]);
      const shareCodes = hasCodes && (await verifiedCouponAudience(ctx, destination, deps, chat));
      targetPages = splitInfoReport(
        report.title,
        shareCodes ? privateLines : report.lines,
        hasCodes && !shareCodes
          ? `${report.notice} Коды купонов доступны только в личке.`
          : report.notice
      );
      for (const page of targetPages) {
        await ctx.telegram.sendMessage(destination, page, { protect_content: true });
        sent++;
      }
      await ctx.reply("Копия отправлена в закрытый чат отчётов.");
    } catch {
      await ctx.reply(
        sent > 0
          ? `В чат отчётов отправлено частей: ${sent} из ${targetPages.length}. Полный отчёт есть выше.`
          : "Копия не отправлена: проверьте доступ бота к закрытому чату отчётов."
      );
    }
  };
}
