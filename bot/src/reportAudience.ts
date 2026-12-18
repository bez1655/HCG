/**
 * Private report routing never infers an administrator audience from the generic
 * movement channel. The operator must explicitly configure and vet membership.
 */
export function configuredReportChatId(value: string | undefined): string | undefined {
  const id = value?.trim();
  return id && /^-[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? id : undefined;
}
