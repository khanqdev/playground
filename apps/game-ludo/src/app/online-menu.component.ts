import { ChangeDetectionStrategy, Component, input, output, signal } from "@angular/core";

const ERRORS: Record<string, string> = {
  "not-found": "Không tìm thấy phòng. Kiểm tra lại mã phòng.",
  full: "Phòng đã đủ 4 người.",
  started: "Ván đã bắt đầu, không vào thêm được.",
  "bad-token": "Chỗ của bạn trong phòng không còn nữa.",
  replaced: "Máy đã chơi thay bạn, không lấy lại được ghế.",
  "bad-message": "Có lỗi kết nối. Thử lại.",
  offline: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
};

/** Chơi online: nhập tên (khách), tạo phòng hoặc vào phòng bằng mã. */
@Component({
  selector: "ludo-online-menu",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground">
      <h2 class="text-lg font-bold">Chơi online</h2>
      @if (loggedInName()) {
        <p class="text-sm">
          Tên của bạn: <strong>{{ loggedInName() }}</strong>
        </p>
      } @else {
        <label class="flex flex-col gap-1 text-sm font-medium">
          Tên của bạn
          <input
            class="h-11 rounded-md border bg-background px-3 font-normal sm:h-9"
            maxlength="16"
            autocomplete="nickname"
            [placeholder]="guestName()"
            [value]="name()"
            (input)="name.set($any($event.target).value)"
          />
        </label>
      }
      @if (error()) {
        <p class="text-sm text-destructive" role="alert">{{ message() }}</p>
      }
      <button
        type="button"
        class="h-11 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50 sm:h-9"
        [disabled]="busy()"
        (click)="create.emit(finalName())"
      >
        {{ busy() ? "Đang kết nối…" : "Tạo phòng" }}
      </button>
      <label class="flex flex-col gap-1 text-sm font-medium">
        Mã phòng
        <input
          class="h-11 rounded-md border bg-background px-3 font-normal tracking-widest uppercase sm:h-9"
          maxlength="6"
          autocapitalize="characters"
          placeholder="ABC234"
          [value]="code()"
          (input)="code.set($any($event.target).value)"
        />
      </label>
      <button
        type="button"
        class="h-11 rounded-md border text-sm disabled:opacity-50 sm:h-9"
        [disabled]="busy() || !code().trim()"
        (click)="join.emit({ code: code(), name: finalName() })"
      >
        Vào phòng
      </button>
      <button type="button" class="h-11 rounded-md border text-sm sm:h-9" (click)="back.emit()">
        Quay lại
      </button>
    </section>
  `,
})
export class OnlineMenuComponent {
  /** Tên lấy từ email (đã đăng nhập); null với khách. */
  readonly loggedInName = input<string | null>(null);
  readonly guestName = input.required<string>();
  readonly initialName = input("");
  readonly initialCode = input("");
  readonly error = input<string | null>(null);
  readonly busy = input(false);
  readonly create = output<string>();
  readonly join = output<{ code: string; name: string }>();
  readonly back = output<void>();

  readonly name = signal("");
  readonly code = signal("");

  constructor() {
    queueMicrotask(() => {
      this.name.set(this.initialName());
      this.code.set(this.initialCode());
    });
  }

  message() {
    return ERRORS[this.error() ?? ""] ?? "Có lỗi, thử lại.";
  }
  /** Khách để trống thì dùng tên "Khách 1234" đã hiện ở ô nhập. */
  finalName() {
    return this.loggedInName() ?? (this.name().trim() || this.guestName());
  }
}
