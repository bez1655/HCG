import type { Context } from "telegraf";
import {
  configuredReportChatId,
  couponAdminIds,
  isPrivateReportChat,
  mayDiscloseCoupon,
} from "./reportAudience.js";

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

async function verifiedCouponAudience(
  ctx: Context,
  target: string,
  config: { couponAdminIds?: string; isAdmin: (username?: string) => boolean },
  chat: Awaited<ReturnType<Context["telegram"]["getChat"]>>
): Promise<boolean> {
  const allowed = couponAdminIds(config.couponAdminIds);
  if (
    !allowed.size ||
    !ctx.botInfo?.id ||
    ("has_visible_history" in chat && chat.has_visible_history === true)
  )
    return false;
  try {
    const [administrators, botMember] = await Promise.all([
      ctx.telegram.getChatAdministrators(target),
      ctx.telegram.getChatMember(target, ctx.botInfo.id),
    ]);
    const count = await ctx.telegram.callApi("getChatMemberCount", { chat_id: target });
    return mayDiscloseCoupon({
      chat,
      me: ctx.botInfo,
      botMember,
      administrators,
      count,
      allowed,
      isHcgAdmin: config.isAdmin,
    });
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

    const destination = configuredReportChatId(deps.targetId);
    if (!destination) {
      await ctx.reply("Копия не отправлена: отдельный закрытый чат отчётов не настроен.");
      return;
    }
    let sent = 0;
    let targetPages = pages;
    try {
      const chat = await ctx.telegram.getChat(destination);
      if (!isPrivateReportChat(destination, chat)) {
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
