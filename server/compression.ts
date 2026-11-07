import compression from "compression";

export const staticCompression = compression({
  threshold: 1024,
  level: 6,
});
