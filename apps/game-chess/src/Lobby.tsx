// Sảnh: chọn chế độ; online: tạo phòng (chọn thời gian, màu) hoặc vào phòng bằng mã; với máy: chọn mức và màu.
import {
  ROOM_ID_ALPHABET,
  ROOM_ID_LENGTH,
  type ColorChoice,
  type TimeControl,
} from "@playground/chess-protocol";
import { Button } from "@playground/ui";
import { Input } from "@playground/ui/components/input";
import { useState } from "react";
import { LEVEL_LABEL, LEVELS, type Level } from "./ai/protocol";
import type { AiGame } from "./ai/store";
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

const MODES: { value: "online" | "ai"; label: string }[] = [
  { value: "online", label: "Chơi online" },
  { value: "ai", label: "Chơi với máy" },
];

const LEVEL_SUB: Record<Level, string> = {
  easy: "Mới học, hay sơ hở",
  medium: "Chơi chắc, ít sơ hở",
  hard: "Tính sâu, khó thắng",
};
const LEVEL_OPTIONS = LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l], sub: LEVEL_SUB[l] }));

export function Lobby({
  mode,
  aiLevel,
  aiColor,
  aiSaved,
  onMode,
  onAiLevel,
  onAiColor,
  onAiStart,
  onAiResume,
  onAiDiscard,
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
  mode: "online" | "ai";
  aiLevel: Level;
  aiColor: ColorChoice;
  aiSaved: AiGame | null;
  onMode(m: "online" | "ai"): void;
  onAiLevel(l: Level): void;
  onAiColor(c: ColorChoice): void;
  onAiStart(): void;
  onAiResume(): void;
  onAiDiscard(): void;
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
  const modes = <RadioGroup label="Chế độ" value={mode} options={MODES} onChange={onMode} />;
  if (mode === "ai")
    return (
      <>
        {modes}
        {aiSaved && (
          <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-brand-50 p-3 sm:flex-row sm:items-center sm:gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-brand-700">Ván đang dở</h3>
              <p className="text-sm text-muted-foreground">
                {LEVEL_LABEL[aiSaved.level]} · Bạn cầm {aiSaved.you === "w" ? "Trắng" : "Đen"} ·{" "}
                {Math.ceil(aiSaved.moves.length / 2)} nước
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button className="h-11 sm:h-9" onClick={onAiResume}>
                Tiếp tục
              </Button>
              <Button variant="ghost" className="h-11 sm:h-9" onClick={onAiDiscard}>
                Bỏ ván
              </Button>
            </div>
          </div>
        )}
        <section className="rounded-lg border p-3 bg-white" aria-labelledby="chess-ai">
          <h3 id="chess-ai" className="mb-2 font-semibold">
            Chơi với máy
          </h3>
          <p className="mb-1 text-xs font-medium text-muted-foreground">Mức độ</p>
          <RadioGroup
            label="Mức độ"
            value={aiLevel}
            options={LEVEL_OPTIONS}
            onChange={onAiLevel}
            className="mb-3"
          />
          <p className="mb-1 text-xs font-medium text-muted-foreground">Bạn cầm quân</p>
          <RadioGroup
            label="Màu quân"
            value={aiColor}
            options={COLORS}
            onChange={onAiColor}
            className="mb-3"
          />
          <Button className="h-11 w-full sm:h-9" onClick={onAiStart}>
            Bắt đầu
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">
            Chỉ thắng ở mức Khó, không đi lại và không dùng gợi ý mới được tính điểm.
          </p>
        </section>
        {showLogin && <LoginHint onLogin={onLogin} text="Đăng nhập để lưu số ván thắng." />}
      </>
    );
  return (
    <>
      {modes}
      <section className="rounded-lg border p-3 bg-white" aria-labelledby="chess-create">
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
      <section className="rounded-lg border p-3 bg-white" aria-labelledby="chess-join">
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
