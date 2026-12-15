import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { BlindContentCase, RevealedContentCase } from "../src/api/contentStudioApi.ts";
import {
  calculateContentOutcomeMetrics,
  DEFAULT_CONTENT_STUDIO_INDICATORS,
  decisionPointIndex,
  selectedContentStudioMaPeriods,
  shiftedVisibleIndex,
  toBlindChartCandles,
  toBlindIndicatorCandles,
} from "../src/lib/admin/contentStudio.ts";
import {
  CONTENT_CAPTURE_HEIGHT,
  CONTENT_CAPTURE_WIDTH,
  CONTENT_PREVIEW_MAX_WIDTH,
  createContentCaptureFilename,
  inspectContentCandleQuality,
  previewScaleForWidth,
} from "../src/lib/admin/contentCapture.ts";
import {
  formatCandleAxisDate,
  formatCandleTooltipDate,
} from "../src/lib/chart/candleDateDisplay.ts";
import { toVisibleMovingAverageData } from "../src/lib/chart/indicators/seriesData.ts";

function revealedCase(
  futureCandles: RevealedContentCase["candles"],
): RevealedContentCase {
  return {
    caseKey: "opaque-case",
    symbolId: 1,
    market: "KOSPI",
    ticker: "000001",
    name: "Example",
    currency: "KRW",
    startDate: "2024-01-01",
    blindThroughDate: "2024-01-02",
    endDate: futureCandles.at(-1)?.date ?? "2024-01-02",
    analysisBars: 2,
    futureBars: futureCandles.length,
    candles: [
      { idx: 0, date: "2024-01-01", o: 90, h: 100, l: 85, c: 95, v: 100 },
      { idx: 1, date: "2024-01-02", o: 95, h: 105, l: 92, c: 100, v: 120 },
      ...futureCandles,
    ],
  };
}

const contentCase: BlindContentCase = {
  caseKey: "opaque-case",
  analysisBars: 2,
  futureBars: 5,
  visibleThroughIndex: 1,
  remainingBars: 5,
  atEnd: false,
  candles: [
    { idx: 0, o: 10, h: 12, l: 9, c: 11, v: 100 },
    { idx: 1, o: 11, h: 13, l: 10, c: 12, v: 120 },
  ],
};

test("blind content candles use stable synthetic time without a real date field", () => {
  const candles = toBlindChartCandles(contentCase);
  assert.equal(candles.length, 2);
  assert.equal(candles[1].t - candles[0].t, 86_400_000);
  assert.equal("date" in candles[0], false);
});

test("BACK and NEXT clamp navigation to the initial and final case indices", () => {
  assert.equal(shiftedVisibleIndex(contentCase, -1), 1);
  assert.equal(shiftedVisibleIndex(contentCase, -5), 1);
  assert.equal(shiftedVisibleIndex(contentCase, 1), 2);
  assert.equal(shiftedVisibleIndex(contentCase, 5), 6);
  assert.equal(shiftedVisibleIndex({ ...contentCase, visibleThroughIndex: 5 }, 5), 6);
});

test("the production 80 plus 40 case never navigates outside indices 79 through 119", () => {
  const productionCase = {
    ...contentCase,
    analysisBars: 80,
    futureBars: 40,
    visibleThroughIndex: 79,
  };

  assert.equal(shiftedVisibleIndex(productionCase, -5), 79);
  assert.equal(shiftedVisibleIndex(productionCase, 5), 84);
  assert.equal(
    shiftedVisibleIndex({ ...productionCase, visibleThroughIndex: 119 }, 5),
    119,
  );
});

test("the decision point stays at the original blind boundary after BACK and NEXT", () => {
  const productionCase = {
    ...contentCase,
    analysisBars: 80,
    futureBars: 40,
    visibleThroughIndex: 79,
  };

  assert.equal(decisionPointIndex(productionCase), 79);
  assert.equal(
    decisionPointIndex({ ...productionCase, visibleThroughIndex: 84 }),
    79,
  );
  assert.equal(
    decisionPointIndex({ ...productionCase, visibleThroughIndex: 119 }),
    79,
  );
});

test("revealed result metrics use the decision close and every post-decision low", () => {
  const metrics = calculateContentOutcomeMetrics(revealedCase([
    { idx: 2, date: "2024-01-03", o: 100, h: 108, l: 95, c: 105, v: 130 },
    { idx: 3, date: "2024-01-04", o: 105, h: 126, l: 90, c: 125, v: 140 },
  ]));

  assert.ok(metrics);
  assert.equal(metrics.decisionClose, 100);
  assert.equal(metrics.resultClose, 125);
  assert.equal(metrics.tradingDays, 2);
  assert.equal(metrics.closeChangePercent, 25);
  assert.equal(metrics.lowestLow, 90);
  assert.equal(metrics.lowestLowDate, "2024-01-04");
  assert.ok(Math.abs(metrics.declineFromDecisionPercent - (-10)) < 1e-10);
});

test("post-decision decline is zero when every future low stays above the decision close", () => {
  const metrics = calculateContentOutcomeMetrics(revealedCase([
    { idx: 2, date: "2024-01-03", o: 102, h: 110, l: 101, c: 108, v: 130 },
    { idx: 3, date: "2024-01-04", o: 108, h: 120, l: 104, c: 115, v: 140 },
  ]));

  assert.ok(metrics);
  assert.equal(metrics.lowestLow, 101);
  assert.equal(metrics.lowestLowDate, "2024-01-03");
  assert.equal(metrics.declineFromDecisionPercent, 0);
});

test("revealed result metrics reject missing or invalid future OHLC", () => {
  assert.equal(calculateContentOutcomeMetrics(revealedCase([])), null);
  assert.equal(calculateContentOutcomeMetrics(revealedCase([
    { idx: 2, date: "2024-01-03", o: 100, h: 90, l: 95, c: 105, v: 130 },
  ])), null);
});

test("content studio indicators default to SMA 20, SMA 60, and volume only", () => {
  assert.deepEqual(DEFAULT_CONTENT_STUDIO_INDICATORS, {
    sma5: false,
    sma20: true,
    sma60: true,
    volume: true,
    rsi: false,
  });

  assert.deepEqual(
    selectedContentStudioMaPeriods(DEFAULT_CONTENT_STUDIO_INDICATORS),
    [20, 60],
  );

  const toggled = {
    sma5: true,
    sma20: false,
    sma60: false,
    volume: false,
    rsi: true,
  };
  assert.deepEqual(selectedContentStudioMaPeriods(toggled), [5]);
});

test("indicator warm-up computes SMA 20 and SMA 60 from the first visible candle", () => {
  const indicatorWarmupCandles = Array.from({ length: 120 }, (_, index) => {
    const close = index + 1;
    return { idx: index - 120, o: close, h: close, l: close, c: close, v: 100 };
  });
  const visibleCandles = Array.from({ length: 3 }, (_, index) => {
    const close = 121 + index;
    return { idx: index, o: close, h: close, l: close, c: close, v: 100 };
  });
  const warmedCase: BlindContentCase = {
    ...contentCase,
    analysisBars: 3,
    visibleThroughIndex: 2,
    indicatorWarmupCandles,
    candles: visibleCandles,
  };

  const visible = toBlindChartCandles(warmedCase);
  const indicatorSource = toBlindIndicatorCandles(warmedCase);
  const sma20 = toVisibleMovingAverageData(indicatorSource, visible, 20);
  const sma60 = toVisibleMovingAverageData(indicatorSource, visible, 60);

  assert.equal(sma20.length, visible.length);
  assert.equal(sma60.length, visible.length);
  assert.equal(sma20[0].time, Math.floor(visible[0].t / 1000));
  assert.equal(sma60[0].time, Math.floor(visible[0].t / 1000));
  assert.equal(sma20[0].value, 111.5);
  assert.equal(sma60[0].value, 91.5);
  assert.equal(warmedCase.candles.length, 3);
});

test("admin hidden-date mode masks dates while the default actual formatter remains unchanged", () => {
  const timestamp = Date.UTC(2024, 0, 3);
  assert.equal(formatCandleTooltipDate(timestamp, "en-US", "HIDDEN", 4), "#5");
  assert.equal(formatCandleAxisDate(timestamp, "ko-KR", "HIDDEN", 4), "#5");
  assert.match(formatCandleTooltipDate(timestamp, "en-US", "ACTUAL", 4), /2024/);
  assert.equal(formatCandleAxisDate(timestamp, "ko-KR", "ACTUAL", 4), "2024");
});

test("capture preview scales down while PNG dimensions stay fixed at Instagram 4:5", () => {
  assert.equal(CONTENT_CAPTURE_WIDTH, 1080);
  assert.equal(CONTENT_CAPTURE_HEIGHT, 1350);
  assert.equal(CONTENT_CAPTURE_WIDTH / CONTENT_CAPTURE_HEIGHT, 4 / 5);
  assert.equal(CONTENT_PREVIEW_MAX_WIDTH, 430);
  assert.equal(previewScaleForWidth(430), 430 / 1080);
  assert.equal(previewScaleForWidth(1080), 1);
  assert.equal(previewScaleForWidth(1400), 1);
  assert.equal(previewScaleForWidth(0), 0);
});

test("capture filenames use only a content number, state, and timestamp", () => {
  const now = new Date("2026-11-11T03:04:05.000Z");
  assert.equal(
    createContentCaptureFilename(7, false, now),
    "decireps-content-007-blind-20261111030405.png",
  );
  assert.equal(
    createContentCaptureFilename(7, true, now),
    "decireps-content-007-revealed-20261111030405.png",
  );
});

test("stored candle diagnostics flag invalid OHLC and split-like discontinuities without changing data", () => {
  const normal = [
    { o: 10, h: 12, l: 9, c: 11 },
    { o: 11, h: 13, l: 10, c: 12 },
  ];
  const normalSnapshot = structuredClone(normal);
  assert.deepEqual(inspectContentCandleQuality(normal), {
    invalidOhlc: false,
    possibleCorporateAction: false,
    maxCloseJumpRatio: 12 / 11,
  });
  assert.deepEqual(normal, normalSnapshot);

  assert.equal(inspectContentCandleQuality([
    { o: 100, h: 102, l: 98, c: 100 },
    { o: 20, h: 21, l: 19, c: 20 },
  ]).possibleCorporateAction, true);
  assert.equal(inspectContentCandleQuality([
    { o: 10, h: 9, l: 8, c: 11 },
  ]).invalidOhlc, true);
});

test("content studio is protected by the backend-authoritative admin access check", () => {
  const router = readFileSync(new URL("../src/router.tsx", import.meta.url), "utf8");
  const adminRoute = readFileSync(new URL("../src/components/auth/AdminOnlyRoute.tsx", import.meta.url), "utf8");
  const api = readFileSync(new URL("../src/api/contentStudioApi.ts", import.meta.url), "utf8");
  const page = readFileSync(new URL("../src/pages/admin/ContentStudioPage.tsx", import.meta.url), "utf8");

  assert.match(router, /path: "\/admin\/content-studio"/);
  assert.match(router, /<AdminOnlyRoute><ContentStudioPage \/><\/AdminOnlyRoute>/);
  assert.match(adminRoute, /contentStudioApi\.getAccess\(\)/);
  assert.match(api, /\/api\/admin\/content-studio/);
  assert.doesNotMatch(api, /\/api\/training/);
  assert.match(page, /if \(captureMode\)/);
  assert.match(page, /data-capture-frame/);
  assert.match(page, /CONTENT_CAPTURE_WIDTH/);
  assert.match(page, /CONTENT_CAPTURE_HEIGHT/);
  assert.match(page, /toPng\(frame/);
  assert.match(page, /pixelRatio: 1/);
  assert.match(page, /createContentCaptureFilename\(contentNumber, Boolean\(reveal\)\)/);
  assert.match(page, /chartId=\{contentNumber \* 10_000 \+ \(reveal \? 9_999 : contentCase\?\.visibleThroughIndex \?\? 0\)\}/);
  assert.match(page, /shiftedVisibleIndex\(contentCase, steps\)/);
  assert.match(page, /preserveReveal/);
  assert.match(page, /decisionPointMarker=/);
  assert.match(page, /candleIndex: decisionPointIndex\(contentCase\)/);
  assert.match(page, /indicatorCandles=\{indicatorCandles\}/);
  assert.match(page, /contentStudioApi\.getMetadata/);
  assert.match(page, /contentCase\.visibleThroughIndex/);
  assert.match(page, /data-admin-case-info/);
  assert.match(page, /copyMetadataValue/);
  assert.match(page, /calculateContentOutcomeMetrics\(reveal\)/);
  assert.match(page, /outcomeMetricsTitle/);
  const captureFrameSource = page.slice(
    page.indexOf("const CaptureFrame"),
    page.indexOf("function CapturePreview"),
  );
  assert.doesNotMatch(captureFrameSource, /data-admin-case-info/);
  assert.doesNotMatch(captureFrameSource, /chartTitle|chartSubtitle|captureQuestion|licensing/);
  assert.doesNotMatch(captureFrameSource, /outcomeMetrics|closeChangePercent|lowestLow/);
  assert.match(captureFrameSource, /height=\{1190\}/);
  assert.match(captureFrameSource, /plotBottomInset: 32/);
  assert.match(page, /indicatorSettings=\{indicatorSettings\}/);
  assert.match(page, /toPng\(frame/);
  assert.match(page, /if \(reveal\) return toRevealedChartCandles\(reveal\)/);

  const chart = readFileSync(new URL("../src/components/training/chart/CandleChart.tsx", import.meta.url), "utf8");
  assert.match(chart, /data-decision-point-marker/);
  assert.match(chart, /decisionPointMarker\?: DecisionPointMarker/);
  assert.match(chart, /border-l-\[3px\]/);
  assert.match(chart, /text-\[16px\]/);
  assert.match(chart, /bottom: decisionPointMarker\.plotBottomInset \?\? 0/);
});
