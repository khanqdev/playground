import { federation } from "@module-federation/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const port = 5180;

export default defineConfig(({ command }) => ({
  // Remote được nạp từ origin của shell, nên asset phải có URL tuyệt đối (dev) hoặc tương đối với remoteEntry (build).
  base: command === "serve" ? `http://localhost:${port}/` : "./",
  plugins: [
    react(),
    tailwindcss(),
    federation({
      name: "pikachu",
      filename: "remoteEntry.js",
      dts: false, // type dùng chung nằm trong @playground/sdk
      exposes: { "./game": "./src/game.tsx" },
      shared: {
        react: { singleton: true },
        "react-dom": { singleton: true },
      },
    }),
  ],
  server: { port, strictPort: true, origin: `http://localhost:${port}`, cors: true },
  preview: { port, strictPort: true, cors: true },
  build: { target: "esnext", assetsInlineLimit: 8192 }, // nhúng 36 ảnh thú vào chunk, khỏi phụ thuộc URL asset khi chạy trong shell
}));
