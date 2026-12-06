import type { GameModule } from "@playground/sdk";
import { createRoot, type Root } from "react-dom/client";
import { TicTacToe } from "./TicTacToe";
import "./styles.css";

const roots = new WeakMap<HTMLElement, Root>();

const game: GameModule = {
  mount(el, ctx) {
    const root = createRoot(el);
    roots.set(el, root);
    root.render(<TicTacToe ctx={ctx} />);
  },
  unmount(el) {
    roots.get(el)?.unmount();
    roots.delete(el);
  },
};

export default game;
