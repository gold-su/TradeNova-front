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
