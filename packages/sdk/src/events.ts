/** Các sự kiện game và shell trao đổi với nhau. Thêm sự kiện mới ở đây. */
export interface GameEvents {
  /** Game báo điểm. Shell lưu vào Supabase nếu người chơi đã đăng nhập. */
  "score:submit": { gameId: string; score: number };
  /** Game muốn quay về danh sách game. */
  "game:exit": { gameId: string };
  /** Game (người chơi khách) muốn đăng nhập. Shell mở trang đăng nhập rồi quay lại game. */
  "auth:login": { gameId: string };
}

type Handler<T> = (payload: T) => void;

export interface EventBus {
  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void;
  /** Trả về hàm huỷ đăng ký. */
  on<K extends keyof GameEvents>(type: K, handler: Handler<GameEvents[K]>): () => void;
}

export function createEventBus(): EventBus {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Map giữ handler của nhiều loại sự kiện; type đã được kiểm ở emit/on.
  const handlers = new Map<keyof GameEvents, Set<Handler<any>>>();
  return {
    emit(type, payload) {
      handlers.get(type)?.forEach((h) => h(payload));
    },
    on(type, handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type)!.add(handler);
      return () => handlers.get(type)?.delete(handler);
    },
  };
}
