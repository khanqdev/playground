// Quản lý Web Worker của máy: gửi yêu cầu, timeout cứng, huỷ (terminate), dọn dẹp.
import workerUrl from "./ai.worker?worker&url";
import type { BotRequest, BotResponse, Level } from "./protocol";

const TIMEOUT_MS = 5000;

/**
 * Game chạy trong trang của shell nhưng file Worker nằm ở origin của remote; `new Worker(urlKhácOrigin)` bị chặn.
 * Nên tạo Worker từ Blob cùng origin chỉ chứa một lệnh import tuyệt đối (module import khác origin cần CORS: dev có `cors: true`, prod có `_headers`).
 */
function spawn(): { worker: Worker; blobUrl: string } {
  const src = new URL(workerUrl, import.meta.url).href;
  const blobUrl = URL.createObjectURL(
    new Blob([`import ${JSON.stringify(src)};`], { type: "text/javascript" }),
  );
  return { worker: new Worker(blobUrl, { type: "module" }), blobUrl };
}

export interface Bot {
  /** Trả nước UCI. Bị `cancel()`/`dispose()` thì không bao giờ settle (người gọi tự bỏ qua). */
  request(kind: BotRequest["kind"], moves: string[], level: Level): Promise<string>;
  cancel(): void;
  dispose(): void;
}

export function createBot(): Bot {
  let w: { worker: Worker; blobUrl: string } | null = null;
  let seq = 0;
  let pending: { id: number; ok(u: string): void; fail(e: Error): void; timer: number } | null =
    null;

  const kill = () => {
    if (pending) clearTimeout(pending.timer);
    pending = null;
    if (w) {
      w.worker.terminate();
      URL.revokeObjectURL(w.blobUrl);
      w = null;
    }
  };

  return {
    request(kind, moves, level) {
      if (pending) kill(); // Worker đang bận yêu cầu cũ: bỏ nó, còn rảnh thì dùng lại cho nhanh
      return new Promise<string>((ok, fail) => {
        try {
          w ??= spawn();
        } catch (e) {
          fail(e instanceof Error ? e : new Error(String(e)));
          return;
        }
        const id = ++seq;
        const fall = (e: Error) => {
          kill();
          fail(e);
        };
        w.worker.onmessage = (e: MessageEvent<BotResponse>) => {
          if (e.data.id !== id) return;
          if ("error" in e.data) return fall(new Error(e.data.error));
          const { uci } = e.data;
          if (pending) clearTimeout(pending.timer);
          pending = null;
          ok(uci);
        };
        w.worker.onerror = (e) => fall(new Error(e.message || "worker-error"));
        pending = {
          id,
          ok,
          fail,
          timer: window.setTimeout(() => fall(new Error("timeout")), TIMEOUT_MS),
        };
        w.worker.postMessage({ id, moves, level, kind } satisfies BotRequest);
      });
    },
    cancel() {
      if (pending) kill();
    },
    dispose: kill,
  };
}
