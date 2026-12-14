import { createComponent, type ApplicationRef } from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import type { GameModule } from "@playground/sdk";
import { LudoComponent } from "./app/ludo.component";
import { GAME_CTX } from "./app/tokens";
import "./styles.css";

interface Entry {
  app?: ApplicationRef;
  dead: boolean;
}
const entries = new WeakMap<HTMLElement, Entry>();

// Không dùng zone.js (mặc định của Angular 22) để không vá API trình duyệt dùng chung với shell React.
const game: GameModule = {
  mount(el, ctx) {
    const entry: Entry = { dead: false };
    entries.set(el, entry);
    void createApplication({ providers: [{ provide: GAME_CTX, useValue: ctx }] }).then((app) => {
      // unmount có thể được gọi trong lúc createApplication còn chạy.
      if (entry.dead) return app.destroy();
      entry.app = app;
      const ref = createComponent(LudoComponent, {
        environmentInjector: app.injector,
        hostElement: el,
      });
      app.attachView(ref.hostView);
    });
  },
  unmount(el) {
    const entry = entries.get(el);
    if (entry) {
      entry.dead = true;
      entry.app?.destroy();
    }
    entries.delete(el);
  },
};

export default game;
