import { ChangeDetectionStrategy, Component, output, signal } from "@angular/core";
import { COLOR_LABEL, type Color } from "@playground/ludo-engine";
import type { Seat, SeatKind } from "@playground/ludo-engine";
import { loadPrefs, savePrefs } from "../engine/store";

const SEAT_COLORS: Record<2 | 3 | 4, Color[]> = {
  2: ["red", "yellow"],
  3: ["red", "green", "yellow"],
  4: ["red", "green", "yellow", "blue"],
};
const DOT: Record<Color, string> = {
  red: "bg-red-600",
  green: "bg-green-600",
  yellow: "bg-yellow-600",
  blue: "bg-blue-600",
};
const KINDS: { value: SeatKind; label: string }[] = [
  { value: "human", label: "Người" },
  { value: "easy", label: "Máy (Dễ)" },
  { value: "medium", label: "Máy (Vừa)" },
];

@Component({
  selector: "ludo-lobby",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./lobby.component.html",
})
export class LobbyComponent {
  readonly start = output<Seat[]>();
  readonly rules = output<void>();
  readonly online = output<void>();
  readonly leave = output<void>();
  readonly kinds = KINDS;
  readonly counts = [2, 3, 4] as const;
  readonly dot = DOT;
  readonly label = COLOR_LABEL;
  private prefs = loadPrefs();
  readonly count = signal<2 | 3 | 4>(this.prefs.seats);
  readonly seatKinds = signal<SeatKind[]>(this.prefs.kinds);

  colors() {
    return SEAT_COLORS[this.count()];
  }
  setKind(i: number, value: string) {
    this.seatKinds.update((k) => k.map((x, j) => (j === i ? (value as SeatKind) : x)));
  }
  go() {
    const colors = this.colors();
    const kinds = this.seatKinds();
    savePrefs({ seats: this.count(), kinds });
    this.start.emit(colors.map((color, i) => ({ color, kind: kinds[i] })));
  }
}
