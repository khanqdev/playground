import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import type { RoomState } from "@playground/ludo-protocol";

const DOT = {
  red: "bg-red-600",
  green: "bg-green-600",
  yellow: "bg-yellow-600",
  blue: "bg-blue-600",
};
/** Màu ghế theo số người (giống lúc bắt đầu ván). */
const COLORS = {
  2: ["red", "yellow"],
  3: ["red", "green", "yellow"],
  4: ["red", "green", "yellow", "blue"],
} as const;

/** Phòng chờ: mã phòng, danh sách người theo thứ tự vào, Bắt đầu (chủ phòng), Rời phòng. */
@Component({
  selector: "ludo-online-room",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground">
      <h2 class="text-lg font-bold">Phòng chờ</h2>
      <div class="flex items-center gap-2">
        <span class="text-sm">Mã phòng</span>
        <strong class="text-xl tracking-widest">{{ room().roomId }}</strong>
        <button
          type="button"
          class="ml-auto h-9 rounded-md border px-3 text-xs"
          (click)="copy.emit()"
        >
          {{ copied() ? "Đã sao chép" : "Sao chép link" }}
        </button>
      </div>
      <ul class="flex flex-col gap-1.5 text-sm">
        @for (p of room().players; track $index) {
          <li class="flex items-center gap-2 rounded-md px-2 py-1">
            <span class="size-3.5 rounded-full" [class]="dot($index)"></span>
            <span class="min-w-0 flex-1 truncate">
              {{ p.name }}{{ $index === you() ? " (bạn)" : "" }}
              @if (p.host) {
                <span class="text-xs text-muted-foreground">· Chủ phòng</span>
              }
            </span>
            <span
              class="text-xs"
              [class]="p.connected ? 'text-green-600' : 'text-muted-foreground'"
            >
              {{ p.connected ? "online" : "mất kết nối" }}
            </span>
          </li>
        }
      </ul>
      @if (isHost()) {
        <button
          type="button"
          class="h-11 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 sm:h-9"
          [disabled]="room().players.length < 2"
          (click)="start.emit()"
        >
          Bắt đầu
        </button>
        @if (room().players.length < 2) {
          <p class="text-xs text-muted-foreground">Cần ít nhất 2 người để bắt đầu.</p>
        }
      } @else {
        <p class="text-sm text-muted-foreground" role="status">
          Đang chờ {{ hostName() }} bắt đầu ván…
        </p>
      }
      <button type="button" class="h-11 rounded-md border text-sm sm:h-9" (click)="leave.emit()">
        Rời phòng
      </button>
    </section>
  `,
})
export class OnlineRoomComponent {
  readonly room = input.required<RoomState>();
  /** Chỉ số của mình trong danh sách người. */
  readonly you = input.required<number>();
  readonly copied = input(false);
  readonly start = output<void>();
  readonly leave = output<void>();
  readonly copy = output<void>();

  dot(i: number) {
    const n = Math.min(Math.max(this.room().players.length, 2), 4) as 2 | 3 | 4;
    return DOT[COLORS[n][i] ?? "blue"];
  }

  isHost() {
    return this.room().players[this.you()]?.host ?? false;
  }
  hostName() {
    return this.room().players.find((p) => p.host)?.name ?? "chủ phòng";
  }
}
