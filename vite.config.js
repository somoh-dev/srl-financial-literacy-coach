import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { handleCoachRequest } from "./api/coach.js";

/*
  Serves /api/coach during `npm run dev` and `npm run preview`, using the same
  handler as the serverless function. The key comes from .env / .env.local and
  stays on the dev server, it is never put in the browser bundle.
*/
function localCoachApi(env) {
  const serveCoach = (server) => {
    server.middlewares.use("/api/coach", (req, res) => {
      handleCoachRequest(req, res, env).catch((error) => {
        console.error("[api/coach]", error);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
        }
        res.end(JSON.stringify({ error: { code: 500, message: "Local coach API failed" } }));
      });
    });
  };
  return {
    name: "local-coach-api",
    configureServer: serveCoach,
    configurePreviewServer: serveCoach,
  };
}

export default defineConfig(({ mode }) => {
  // "" loads every variable, not only VITE_ ones. They are only used here on the server
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss(), localCoachApi(env)],
  };
});
