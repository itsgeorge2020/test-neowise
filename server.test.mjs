import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { server } from "./server.mjs";

let baseUrl;

before(async () => {
    await new Promise((resolve) => {
        server.listen(0, "127.0.0.1", () => {
            const { port } = server.address();
            baseUrl = `http://127.0.0.1:${port}`;
            resolve();
        });
    });
});

after(() => {
    server.close();
});

async function postTriage(body, isRaw = false) {
    const response = await fetch(`${baseUrl}/api/triage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: isRaw ? body : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
}

describe("POST /api/triage", () => {
    it("возвращает 200 и ready для корректной заявки", async () => {
        const res = await postTriage({ text: "Когда приедет доставка?" });
        assert.equal(res.status, 200);
        assert.equal(res.data.status, "ready");
        assert.equal(res.data.topic, "delivery");
        assert.ok(res.data.draft.length > 0);
    });

    it("возвращает 400 invalid_input при пустом тексте или битом JSON", async () => {
        const emptyRes = await postTriage({ text: "   " });
        assert.equal(emptyRes.status, 400);
        assert.deepEqual(emptyRes.data, { status: "invalid_input" });

        const badJsonRes = await postTriage("{broken json", true);
        assert.equal(badJsonRes.status, 400);
        assert.deepEqual(badJsonRes.data, { status: "invalid_input" });
    });

    it("возвращает 200 manual_review при таймауте модели (>300 мс)", async () => {
        const res = await postTriage({ text: "Заявка [timeout]" });
        assert.equal(res.status, 200);
        assert.deepEqual(res.data, { status: "manual_review", topic: null, draft: null });
    });

    it("возвращает 200 manual_review при ошибке модели, битом JSON, неверной теме и пустом черновике", async () => {
        const failureCases = [
            "Тест [error]",
            "Тест [bad-json]",
            "Тест [bad-topic]",
            "Тест [empty-draft]",
        ];

        for (const text of failureCases) {
            const res = await postTriage({ text });
            assert.equal(res.status, 200);
            assert.deepEqual(res.data, { status: "manual_review", topic: null, draft: null });
        }
    });
});
