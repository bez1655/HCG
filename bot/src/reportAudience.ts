/**
 * Private report routing never infers an administrator audience from the generic
 * movement channel. The operator must explicitly configure and vet membership.
 */
export function configuredReportChatId(value: string | undefined): string | undefined {
  const id = value?.trim();
  return id && /^-[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? id : undefined;
}

export function isPrivateReportChat(id: string, value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const chat = value as Record<string, unknown>;
  return (
    typeof chat.id === "number" &&
    Number.isSafeInteger(chat.id) &&
    String(chat.id) === id &&
    (chat.type === "group" || chat.type === "supergroup") &&
    (chat.username === undefined || chat.username === "") &&
    (chat.active_usernames === undefined ||
      (Array.isArray(chat.active_usernames) && chat.active_usernames.length === 0)) &&
    chat.linked_chat_id === undefined
  );
}

export function couponAdminIds(value: string | undefined): Set<number> {
  const values =
    value
      ?.trim()
      .split(/[\s,]+/)
      .filter(Boolean) ?? [];
  if (values.some((id) => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) {
    return new Set();
  }
  return new Set(values.map(Number));
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** The group must contain only approved human admins and the verified HCG bot. */
export function mayDiscloseCoupon(input: {
  chat: unknown;
  me: unknown;
  botMember: unknown;
  administrators: unknown;
  count: unknown;
  allowed: ReadonlySet<number>;
  isHcgAdmin: (username?: string) => boolean;
}): boolean {
  const me = object(input.me);
  const own = object(input.botMember);
  const ownUser = object(own.user);
  const chat = object(input.chat);
  if (
    (chat.type !== "group" && chat.type !== "supergroup") ||
    (chat.has_visible_history !== undefined && chat.has_visible_history !== false) ||
    !input.allowed.size ||
    typeof me.id !== "number" ||
    me.id <= 0 ||
    !Number.isSafeInteger(me.id) ||
    me.is_bot !== true ||
    own.status !== "administrator" ||
    ownUser.id !== me.id ||
    ownUser.is_bot !== true ||
    !Array.isArray(input.administrators)
  ) {
    return false;
  }

  const humans = new Set<number>();
  let seenOwn = false;
  for (const raw of input.administrators) {
    const member = object(raw);
    const user = object(member.user);
    if (member.status !== "administrator" && member.status !== "creator") return false;
    if (user.id === me.id && user.is_bot === true && !seenOwn) {
      seenOwn = true;
      continue;
    }
    if (
      user.is_bot !== false ||
      typeof user.id !== "number" ||
      !input.allowed.has(user.id) ||
      typeof user.username !== "string" ||
      !input.isHcgAdmin(user.username) ||
      humans.has(user.id)
    ) {
      return false;
    }
    humans.add(user.id);
  }

  return humans.size > 0 && input.count === humans.size + 1;
}
