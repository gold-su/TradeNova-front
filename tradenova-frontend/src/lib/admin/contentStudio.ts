import type { BlindContentCase, RevealedContentCase } from "@/api/contentStudioApi";
import type { Candle } from "@/types/training";

const SYNTHETIC_START = Date.UTC(2000, 0, 3);
const DAY_MS = 86_400_000;

export function toBlindChartCandles(contentCase: BlindContentCase): Candle[] {
  return contentCase.candles.map((candle) => ({
    ...candle,
    t: SYNTHETIC_START + candle.idx * DAY_MS,
  }));
}

export function toBlindIndicatorCandles(contentCase: BlindContentCase): Candle[] {
  return [...(contentCase.indicatorWarmupCandles ?? []), ...contentCase.candles].map(
    (candle) => ({
      ...candle,
      t: SYNTHETIC_START + candle.idx * DAY_MS,
    }),
  );
}

export function toRevealedChartCandles(contentCase: RevealedContentCase): Candle[] {
  return contentCase.candles.map((candle) => ({
    ...candle,
    t: new Date(`${candle.date}T00:00:00Z`).getTime(),
  }));
}

export function toRevealedIndicatorCandles(contentCase: RevealedContentCase): Candle[] {
  return [...(contentCase.indicatorWarmupCandles ?? []), ...contentCase.candles].map(
    (candle) => ({
      ...candle,
      t: new Date(`${candle.date}T00:00:00Z`).getTime(),
    }),
  );
}

export function shiftedVisibleIndex(contentCase: BlindContentCase, steps: -5 | -1 | 1 | 5) {
  const firstIndex = contentCase.analysisBars - 1;
  const finalIndex = contentCase.analysisBars + contentCase.futureBars - 1;
  return Math.min(
    Math.max(contentCase.visibleThroughIndex + steps, firstIndex),
    finalIndex,
  );
}

export function decisionPointIndex(contentCase: BlindContentCase): number {
  return contentCase.analysisBars - 1;
}

export type ContentOutcomeMetrics = {
  decisionClose: number;
  resultClose: number;
  tradingDays: number;
  closeChangePercent: number;
  lowestLow: number;
  lowestLowDate: string;
  declineFromDecisionPercent: number;
};

function hasValidOhlc(candle: RevealedContentCase["candles"][number]): boolean {
  const { o, h, l, c } = candle;
  return [o, h, l, c].every((value) => Number.isFinite(value) && value > 0)
    && l <= h
    && o >= l
    && o <= h
    && c >= l
    && c <= h;
}

export function calculateContentOutcomeMetrics(
  contentCase: RevealedContentCase,
): ContentOutcomeMetrics | null {
  const decisionIndex = contentCase.analysisBars - 1;
  const expectedEndIndex = decisionIndex + contentCase.futureBars;
  const decisionCandle = contentCase.candles[decisionIndex];
  const resultCandles = contentCase.candles.slice(
    decisionIndex + 1,
    expectedEndIndex + 1,
  );

  if (
    decisionIndex < 0
    || contentCase.futureBars <= 0
    || !decisionCandle
    || !hasValidOhlc(decisionCandle)
    || resultCandles.length !== contentCase.futureBars
    || resultCandles.some((candle) => !hasValidOhlc(candle) || !candle.date)
  ) {
    return null;
  }

  const resultCandle = resultCandles.at(-1);
  if (!resultCandle) return null;

  const lowestCandle = resultCandles.reduce((lowest, candle) => (
    candle.l < lowest.l ? candle : lowest
  ));
  const closeChangePercent = (resultCandle.c / decisionCandle.c - 1) * 100;
  const declineFromDecisionPercent = Math.min(
    0,
    (lowestCandle.l / decisionCandle.c - 1) * 100,
  );

  if (!Number.isFinite(closeChangePercent) || !Number.isFinite(declineFromDecisionPercent)) {
    return null;
  }

  return {
    decisionClose: decisionCandle.c,
    resultClose: resultCandle.c,
    tradingDays: resultCandles.length,
    closeChangePercent,
    lowestLow: lowestCandle.l,
    lowestLowDate: lowestCandle.date,
    declineFromDecisionPercent,
  };
}

export type ContentStudioIndicatorToggles = {
  sma5: boolean;
  sma20: boolean;
  sma60: boolean;
  volume: boolean;
  rsi: boolean;
};

export const DEFAULT_CONTENT_STUDIO_INDICATORS: ContentStudioIndicatorToggles = {
  sma5: false,
  sma20: true,
  sma60: true,
  volume: true,
  rsi: false,
};

export function selectedContentStudioMaPeriods(
  toggles: ContentStudioIndicatorToggles,
): number[] {
  return [
    ...(toggles.sma5 ? [5] : []),
    ...(toggles.sma20 ? [20] : []),
    ...(toggles.sma60 ? [60] : []),
  ];
}
