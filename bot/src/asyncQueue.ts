import { Telegraf } from "telegraf";

interface QueueItem {
  chatId: string | number;
  text: string;
  extra?: any;
  resolve: (value: any) => void;
  reject: (reason?: any) => void;
  attempts?: number;
}

export class TelegramAsyncQueue {
  private queue: QueueItem[] = [];
  private isProcessing = false;
  private bot: Telegraf;
  private delayMs: number;
  private onNetworkError?: (err: any) => void;

  constructor(bot: Telegraf, delayMs = 40, onNetworkError?: (err: any) => void) {
    this.bot = bot;
    this.delayMs = delayMs;
    this.onNetworkError = onNetworkError;
  }

  public sendMessage(chatId: string | number, text: string, extra?: any): Promise<any> {
    return new Promise((resolve, reject) => {
      this.queue.push({ chatId, text, extra, resolve, reject, attempts: 0 });
      this.processQueue();
    });
  }

  private async processQueue() {
    if (this.isProcessing || this.queue.length === 0) return;
    this.isProcessing = true;

    while (this.queue.length > 0) {
      const item = this.queue.shift();
      if (!item) break;

      try {
        const res = await this.bot.telegram.sendMessage(item.chatId, item.text, {
          parse_mode: "HTML",
          ...item.extra,
        });
        item.resolve(res);
      } catch (error: any) {
        // Handle Telegram 429 Too Many Requests rate limits
        if (error?.response?.error_code === 429 || error?.code === 429) {
          const retryAfter = (error?.response?.parameters?.retry_after || 2) * 1000;
          console.warn(`[TelegramQueue] Rate limit hit (429). Retrying after ${retryAfter}ms...`);
          // Re-insert item at the top of queue
          this.queue.unshift(item);
          await new Promise((r) => setTimeout(r, retryAfter));
        } else {
          const errMsg = String(error?.message || error);
          const isNetwork =
            errMsg.includes("ETIMEDOUT") ||
            errMsg.includes("ECONNRESET") ||
            errMsg.includes("ECONNREFUSED") ||
            errMsg.includes("socket hang up") ||
            errMsg.includes("EHOSTUNREACH") ||
            errMsg.includes("ENOTFOUND") ||
            errMsg.includes("FetchError") ||
            !error?.response;

          if (isNetwork && (item.attempts || 0) < 3) {
            item.attempts = (item.attempts || 0) + 1;
            console.warn(
              `[TelegramQueue] Network error sending to ${item.chatId} (attempt ${item.attempts}/3): ${errMsg}. Retrying...`
            );
            if (this.onNetworkError) {
              try {
                this.onNetworkError(error);
              } catch {
                // ignore
              }
            }
            this.queue.unshift(item);
            await new Promise((r) => setTimeout(r, 1000));
          } else {
            console.error(
              `[TelegramQueue] Error sending message to ${item.chatId}:`,
              error?.message || error
            );
            item.reject(error);
          }
        }
      }

      await new Promise((r) => setTimeout(r, this.delayMs));
    }

    this.isProcessing = false;
  }
}
