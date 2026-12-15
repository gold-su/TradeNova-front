import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  advanceDemoVisibleCount,
  calculateDemoCloseChange,
  DEMO_CANDLES,
  DEMO_INITIAL_VISIBLE_COUNT,
} from "../src/lib/demo/demoCase.ts";

test("demo uses deterministic fictional candles with a hidden future segment", () => {
  assert.ok(DEMO_CANDLES.length > DEMO_INITIAL_VISIBLE_COUNT);
  assert.equal(DEMO_CANDLES.slice(0, DEMO_INITIAL_VISIBLE_COUNT).length, DEMO_INITIAL_VISIBLE_COUNT);
  assert.ok(DEMO_CANDLES.every((candle) => (
    candle.l > 0
    && candle.l <= Math.min(candle.o, candle.c)
    && candle.h >= Math.max(candle.o, candle.c)
    && candle.v > 0
  )));
});

test("demo next progression is bounded by the fictional case", () => {
  assert.equal(advanceDemoVisibleCount(DEMO_INITIAL_VISIBLE_COUNT), DEMO_INITIAL_VISIBLE_COUNT + 3);
  assert.equal(advanceDemoVisibleCount(DEMO_CANDLES.length - 1), DEMO_CANDLES.length);
  assert.equal(advanceDemoVisibleCount(DEMO_CANDLES.length), DEMO_CANDLES.length);
});

test("demo close change uses decision close and final result close", () => {
  const result = calculateDemoCloseChange();
  const expected = (result.resultClose / result.decisionClose - 1) * 100;

  assert.equal(result.decisionClose, DEMO_CANDLES[DEMO_INITIAL_VISIBLE_COUNT - 1]?.c);
  assert.equal(result.resultClose, DEMO_CANDLES.at(-1)?.c);
  assert.ok(Math.abs(result.closeChangePercent - expected) < Number.EPSILON);
});

test("demo route is public and the page stays isolated from product APIs", async () => {
  const [router, page] = await Promise.all([
    readFile(new URL("../src/router.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/pages/DemoPage.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(router, /path:\s*"\/demo",\s*element:\s*<DemoPage\s*\/>/);
  assert.doesNotMatch(router, /path:\s*"\/demo"[\s\S]{0,120}<ProtectedRoute>/);
  assert.match(page, /dateDisplayMode="HIDDEN"/);
  assert.match(page, /DEMO_CANDLES\.slice\(0, visibleCount\)/);
  assert.match(page, /BETA_WAITLIST_PATH/);
  assert.doesNotMatch(page, /axios|\/api\/|contentStudioApi|authApi/);
});

test("demo analytics never sends the selected reason or free-form evidence", async () => {
  const page = await readFile(new URL("../src/pages/DemoPage.tsx", import.meta.url), "utf8");

  assert.match(page, /trackLandingEvent\("demo_decision_submitted", \{ decision \}\)/);
  assert.doesNotMatch(page, /trackLandingEvent\([^\n]+reason/);
  assert.doesNotMatch(page, /textarea|type="text"/);
});
