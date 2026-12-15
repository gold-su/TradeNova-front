import type { Candle } from "@/types/training";

export const DEMO_INITIAL_VISIBLE_COUNT = 60;
export const DEMO_NEXT_STEP = 3;
export const DEMO_CASE_ID = "DEMO-X1";

export type DemoDecision = "BUY" | "SELL" | "HOLD";
export type DemoReason = "MOMENTUM" | "SUPPORT" | "WAIT_CONFIRMATION";

function roundPrice(value: number) {
  return Math.round(value * 100) / 100;
}

function closeAt(index: number) {
  if (index < 20) return 98 + index * 0.2 + Math.sin(index * 0.55) * 1.4;
  if (index < 40) return 102 - (index - 20) * 0.08 + Math.sin(index * 0.48) * 1.2;
  if (index < 60) return 100.5 + (index - 40) * 0.42 + Math.sin(index * 0.42) * 1.1;
  if (index < 65) return 108.8 - (index - 60) * 0.62 + Math.sin(index * 0.7) * 0.45;
  return 106.3 + (index - 65) * 0.82 + Math.sin(index * 0.52) * 0.75;
}

function buildDemoCandles(count: number): Candle[] {
  const start = Date.UTC(2000, 0, 3);
  const day = 86_400_000;

  return Array.from({ length: count }, (_, index) => {
    const previousClose = index === 0 ? closeAt(0) - 0.35 : closeAt(index - 1);
    const close = closeAt(index);
    const open = previousClose + Math.sin(index * 0.83) * 0.32;
    const high = Math.max(open, close) + 0.75 + Math.abs(Math.sin(index * 0.31)) * 0.55;
    const low = Math.min(open, close) - 0.7 - Math.abs(Math.cos(index * 0.37)) * 0.5;
    const volume = Math.round(
      780_000
      + index * 6_500
      + Math.abs(Math.sin(index * 0.44)) * 420_000
      + (index >= 65 ? (index - 64) * 65_000 : 0),
    );

    return {
      idx: index,
      t: start + index * day,
      o: roundPrice(open),
      h: roundPrice(high),
      l: roundPrice(low),
      c: roundPrice(close),
      v: volume,
    };
  });
}

export const DEMO_CANDLES = buildDemoCandles(78);
export const DEMO_DECISION_INDEX = DEMO_INITIAL_VISIBLE_COUNT - 1;

export function advanceDemoVisibleCount(current: number, step = DEMO_NEXT_STEP) {
  return Math.min(DEMO_CANDLES.length, Math.max(DEMO_INITIAL_VISIBLE_COUNT, current + step));
}

export function calculateDemoCloseChange() {
  const decisionClose = DEMO_CANDLES[DEMO_DECISION_INDEX]?.c;
  const resultClose = DEMO_CANDLES.at(-1)?.c;
  if (
    decisionClose == null
    || resultClose == null
    || !Number.isFinite(decisionClose)
    || !Number.isFinite(resultClose)
    || decisionClose <= 0
    || resultClose <= 0
  ) {
    return null;
  }

  return {
    decisionClose,
    resultClose,
    closeChangePercent: (resultClose / decisionClose - 1) * 100,
  };
}
