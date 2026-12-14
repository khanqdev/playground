import angular from "@analogjs/vite-plugin-angular";
import { federation } from "@module-federation/vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const port = 5179;

export default defineConfig(({ command }) => ({
  // Remote được nạp từ origin của shell, nên asset phải có URL tuyệt đối (dev) hoặc tương đối với remoteEntry (build).
  base: command === "serve" ? `http://localhost:${port}/` : "./",
  plugins: [
    ...(process.env.VITEST
      ? []
      : [angular({ tsconfig: fileURLToPath(new URL("./tsconfig.json", import.meta.url)) })]),
    tailwindcss(),
    federation({
      name: "ludo",
      filename: "remoteEntry.js",
      dts: false, // type dùng chung nằm trong @playground/sdk
      exposes: { "./game": "./src/game.ts" },
      // Không khai báo shared: Angular và three đóng gói luôn trong remote (shell là React).
    }),
  ],
  server: { port, strictPort: true, origin: `http://localhost:${port}`, cors: true },
  preview: { port, strictPort: true, cors: true },
  build: { target: "esnext" },
  test: { include: ["src/**/*.test.ts"] },
}));
