// Sảnh: tạo phòng (chọn thời gian, màu) hoặc vào phòng bằng mã.
import {
  ROOM_ID_ALPHABET,
  ROOM_ID_LENGTH,
  type ColorChoice,
  type TimeControl,
} from "@playground/chess-protocol";
import { Button } from "@playground/ui";
import { Input } from "@playground/ui/components/input";
import { useState } from "react";
import { ColorDot, Icon, RadioGroup } from "./ui";

const TIMES: { value: TimeControl; label: string; sub: string }[] = [
  { value: "3+2", label: "3+2", sub: "Chớp" },
  { value: "5+0", label: "5+0", sub: "Chớp" },
  { value: "10+0", label: "10+0", sub: "Nhanh" },
  { value: "15+10", label: "15+10", sub: "Nhanh" },
];

const COLORS: { value: ColorChoice; label: React.ReactNode }[] = [
  {
    value: "w",
    label: (
      <span className="flex items-center gap-1.5">
        <ColorDot color="w" />
        Trắng
      </span>
    ),
  },
  { value: "random", label: "Ngẫu nhiên" },
  {
    value: "b",
    label: (
      <span className="flex items-center gap-1.5">
        <ColorDot color="b" />
        Đen
      </span>
    ),
  },
];

export function Lobby({
  timeControl,
  color,
  creating,
  showLogin,
  onTime,
  onColor,
  onCreate,
  onJoin,
  onLogin,
}: {
  timeControl: TimeControl;
  color: ColorChoice;
  creating: boolean;
  showLogin: boolean;
  onTime(t: TimeControl): void;
  onColor(c: ColorChoice): void;
  onCreate(): void;
  onJoin(code: string): void;
  onLogin(): void;
}) {
  const [code, setCode] = useState("");
  const full = code.length === ROOM_ID_LENGTH;
  return (
    <>
      <section className="rounded-lg border p-3" aria-labelledby="chess-create">
        <h3 id="chess-create" className="mb-2 font-semibold">
          Tạo phòng mới
        </h3>
        <p className="mb-1 text-xs font-medium text-muted-foreground">
          Thời gian (phút + giây mỗi nước)
        </p>
        <RadioGroup
          label="Thời gian"
          value={timeControl}
          options={TIMES}
          onChange={onTime}
          disabled={creating}
          className="mb-3"
        />
        <p className="mb-1 text-xs font-medium text-muted-foreground">Bạn cầm quân</p>
        <RadioGroup
          label="Màu quân"
          value={color}
          options={COLORS}
          onChange={onColor}
          disabled={creating}
          className="mb-3"
        />
        <Button
          className="h-11 w-full sm:h-9"
          onClick={onCreate}
          disabled={creating}
          aria-busy={creating}
        >
          {creating ? (
            <>
              <Icon name="spin" />
              Đang tạo phòng...
            </>
          ) : (
            "Tạo phòng"
          )}
        </Button>
      </section>
      <section className="rounded-lg border p-3" aria-labelledby="chess-join">
        <h3 id="chess-join" className="mb-2 font-semibold">
          Vào phòng bằng mã
        </h3>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (full) onJoin(code);
          }}
        >
          <Input
            className="h-11 font-mono tracking-[0.25em] uppercase sm:h-9 sm:tracking-[0.3em]"
            placeholder="VD: K7P2QX"
            aria-label="Mã phòng"
            maxLength={ROOM_ID_LENGTH}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(e) =>
              setCode(
                [...e.target.value.toUpperCase()]
                  .filter((c) => ROOM_ID_ALPHABET.includes(c))
                  .join("")
                  .slice(0, ROOM_ID_LENGTH),
              )
            }
          />
          <Button type="submit" variant="outline" className="h-11 sm:h-9" disabled={!full}>
            Vào
          </Button>
        </form>
        <p className="mt-1 text-xs text-muted-foreground">
          Mã gồm 6 ký tự. Hoặc mở thẳng link mời bạn bè gửi.
        </p>
      </section>
      {showLogin && (
        <LoginHint onLogin={onLogin} text="Bạn đang chơi khách. Đăng nhập để lưu số ván thắng." />
      )}
    </>
  );
}

export function LoginHint({ text, onLogin }: { text: string; onLogin(): void }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm">
      <p className="text-muted-foreground">{text}</p>
      <Button variant="outline" className="h-11 w-full sm:h-9" onClick={onLogin}>
        Đăng nhập
      </Button>
    </div>
  );
}
