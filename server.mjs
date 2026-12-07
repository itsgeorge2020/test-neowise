import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const ALLOWED_TOPICS = new Set(["delivery", "pricing", "other"]);

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function handleTriage(request, response) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);

  let payload;
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return json(response, 400, { status: "invalid_input" });
  }

  if (!payload || typeof payload.text !== "string" || payload.text.trim() === "") {
    return json(response, 400, { status: "invalid_input" });
  }

  try {
    const rawOutput = await classify(payload.text, {
      signal: AbortSignal.timeout(300),
    });

    const parsed = JSON.parse(rawOutput);

    const isValidTopic = typeof parsed?.topic === "string" && ALLOWED_TOPICS.has(parsed.topic);
    const isValidDraft = typeof parsed?.draft === "string" && parsed.draft.trim() !== "";

    if (!isValidTopic || !isValidDraft) {
      return json(response, 200, { status: "manual_review", topic: null, draft: null });
    }

    return json(response, 200, {
      status: "ready",
      topic: parsed.topic,
      draft: parsed.draft,
    });
  } catch {
    return json(response, 200, { status: "manual_review", topic: null, draft: null });
  }
}

export const server = createServer(async (request, response) => {
  if (request.method === "GET" && request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
    return;
  }
  if (request.method !== "POST" || request.url !== "/api/triage") {
    return json(response, 404, { status: "not_found" });
  }
  try {
    await handleTriage(request, response);
  } catch {
    json(response, 500, { status: "server_error" });
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  server.listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
