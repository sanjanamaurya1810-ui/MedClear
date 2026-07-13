import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import decodeHandler from "./api/decode";
import translateHandler from "./api/translate";
import healthHandler from "./api/health";

dotenv.config();

const app = express();
const PORT = 3000;

// Body parsing with size limit for base64 image uploads (up to 12MB)
app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ limit: "12mb", extended: true }));

// Register API routes by forwarding requests directly to the Vercel-compatible serverless handlers
app.get("/api/health", (req, res) => {
  healthHandler(req, res);
});

app.post("/api/decode", async (req, res) => {
  await decodeHandler(req, res);
});

app.post("/api/translate", async (req, res) => {
  await translateHandler(req, res);
});

// Vite/Static asset integration
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

// Prevent unhandled errors or rejections from crashing the server
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception thrown:", error);
});
