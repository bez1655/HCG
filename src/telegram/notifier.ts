/**
 * Telegram delivery.
 *
 * The bot container owns long-polling; this module only sends outbound
 * messages and keeps the "@username -> chat id" map the bot pushes to us.
 *
 * Extracted from server.ts, where the username map was originally declared
 * inside start() while sendTelegramMessage() referenced it from module scope —
 * a ReferenceError that silently dropped every admin notification.
 */
import fs from "node:fs";
import path from "node:path";
import { telegram as telegramConfig } from "../config/env";
import { createLogger, errorContext } from "../utils/logger";
import { callTelegram } from "./transport";
import {
  configuredReportChatId,
  couponAdminIds,
  isPrivateReportChat,
  mayDiscloseCoupon,
} from "./reportChat";
import { loadTelegramAdminHandles } from "../auth/telegramAdmins";

const log = createLogger("Telegram");

let usersFile = "";
let telegramUsers: Record<string, number> = {};

/** Point the module at DATA_DIR and load any cached mapping. */
export function initTelegram(dataDir: string): void {
  usersFile = path.join(dataDir, "telegram_users.json");
  if (!fs.existsSync(usersFile)) return;
  try {
    telegramUsers = JSON.parse(fs.readFileSync(usersFile, "utf-8"));
  } catch (err) {
    log.error("Failed to read telegram_users.json", errorContext(err));
  }
}

function reloadUsersFile(): void {
  if (!usersFile || !fs.existsSync(usersFile)) return;
  try {
    telegramUsers = JSON.parse(fs.readFileSync(usersFile, "utf-8"));
  } catch (err) {
    // ignore
  }
}

/** Normalise to the "@handle" form used as the map key. */
function normalise(username: string): string {
  const lower = username.toLowerCase();
  return lower.startsWith("@") ? lower : `@${lower}`;
}

export function getChatId(username: string): number | undefined {
  if (!username) return undefined;
  const trimmed = username.trim();
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);

  const key = normalise(trimmed);
  if (telegramUsers[key]) return telegramUsers[key];
  if (/^id:\d+$/.test(trimmed)) return telegramUsers[trimmed];

  reloadUsersFile();
  if (telegramUsers[key]) return telegramUsers[key];
  if (/^id:\d+$/.test(trimmed)) return telegramUsers[trimmed];

  const rawWithoutAt = trimmed.replace(/^@/, "").toLowerCase();
  if (telegramUsers[rawWithoutAt]) return telegramUsers[rawWithoutAt];

  return undefined;
}

export function getChatIdByTelegramId(telegramId: number): number | undefined {
  const cached = telegramUsers[`id:${telegramId}`] ?? telegramUsers[String(telegramId)];
  if (cached) return cached;
  reloadUsersFile();
  return telegramUsers[`id:${telegramId}`] ?? telegramUsers[String(telegramId)];
}

/** Record a mapping. Returns true when something actually changed. */
export function rememberUser(username: string, chatId: number): boolean {
  const key = normalise(username);
  if (telegramUsers[key] === chatId) return false;
  telegramUsers[key] = chatId;
  persist();
  return true;
}

/** Write the map atomically; `sync` is used on shutdown. */
export function persist(sync = false): void {
  if (!usersFile) return;
  const contents = JSON.stringify(telegramUsers, null, 2);
  const tmp = `${usersFile}.tmp`;

  if (sync) {
    try {
      fs.writeFileSync(tmp, contents, "utf-8");
      fs.renameSync(tmp, usersFile);
    } catch (err) {
      log.error("Failed to persist telegram_users.json", errorContext(err));
    }
    return;
  }

  fs.writeFile(tmp, contents, "utf-8", (err) => {
    if (err) {
      log.error("Failed to persist telegram_users.json", errorContext(err));
      return;
    }
    fs.rename(tmp, usersFile, (renameErr) => {
      if (renameErr) log.error("Failed to replace telegram_users.json", errorContext(renameErr));
    });
  });
}

/**
 * Куда именно легло отправленное сообщение.
 *
 * Нужно, чтобы потом убрать у него кнопки. Без этих двух чисел «Одобрить» в
 * Telegram живёт вечно и выдаёт ход повторно, даже когда ход уже одобрен из
 * админки.
 */
export interface SentMessage {
  chatId: number | string;
  messageId: number;
}

/** Send a message. `chatId` may be a numeric id or an "@username". */
export async function sendMessage(
  chatId: string | number,
  text: string,
  replyMarkup?: unknown,
  protectContent = false
): Promise<SentMessage | null> {
  const token = telegramConfig.botToken;
  if (!token || !chatId) return null;

  // Resolve "@username" to a numeric chat id when we know it.
  let resolved = chatId;
  if (typeof chatId === "string" && chatId.startsWith("@")) {
    resolved = getChatId(chatId) ?? chatId;
  }

  try {
    const payload: Record<string, unknown> = {
      chat_id: resolved,
      text,
      parse_mode: "HTML",
    };
    if (replyMarkup) payload.reply_markup = replyMarkup;
    if (protectContent) payload.protect_content = true;

    // Goes through src/telegram/transport.ts rather than global fetch: the
    // host may only reach Telegram through a proxy, and fetch() cannot use
    // a SOCKS one. Previously every server-side notification — turn requests
    // above all — was swallowed here without a trace.
    const reply = await callTelegram(token, "sendMessage", payload);

    if (!reply.ok) {
      if (protectContent) {
        log.warn("Telegram rejected a protected message", { status: reply.status });
        return null;
      }
      log.error("Telegram rejected a message", {
        status: reply.status,
        chat: typeof resolved === "string" ? resolved : String(resolved),
        detail: reply.body.slice(0, 200),
      });
      return null;
    }

    // Ответ Telegram содержит message_id — по нему потом снимаются кнопки.
    try {
      const body = JSON.parse(reply.body) as {
        result?: { message_id?: number; chat?: { id?: number } };
      };
      const messageId = body.result?.message_id;
      if (typeof messageId === "number") {
        return { chatId: body.result?.chat?.id ?? resolved, messageId };
      }
    } catch {
      // Тело не разобралось — не повод считать отправку неудачной.
    }
    return null;
  } catch (err) {
    if (protectContent) log.warn("Failed to send a protected message");
    else log.error("Failed to send message", errorContext(err));
    return null;
  }
}

/**
 * Убрать кнопки у ранее отправленного сообщения.
 *
 * Кнопка «Одобрить» — это действие, а не украшение: пока она на месте, её
 * можно нажать второй раз и выдать ход ещё раз. После того как решение
 * принято (где угодно — в боте, в админке или на доске), кнопки снимаются.
 */
export async function clearButtons(target: SentMessage, newText?: string): Promise<void> {
  const token = telegramConfig.botToken;
  if (!token) return;

  try {
    if (newText) {
      await callTelegram(token, "editMessageText", {
        chat_id: target.chatId,
        message_id: target.messageId,
        text: newText,
        parse_mode: "HTML",
      });
      return;
    }
    await callTelegram(token, "editMessageReplyMarkup", {
      chat_id: target.chatId,
      message_id: target.messageId,
    });
  } catch (err) {
    // Сообщение могли удалить вручную — это не причина ронять игровое действие.
    log.warn("Failed to clear buttons", errorContext(err));
  }
}

/** Broadcast to the configured group chat, when there is one. */
export async function sendGroupMessage(text: string): Promise<void> {
  if (telegramConfig.groupChatId) await sendMessage(telegramConfig.groupChatId, text);
}

/** Park the short roll only when the explicit private destination reuses the group ID. */
export function turnReportReplacesGroupRoll(): boolean {
  const id = configuredReportChatId(telegramConfig.infoReportChatId);
  return !!id && id === telegramConfig.groupChatId?.trim();
}

async function getTelegramResult(
  token: string,
  method: string,
  params: Record<string, unknown>
): Promise<unknown> {
  const reply = await callTelegram(token, method, params);
  if (!reply.ok) return undefined;
  const body = JSON.parse(reply.body) as { ok?: boolean; result?: unknown };
  return body.ok === true ? body.result : undefined;
}

async function canSendCouponToReportChat(
  token: string,
  id: string,
  chat: unknown
): Promise<boolean> {
  const allowed = couponAdminIds(telegramConfig.infoReportCouponAdminIds);
  const targetChat = chat as { has_visible_history?: boolean };
  if (!allowed.size || targetChat.has_visible_history === true) {
    return false;
  }
  try {
    const me = (await getTelegramResult(token, "getMe", {})) as { id?: number } | undefined;
    if (typeof me?.id !== "number") return false;
    const target = { chat_id: id };
    const [botMember, administrators] = await Promise.all([
      getTelegramResult(token, "getChatMember", { ...target, user_id: me.id }),
      getTelegramResult(token, "getChatAdministrators", target),
    ]);
    const count = await getTelegramResult(token, "getChatMemberCount", target);
    const dataDir = usersFile ? path.dirname(usersFile) : process.env.DATA_DIR || "./data";
    const handles = loadTelegramAdminHandles(dataDir, telegramConfig.adminUsername);
    return mayDiscloseCoupon({
      chat,
      me,
      botMember,
      administrators,
      count,
      allowed,
      isHcgAdmin: (username) => !!username && handles.has(normalise(username)),
    });
  } catch {
    return false;
  }
}

/** Validate the Telegram destination before every detailed report, never fall back to another chat. */
export async function sendPrivateTurnReport(
  parts: string[],
  couponParts?: string[]
): Promise<number> {
  const id = configuredReportChatId(telegramConfig.infoReportChatId);
  const token = telegramConfig.botToken;
  if (!id || !token || !parts.length) return 0;

  let chat: unknown;
  try {
    chat = await getTelegramResult(token, "getChat", { chat_id: id });
    if (!isPrivateReportChat(id, chat)) {
      log.warn("Configured turn report destination is not a private group");
      return 0;
    }
  } catch {
    log.warn("Could not verify the private turn report destination");
    return 0;
  }

  const messages =
    couponParts && (await canSendCouponToReportChat(token, id, chat)) ? couponParts : parts;
  let delivered = 0;
  for (const part of messages) {
    if (!(await sendMessage(id, part, undefined, true))) break;
    delivered++;
  }
  return delivered;
}

/** Send by username, falling back to the raw handle when unmapped. */
export async function sendToUsername(
  username: string,
  text: string,
  replyMarkup?: unknown,
  protectContent = false
): Promise<SentMessage | null> {
  const chatId = getChatId(username);
  return sendMessage(chatId ?? normalise(username), text, replyMarkup, protectContent);
}

/** Notify ALL administrators (from .env and admin_list.json). */
export async function sendToAdmin(
  text: string,
  replyMarkup?: unknown,
  protectContent = false
): Promise<SentMessage | null> {
  const dataDir = usersFile ? path.dirname(usersFile) : process.env.DATA_DIR || "./data";
  const adminHandles = loadTelegramAdminHandles(dataDir, telegramConfig.adminUsername);

  if (adminHandles.size === 0 && telegramConfig.adminUsername) {
    adminHandles.add(
      telegramConfig.adminUsername.toLowerCase().startsWith("@")
        ? telegramConfig.adminUsername.toLowerCase()
        : `@${telegramConfig.adminUsername.toLowerCase()}`
    );
  }

  if (adminHandles.size === 0) {
    log.warn("TELEGRAM_ADMIN_USERNAME is not configured — dropping admin notification");
    return null;
  }

  let primaryResult: SentMessage | null = null;
  for (const handle of adminHandles) {
    try {
      const res = await sendToUsername(handle, text, replyMarkup, protectContent);
      if (!primaryResult && res) primaryResult = res;
    } catch (e) {
      if (protectContent) log.warn("Failed to deliver a protected admin notification");
      else log.error(`Failed to send admin notification to ${handle}`, errorContext(e));
    }
  }

  return primaryResult;
}
