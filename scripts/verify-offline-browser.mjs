import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.ACADEMY_URL ?? "http://localhost:3000";
const env = readFileSync(new URL("../.env", import.meta.url), "utf8");
const apiUrl =
  process.env.TEST_SUPABASE_URL ??
  /^VITE_SUPABASE_URL=(.*)$/m
    .exec(env)?.[1]
    .trim()
    .replace(/^["']|["']$/g, "");
const api = new URL(apiUrl);
const storageKey = `sb-${api.hostname.split(".")[0]}-auth-token`;
const first = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const paperId = "10000000-0000-4000-8000-000000000001";
const generatedId = "10000000-0000-4000-8000-000000000002";
const grammarId = "20000000-0000-4000-8000-000000000001";
const paper = {
  id: paperId,
  unit: 3,
  created_at: "2025-01-01T00:00:00Z",
  paper: {
    grade: 10,
    title: "Synchronized exam sample",
    unit: 3,
    durationMinutes: 60,
    totalMarks: 1,
    sections: [
      {
        id: "I",
        title: "Fill",
        type: "fill",
        marks: 1,
        instructions: "Complete these questions",
        items: [{ number: 1, sentence: "This paper was ready before I opened it." }],
      },
    ],
  },
};
const user = (id) => ({
  id,
  email: (id === first ? "learner" : "other") + "@example.test",
  aud: "authenticated",
  user_metadata: { full_name: id === first ? "First learner" : "Other learner" },
  app_metadata: {},
});
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sessionFor = (id, expired = false) => {
  const now = Math.floor(Date.now() / 1000);
  const exp = expired ? now - 10 : now + 3600;
  return {
    user: user(id),
    expires_at: exp,
    expires_in: exp - now,
    refresh_token: id,
    token_type: "bearer",
    access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, exp, role: "authenticated" })}.test`,
  };
};

let clock = 0;
let generatedGrammarTitle = "";
const cloud = new Map();
const receipts = new Map();
function record(uid, kind, recordId, data) {
  const row = { kind, record_id: recordId, data, revision: ++clock, deleted: data === null };
  if (!cloud.has(uid)) cloud.set(uid, new Map());
  cloud.get(uid).set(kind + "/" + recordId, row);
  return row;
}

record(first, "paper", paperId, paper);
record(first, "grammar", grammarId, {
  source: "fixture",
  title: "Synchronized grammar sample",
  instructions: "Choose the correct answer.",
  date: "2025-01-01",
  count: 1,
  items: [{ text: "The grammar fixture", translation: "မြန်မာ", answer: "Fixture" }],
});
for (let n = 0; n < 12; n++) record(first, "activity", `fixture:${n}`, { value: true });

const metrics = { pull: [], push: [], paperGets: 0, auth: 0, refresh: 0 };
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox"],
});
async function context() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const state = { offline: false, suspend: false, interruptPull: false, failPush: false };
  await ctx.route(
    (url) => url.origin === api.origin || (url.origin === base && url.pathname.startsWith("/api/")),
    async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (state.offline) return route.abort("internetdisconnected");
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,POST,OPTIONS",
        "content-type": "application/json",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const reply = (body, status = 200) =>
        route.fulfill({ status, headers, body: JSON.stringify(body) });
      const jwt = (await request.allHeaders())["authorization"]?.split(".")[1];
      const uid = jwt ? JSON.parse(Buffer.from(jwt, "base64url")).sub : undefined;
      if (process.env.DEBUG_OFFLINE_BROWSER && /\/(?:auth\/v1|rpc)/.test(path))
        console.log(request.method(), path, !!uid);
      if (path === "/auth/v1/user") {
        metrics.auth++;
        return uid ? reply(user(uid)) : reply({}, 401);
      }
      if (path === "/auth/v1/token") {
        metrics.refresh++;
        return reply(sessionFor(request.postDataJSON().refresh_token));
      }
      if (path === "/auth/v1/logout") return route.fulfill({ status: 204, headers });
      if (path.endsWith("/rpc/my_access"))
        return uid
          ? reply({ status: state.suspend ? "suspended" : "active", is_admin: false })
          : reply({}, 401);
      if (path.endsWith("/rpc/academy_learning_pull")) {
        const { p_user, p_cursor } = request.postDataJSON();
        assert.equal(p_user, uid);
        if (p_cursor > 0 && state.interruptPull) {
          state.interruptPull = false;
          return reply({ message: "fixture network failure" }, 503);
        }
        const page = [...(cloud.get(uid)?.values() ?? [])]
          .filter((row) => row.revision > p_cursor)
          .sort((a, b) => a.revision - b.revision)
          .slice(0, 12);
        metrics.pull.push({
          cursor: p_cursor,
          records: page.length,
          bytes: Buffer.byteLength(JSON.stringify(page)),
        });
        return reply(page);
      }
      if (path.endsWith("/rpc/academy_learning_push")) {
        const { p_user, p_operations } = request.postDataJSON();
        assert.equal(p_user, uid);
        metrics.push.push({
          operations: p_operations.length,
          bytes: Buffer.byteLength(request.postData()),
        });
        if (state.failPush) {
          state.failPush = false;
          return reply({ message: "retry this upload" }, 503);
        }
        return reply(
          p_operations.map(({ id, kind, recordId, data }) => {
            if (!receipts.has(id)) receipts.set(id, record(uid, kind, recordId, data));
            const row = receipts.get(id);
            return { id, kind, recordId, data: row.data, revision: row.revision };
          }),
        );
      }
      if (path === "/api/mock-exam" && request.method() === "POST") {
        assert.equal(uid, first);
        const full = {
          ...paper,
          id: generatedId,
          created_at: new Date().toISOString(),
          paper: { ...paper.paper, title: "New exam sample", unit: 2, units: [2] },
        };
        record(uid, "paper", generatedId, full);
        const withAnswer = structuredClone(full.paper);
        withAnswer.sections[0].items[0].answer = "private exam answer";
        return reply({ paper: withAnswer, paperId: generatedId, createdAt: full.created_at });
      }
      if (path === "/api/grammar-exercises" && request.method() === "POST") {
        assert.equal(uid, first);
        generatedGrammarTitle = request.postDataJSON().title;
        return reply({
          items: [
            {
              text: "New generated practice question",
              translation: "မြန်မာစမ်းသပ်ချက်",
              answer: "Fixture",
            },
          ],
        });
      }
      if (path === "/api/mock-exam" && request.method() === "GET") {
        metrics.paperGets++;
        return reply({}, 404);
      }
      if (path === "/rest/v1/rpc/exam_quota" || path === "/rest/v1/rpc/tutor_quota")
        return reply({ role: "student", limit: 2, used: 0 });
      return path.startsWith("/api/") ? reply({}, 404) : reply([]);
    },
  );
  return { ctx, state };
}
async function seed(page, uid, expired = false) {
  await page.goto(base + "/offline-shell.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [storageKey, sessionFor(uid, expired)],
  );
}
async function waitForPrepared(page) {
  await page.getByRole("button", { name: "Account", exact: true }).click({ timeout: 16000 });
  await page.getByText("Ready for offline learning", { exact: true }).waitFor({ timeout: 120000 });
  await page.keyboard.press("Escape");
}
async function network(fixture, online) {
  fixture.state.offline = !online;
  await fixture.ctx.setOffline(!online);
}

try {
  const deviceA = await context();
  deviceA.state.interruptPull = true;
  let page = await deviceA.ctx.newPage();
  if (process.env.DEBUG_OFFLINE_BROWSER) {
    page.on("pageerror", (error) => console.error(error.message));
    page.on("console", (entry) => {
      if (entry.type() === "error") console.error(entry.text().slice(0, 500));
    });
  }
  await seed(page, first);
  await page.goto(base + "/progress");
  await waitForPrepared(page);
  assert(
    metrics.pull.some((row) => row.cursor > 0),
    "Initial synchronization must resume with the saved cursor",
  );
  await page.goto(base + "/mock-exam/2");
  await page.getByRole("heading", { name: "New exam sample" }).waitFor();
  await page.goto(base + "/practice/1/grammar");
  await page
    .getByRole("button", { name: /Generate 10 exercises/ })
    .first()
    .click();
  await page.getByText(/New generated practice question/).waitFor();
  await waitForPrepared(page);
  const audio = await page.evaluate(async () => {
    const path = "/audio/unit3.mp3";
    const options = { headers: { Range: "bytes=0-49" } };
    const response = await fetch(path, options);
    return { status: response.status, bytes: (await response.arrayBuffer()).byteLength };
  });
  assert.deepEqual(audio, { status: 206, bytes: 50 });
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [storageKey, sessionFor(first, true)],
  );
  await page.close();

  await network(deviceA, false);
  page = await deviceA.ctx.newPage();
  await page.goto(base + "/progress");
  await page.getByRole("button", { name: "My Exam Papers" }).click();
  await page.getByRole("searchbox", { name: "Search exam papers" }).fill("Synchronized exam");
  await page.getByRole("combobox", { name: "Filter by grade" }).selectOption("10");
  await page.getByRole("link", { name: "Open paper: Synchronized exam sample" }).click();
  await page.getByText("This paper was ready before I opened it.", { exact: false }).waitFor();
  assert(await page.getByRole("button", { name: /View Answer Key/ }).isDisabled());
  assert.equal(metrics.paperGets, 0);
  await page.goto(base + "/progress");
  await page.getByRole("button", { name: /My AI Grammar Lessons/ }).click();
  await page.getByRole("button", { name: /Synchronized grammar sample/ }).click();
  await page.getByText(/The grammar fixture/).waitFor();

  await page.getByRole("button", { name: "Back to saved lessons" }).click();
  await page
    .getByRole("button", {
      name: new RegExp(generatedGrammarTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    })
    .first()
    .click();
  await page.getByText(/New generated practice question/).waitFor();
  await page.goto(base + "/mock-exam/2?paperId=" + generatedId);
  await page.getByRole("heading", { name: "New exam sample" }).waitFor();
  assert.equal(metrics.paperGets, 0);
  const cachedAudio = await page.evaluate(async () => {
    const response = await fetch("/audio/unit3.mp3", { headers: { Range: "bytes=50-99" } });
    return { status: response.status, bytes: (await response.arrayBuffer()).byteLength };
  });
  assert.deepEqual(cachedAudio, { status: 206, bytes: 50 });

  for (const [path, heading] of [
    ["/", "Learn English with Sayar Owl"],
    ["/practice/3/grammar", "Subject & Predicate"],
    ["/grade-11/10/reading", "Sleep Deprivation"],
    ["/grade-12?skill=reading&unit=3&area=units", "Diet and Nutrition"],
  ]) {
    await page.goto(base + path);
    await page
      .getByRole("heading", { name: new RegExp(heading, "i") })
      .first()
      .waitFor();
  }

  for (const skill of ["reading", "vocabulary", "grammar", "listening", "speaking", "writing"]) {
    for (const path of [
      "/practice/5/" + skill,
      "/grade-11/7/" + skill,
      "/grade-12?unit=3&area=units&skill=" + skill,
    ]) {
      await page.goto(base + path);
      await page.getByRole("button", { name: "Account", exact: true }).waitFor();
      assert.equal(await page.getByText("This page didn't load").count(), 0, path);
      assert.equal(await page.getByText("Page not found", { exact: true }).count(), 0, path);
    }
  }
  await page.goto(base + "/practice/3/grammar");
  const reveal = page.getByRole("button", { name: "Reveal Answer" }).first();
  await reveal.click();
  await page.getByRole("button", { name: "Hide Answer" }).first().waitFor();
  const mark = page.getByRole("button", { name: "Mark as complete" });
  await mark.click();
  await page.getByRole("heading", { name: "Grammar complete" }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Grammar complete" }).waitFor();
  deviceA.state.failPush = true;
  await network(deviceA, true);
  await waitForPrepared(page);
  assert(metrics.push.length >= 2, "Failed push must retry from the durable queue");
  assert(
    [...cloud.get(first).values()].some((row) => row.kind === "completion" && row.data.unit === 3),
  );

  const deviceB = await context();
  const restored = await deviceB.ctx.newPage();
  await seed(restored, first, true);
  await restored.goto(base + "/progress");
  await waitForPrepared(restored);
  await restored.getByText("Grade 10 · Unit 3", { exact: true }).waitFor();
  assert(metrics.refresh > 0, "An expired SDK session must refresh online on the second profile");

  const switcher = await deviceA.ctx.newPage();
  await switcher.goto(base + "/offline-shell.html");
  await switcher.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [storageKey, sessionFor(other)],
  );
  await switcher.goto(base + "/progress");
  await waitForPrepared(switcher);
  await switcher.getByRole("button", { name: "My Exam Papers" }).click();
  await switcher.getByText("Papers you generate in Exam Builder will appear here.").waitFor();
  assert.equal(await switcher.getByText("Synchronized exam sample").count(), 0);
  await network(deviceA, false);
  await switcher.getByRole("button", { name: "Account", exact: true }).click();
  await switcher.getByRole("button", { name: "Sign Out" }).click();
  await switcher.getByRole("button", { name: "Login", exact: true }).waitFor();
  await switcher.reload();
  await switcher.getByRole("button", { name: "Login", exact: true }).waitFor();

  await restored.evaluate(async () => {
    await new Promise((resolve, reject) => {
      const opening = indexedDB.open("saya-academy-learning");
      opening.onerror = reject;
      opening.onsuccess = () => {
        const transaction = opening.result.transaction("accounts", "readwrite");
        const store = transaction.objectStore("accounts");
        const lookup = store.get("active");
        lookup.onsuccess = () => {
          const active = lookup.result;
          active.grant.verifiedAt -= 8 * 86400000;
          store.put(active);
        };
        transaction.oncomplete = () => {
          opening.result.close();
          resolve();
        };
        transaction.onabort = reject;
      };
    });
  });
  await network(deviceB, false);
  await restored.reload();
  await restored.getByRole("button", { name: "Login", exact: true }).waitFor();
  await network(deviceB, true);
  await waitForPrepared(restored);

  deviceB.state.suspend = true;
  await restored.reload();
  await restored.getByText("Your account is suspended.", { exact: false }).waitFor();
  await network(deviceB, false);
  await restored.reload();
  await restored.getByRole("button", { name: "Login", exact: true }).waitFor();
  console.log(JSON.stringify(metrics));
} finally {
  await browser.close();
}
