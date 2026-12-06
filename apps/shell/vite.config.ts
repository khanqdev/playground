import { federation } from "@module-federation/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  envDir: "../..",
  plugins: [
    react(),
    tailwindcss(),
    federation({
      name: "shell",
      // Không khai báo remote cố định: shell đọc manifest.json lúc chạy rồi registerRemotes().
      remotes: {},
      dts: false,
      shared: {
        react: { singleton: true },
        "react-dom": { singleton: true },
      },
    }),
  ],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: "esnext" },
});
