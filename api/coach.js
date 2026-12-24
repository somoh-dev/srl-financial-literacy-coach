/*
  Server-side proxy for the AI coach, so the Gemini API key never reaches the
  browser. When hosted, this file runs as a serverless function at /api/coach.
  During `npm run dev`, vite.config.js serves the same handler locally.

    GET  /api/coach  ->  { enabled, model }  (is a key set on the server?)
    POST /api/coach  ->  forwards { systemInstruction, contents, generationConfig }
                         to Gemini and returns Gemini's status code and JSON as is,
                         so the app can still read candidates, usageMetadata and
                         retry info from errors.

  The key comes from GEMINI_API_KEY and the model from GEMINI_MODEL. Never use
  a VITE_ prefix for them, because Vite puts VITE_ variables in the browser bundle.
*/

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

// Only these fields are sent on to Gemini, everything else in the body is ignored
const ALLOWED_FIELDS = ["systemInstruction", "contents", "generationConfig"];

const MAX_BODY_BYTES = 200 * 1024; // the coach's requests are far smaller than this
const UPSTREAM_TIMEOUT_MS = 25000; // a bit shorter than the app's own 30 s timeout

// Reads the key and model from an env object (process.env when hosted, loadEnv() in Vite)
function readConfig(env) {
  return {
    apiKey: (env.GEMINI_API_KEY ?? "").trim(),
    model: (env.GEMINI_MODEL ?? "").trim() || DEFAULT_MODEL,
  };
}

// Sends a JSON reply. Uses plain Node methods so it works both as a serverless function and in Vite
function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

// Errors use the same shape as Gemini's own errors, so the app reads them the same way
function sendError(res, status, message) {
  sendJson(res, status, { error: { code: status, message } });
}

/*
  Reads the request body as JSON. A serverless host has usually parsed it already
  (req.body), the Vite dev server has not, so then the raw stream is read.
*/
async function readJsonBody(req) {
  let body;
  try {
    body = req.body;
  } catch {
    // Some hosts throw here if the body is not valid JSON
    return null;
  }

  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return null;
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString("utf8");
  }

  if (typeof body === "string" || Buffer.isBuffer(body)) {
    const text = body.toString();
    if (text.length > MAX_BODY_BYTES) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  return body && typeof body === "object" ? body : null;
}

// Handles one request. env is passed in so the Vite dev server can use values from .env
export async function handleCoachRequest(req, res, env = process.env) {
  const { apiKey, model } = readConfig(env);

  if (req.method === "GET") {
    sendJson(res, 200, { enabled: apiKey.length > 0, model });
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    sendError(res, 405, "Method not allowed");
    return;
  }

  if (!apiKey) {
    sendError(res, 501, "GEMINI_API_KEY is not set on the server");
    return;
  }

  const body = await readJsonBody(req);
  if (!body || !Array.isArray(body.contents)) {
    sendError(res, 400, "Request body must be JSON with a contents array");
    return;
  }

  // Copy only the allowed fields, so the proxy can't be used for other Gemini features
  const geminiBody = {};
  for (const field of ALLOWED_FIELDS) {
    if (body[field] !== undefined) geminiBody[field] = body[field];
  }

  let upstream;
  try {
    upstream = await fetch(`${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(geminiBody),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    sendError(res, timedOut ? 504 : 502, timedOut ? "Gemini did not answer in time" : "Could not reach Gemini");
    return;
  }

  // Pass Gemini's status and JSON straight through (candidates, usageMetadata, error details)
  const text = await upstream.text();
  try {
    sendJson(res, upstream.status, JSON.parse(text));
  } catch {
    sendError(res, 502, `Gemini returned a non-JSON response (HTTP ${upstream.status})`);
  }
}

// Serverless entry point: called for every request to /api/coach
export default function handler(req, res) {
  return handleCoachRequest(req, res, process.env);
}
