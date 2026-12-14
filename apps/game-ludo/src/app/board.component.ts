import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  output,
  viewChild,
  DestroyRef,
} from "@angular/core";
import { LudoScene, type Pick } from "../scene/scene";

/** Giữ <canvas> và vòng đời của LudoScene. WebGL không tạo được thì phát `failed`. */
@Component({
  selector: "ludo-board",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "absolute inset-0 block" },
  template: `<canvas
    #cv
    class="block size-full touch-none"
    aria-label="Bàn cờ cá ngựa 3D"
  ></canvas>`,
})
export class BoardComponent {
  readonly ready = output<LudoScene>();
  readonly picked = output<Pick>();
  readonly frame = output<void>();
  readonly failed = output<void>();
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>("cv");

  constructor() {
    let scene: LudoScene | null = null;
    inject(DestroyRef).onDestroy(() => scene?.dispose());
    afterNextRender(() => {
      try {
        scene = new LudoScene(this.canvas().nativeElement, {
          onPick: (p) => this.picked.emit(p),
          onFirstFrame: () => this.frame.emit(),
          onContextLost: () => this.failed.emit(),
        });
      } catch (e) {
        console.warn("[ludo] không tạo được WebGL", e);
        this.failed.emit();
        return;
      }
      this.ready.emit(scene);
    });
  }
}
