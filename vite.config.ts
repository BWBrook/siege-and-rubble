import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The build is one self-contained dist/index.html, so it can be opened by
// double-clicking it, or hosted anywhere, with no server or other files.
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  build: { chunkSizeWarningLimit: 6000 },
});
