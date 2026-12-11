export {
  configuredReportChatId,
  couponAdminIds,
  isPrivateReportChat,
  mayDiscloseCoupon,
} from "../../bot/src/reportAudience";

interface RollBatchDelivery {
  administratorReport: string;
  closedChatReport: string[];
  /** A safe fallback only for the public movement stream we deliberately parked. */
  publicFallback: string[];
  sendAdmin: (text: string) => Promise<unknown>;
  sendPrivate: (text: string[]) => Promise<number>;
  sendPublic: (text: string) => Promise<unknown>;
}

export async function deliverRollBatch(input: RollBatchDelivery): Promise<void> {
  const admin = input.sendAdmin(input.administratorReport);
  const closed = (async () => {
    const sent = await input.sendPrivate(input.closedChatReport);
    if (sent === 0) {
      for (const text of input.publicFallback) await input.sendPublic(text);
    }
  })();
  await Promise.all([admin, closed]);
}
