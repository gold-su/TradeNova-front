import { useEffect, useMemo, useRef, useState } from "react";
import {
  createChart,
  LineSeries,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import type { Candle, IndicatorSettings } from "@/types/training";
import { DEFAULT_INDICATORS } from "@/components/training/chart/indicator/indicatorDefaults";
import {
  isIndicatorVisible,
  type IndicatorDisplayMode,
} from "@/components/training/chart/indicator/indicatorDisplayPolicy";
import { calculateBollinger } from "@/lib/chart/indicators/bollinger";
import {
  createMainPriceSeries,
  syncMaSeries,
  type MainPriceSeriesRefs,
} from "@/components/training/chart/panes/MainPricePane";
import {
  createVolumeSeries,
  type VolumeSeriesRefs,
} from "@/components/training/chart/panes/VolumePane";
import { useI18n } from "@/i18n/LanguageProvider";
import {
  createRsiSeries,
  type RsiSeriesRefs,
} from "@/components/training/chart/panes/RsiPane";
import {
  createMacdSeries,
  type MacdSeriesRefs,
} from "@/components/training/chart/panes/MacdPane";
import {
  levelData,
  normalizeMaLines,
  toCandlestickData,
  toVisibleMovingAverageData,
  toVolumeData,
} from "@/lib/chart/indicators/seriesData";
import { calculateRSI } from "@/lib/chart/indicators/rsi";
import { calculateMACD } from "@/lib/chart/indicators/macd";
import {
  getChartDataUpdateMode,
  shouldResetChartViewport,
} from "@/components/training/chart/chartLifecycle";
import { DrawingOverlay } from "./drawing/DrawingOverlay";
import { DrawingToolbar } from "./drawing/DrawingToolbar";
import type {
  ChartDrawing,
  DrawingPoint,
  DrawingTool,
  PendingDrawing,
  SelectedDrawing,
} from "./drawing/drawingTypes";
import {
  formatCandleAxisDate,
  formatCandleTooltipDate,
  type CandleDateDisplayMode,
} from "@/lib/chart/candleDateDisplay";

export type TradeChartMarker = {
  id: string;
  side: "BUY" | "SELL";
  time: number; // epoch millis
  price: number;
  qty?: number;
  count?: number;
};

export type DecisionPointMarker = {
  candleIndex: number;
  label: string;
  plotBottomInset?: number;
};

type Props = {
  chartId: number;
  candles: Candle[];
  indicatorCandles?: Candle[];
  height?: number;
  indicatorSettings?: IndicatorSettings;
  indicatorDisplayMode?: IndicatorDisplayMode;
  tradeMarkers?: TradeChartMarker[];
  drawings?: ChartDrawing[];
  drawingTool?: DrawingTool;
  pendingDrawing?: PendingDrawing;
  selectedDrawing?: SelectedDrawing;
  onAddDrawingPoint?: (chartId: number, point: DrawingPoint) => void;
  onCommitDrawingText?: (value: string) => boolean;
  onCancelDrawingDraft?: () => void;
  onSelectDrawing?: (selection: SelectedDrawing) => void;
  showDrawingToolbar?: boolean;
  onSelectDrawingTool?: (tool: DrawingTool) => void;
  onDeleteSelectedDrawing?: () => void;
  canDeleteDrawing?: boolean;
  onClearDrawings?: () => void;
  canClearDrawings?: boolean;
  drawingEditingEnabled?: boolean;
  drawingRailCollapsed?: boolean;
  onToggleDrawingRail?: () => void;
  dateDisplayMode?: CandleDateDisplayMode;
  decisionPointMarker?: DecisionPointMarker;
};

export default function CandleChart({
  chartId,
  candles,
  indicatorCandles,
  height = 520,
  indicatorSettings = DEFAULT_INDICATORS,
  indicatorDisplayMode = "FULL",
  tradeMarkers = [],
  drawings = [],
  drawingTool = "POINTER",
  pendingDrawing = null,
  selectedDrawing = null,
  onAddDrawingPoint,
  onCommitDrawingText,
  onCancelDrawingDraft,
  onSelectDrawing,
  showDrawingToolbar = false,
  onSelectDrawingTool,
  onDeleteSelectedDrawing,
  canDeleteDrawing = false,
  onClearDrawings,
  canClearDrawings = false,
  drawingEditingEnabled = false,
  drawingRailCollapsed = false,
  onToggleDrawingRail,
  dateDisplayMode = "ACTUAL",
  decisionPointMarker,
}: Props) {
  const { language, t } = useI18n();
  const locale = language === "ko" ? "ko-KR" : "en-US";
  const maSourceCandles = indicatorCandles ?? candles;
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const rsiContainerRef = useRef<HTMLDivElement | null>(null);
  const macdContainerRef = useRef<HTMLDivElement | null>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const macdChartRef = useRef<IChartApi | null>(null);

  const mainSeriesRef = useRef<MainPriceSeriesRefs | null>(null);
  const volumeSeriesRef = useRef<VolumeSeriesRefs | null>(null);
  const rsiSeriesRef = useRef<RsiSeriesRefs | null>(null);
  const macdSeriesRef = useRef<MacdSeriesRefs | null>(null);
  const bollingerSeriesRef = useRef<{
    upper: ISeriesApi<"Line">;
    middle: ISeriesApi<"Line">;
    lower: ISeriesApi<"Line">;
  } | null>(null);

  const prevCandleLengthRef = useRef(0);
  const previousLastCandleTimeRef = useRef<number | null>(null);
  const initializedRef = useRef(false);
  const previousChartIdRef = useRef<number | null>(null);

  const tradeMarkersRef = useRef<any>(null);

  const [tooltip, setTooltip] = useState<{
    x: number;
    y: number;
    candle: Candle;
  } | null>(null);

  const [tradeTooltip, setTradeTooltip] = useState<{
    x: number;
    y: number;
    trade: TradeChartMarker;
  } | null>(null);
  const [drawingChartReady, setDrawingChartReady] = useState(false);
  const [drawingChart, setDrawingChart] = useState<IChartApi | null>(null);
  const [drawingCandleSeries, setDrawingCandleSeries] =
    useState<ISeriesApi<"Candlestick"> | null>(null);
  const [decisionPointX, setDecisionPointX] = useState<number | null>(null);

  const showRsi = isIndicatorVisible(indicatorSettings, "rsi", indicatorDisplayMode);
  const showMacd = isIndicatorVisible(indicatorSettings, "macd", indicatorDisplayMode);

  const subPaneCount = Number(showRsi) + Number(showMacd);
  const subPaneHeight = subPaneCount > 0 ? 90 : 0;
  const totalSubHeight = subPaneHeight * subPaneCount;
  const totalGapHeight = subPaneCount > 0 ? 8 * subPaneCount : 0;
  const mainHeight = Math.max(120, height - totalSubHeight - totalGapHeight);

  const maLines = useMemo(() => {
    if (!indicatorSettings.ma.enabled) return [];
    return normalizeMaLines(indicatorSettings.ma.lines);
  }, [
    indicatorSettings.ma.enabled,
    indicatorSettings.ma.lines,
    indicatorSettings.ma.type,
  ]);

  const candleByTime = useMemo(() => {
    const map = new Map<number, Candle>();

    candles.forEach((candle) => {
      map.set(Math.floor(candle.t / 1000), candle);
    });

    return map;
  }, [candles]);

  const candleByTimeRef = useRef(candleByTime);

  useEffect(() => {
    candleByTimeRef.current = candleByTime;
  }, [candleByTime]);

  const tooltipStyle = useMemo(() => {
    if (!tooltip) return undefined;

    const width = mainContainerRef.current?.clientWidth ?? 0;
    const tooltipWidth = 150;
    const gap = 12;

    const left =
      tooltip.x + tooltipWidth + gap > width
        ? tooltip.x - tooltipWidth - gap
        : tooltip.x + gap;

    return {
      left: Math.max(8, left),
      top: Math.max(36, tooltip.y - 12),
    };
  }, [tooltip]);

  const tradeTooltipStyle = useMemo(() => {
    if (!tradeTooltip) return undefined;

    const width = mainContainerRef.current?.clientWidth ?? 0;
    const tooltipWidth = 140;
    const gap = 12;

    const left =
      tradeTooltip.x + tooltipWidth + gap > width
        ? tradeTooltip.x - tooltipWidth - gap
        : tradeTooltip.x + gap;

    return {
      left: Math.max(8, left),
      top: Math.max(36, tradeTooltip.y - 12),
    };
  }, [tradeTooltip]);

  const tradeMarkersByTime = useMemo(() => {
    const map = new Map<number, TradeChartMarker[]>();

    tradeMarkers.forEach((marker) => {
      const time = Math.floor(marker.time / 1000);
      map.set(time, [...(map.get(time) ?? []), marker]);
    });

    return map;
  }, [tradeMarkers]);

  const tradeMarkersByTimeRef = useRef(tradeMarkersByTime);

  useEffect(() => {
    tradeMarkersByTimeRef.current = tradeMarkersByTime;
  }, [tradeMarkersByTime]);

  /**
   * 차트 생성 effect
   * - createChart는 여기서만 실행
   * - candles 변경으로는 재생성하지 않음
   * - RSI/MACD 표시 여부 또는 chart identity가 바뀔 때 재생성
   * - 서로 다른 chart는 series/time/price scale을 공유하지 않음
   */
  useEffect(() => {
    const mainEl = mainContainerRef.current;
    const rsiEl = rsiContainerRef.current;
    const macdEl = macdContainerRef.current;

    if (!mainEl) return;

    const mainChart = createChart(mainEl, {
      height: mainHeight,
      layout: {
        attributionLogo: false,
        background: { color: "transparent" },
        textColor: "#9CA3AF",
      },
      localization: {
        timeFormatter: (time: any) => {
          const timestamp =
            typeof time === "number"
              ? time * 1000
              : new Date(`${time.year}-${time.month}-${time.day}`).getTime();

          const candle = candleByTimeRef.current.get(Math.floor(timestamp / 1000));
          return formatCandleTooltipDate(timestamp, locale, dateDisplayMode, candle?.idx);
        },
      },
      grid: {
        vertLines: { color: "rgba(255,255,255,0.06)" },
        horzLines: { color: "rgba(255,255,255,0.06)" },
      },
      rightPriceScale: {
        borderColor: "rgba(255,255,255,0.12)",
        autoScale: true,
        scaleMargins: {
          top: 0.08,
          bottom: indicatorSettings.volume.enabled ? 0.22 : 0.08,
        },
      },
      timeScale: {
        borderColor: "rgba(255,255,255,0.12)",
        rightOffset: 5,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: (time: any) => {
          const timestamp =
            typeof time === "number"
              ? time * 1000
              : new Date(`${time.year}-${time.month}-${time.day}`).getTime();

          const candle = candleByTimeRef.current.get(Math.floor(timestamp / 1000));
          return formatCandleAxisDate(timestamp, locale, dateDisplayMode, candle?.idx);
        },
      },
      crosshair: {
        mode: 0,
      },
    });

    mainChartRef.current = mainChart;
    mainSeriesRef.current = createMainPriceSeries(mainChart);
    setDrawingChart(mainChart);
    setDrawingCandleSeries(mainSeriesRef.current.candleSeries);
    setDrawingChartReady(true);

    tradeMarkersRef.current = createSeriesMarkers(
      mainSeriesRef.current.candleSeries,
      [],
    );

    let rsiChart: IChartApi | null = null;
    let macdChart: IChartApi | null = null;

    if (showRsi && rsiEl) {
      rsiChart = createChart(rsiEl, {
        height: subPaneHeight,
        layout: {
          attributionLogo: false,
          background: { color: "transparent" },
          textColor: "#9CA3AF",
        },
        grid: {
          vertLines: { color: "rgba(255,255,255,0.04)" },
          horzLines: { color: "rgba(255,255,255,0.04)" },
        },
        rightPriceScale: {
          borderColor: "rgba(255,255,255,0.12)",
          autoScale: false,
          scaleMargins: {
            top: 0.1,
            bottom: 0.1,
          },
        },
        timeScale: {
          borderColor: "rgba(255,255,255,0.12)",
          rightOffset: 5,
          fixLeftEdge: true,
          fixRightEdge: true,
          visible: false,
        },
        crosshair: {
          mode: 0,
        },
      });

      rsiChartRef.current = rsiChart;
      rsiSeriesRef.current = createRsiSeries({
        chart: rsiChart,
        rsiColor: indicatorSettings.rsi.color,
        upperColor: indicatorSettings.rsi.upperColor,
        lowerColor: indicatorSettings.rsi.lowerColor,
      });
    }

    if (showMacd && macdEl) {
      macdChart = createChart(macdEl, {
        height: subPaneHeight,
        layout: {
          attributionLogo: false,
          background: { color: "transparent" },
          textColor: "#9CA3AF",
        },
        grid: {
          vertLines: { color: "rgba(255,255,255,0.04)" },
          horzLines: { color: "rgba(255,255,255,0.04)" },
        },
        rightPriceScale: {
          borderColor: "rgba(255,255,255,0.12)",
          autoScale: true,
          scaleMargins: {
            top: 0.15,
            bottom: 0.15,
          },
        },
        timeScale: {
          borderColor: "rgba(255,255,255,0.12)",
          rightOffset: 5,
          fixLeftEdge: true,
          fixRightEdge: true,
          visible: false,
        },
        crosshair: {
          mode: 0,
        },
      });

      macdChartRef.current = macdChart;
      macdSeriesRef.current = createMacdSeries({
        chart: macdChart,
        macdColor: indicatorSettings.macd.macdColor,
        signalColor: indicatorSettings.macd.signalColor,
      });
    }

    const syncSubPanes = () => {
      const range = mainChart.timeScale().getVisibleLogicalRange();
      if (!range) return;

      rsiChart?.timeScale().setVisibleLogicalRange(range);
      macdChart?.timeScale().setVisibleLogicalRange(range);
    };

    const handleCrosshairMove = (param: any) => {
      const containerWidth = mainEl.clientWidth;
      const containerHeight = mainEl.clientHeight;

      if (
        !param?.point ||
        param.time === undefined ||
        param.point.x < 0 ||
        param.point.y < 0 ||
        param.point.x > containerWidth ||
        param.point.y > containerHeight
      ) {
        setTooltip(null);
        setTradeTooltip(null);
        return;
      }

      const time =
        typeof param.time === "number" ? param.time : Number(param.time);

      const candle = candleByTimeRef.current.get(time);

      if (!candle || !mainSeriesRef.current) {
        setTooltip(null);
        setTradeTooltip(null);
        return;
      }

      const highY = mainSeriesRef.current.candleSeries.priceToCoordinate(
        candle.h,
      );
      const lowY = mainSeriesRef.current.candleSeries.priceToCoordinate(
        candle.l,
      );

      if (highY == null || lowY == null) {
        setTooltip(null);
        setTradeTooltip(null);
        return;
      }

      const tradesAtTime = tradeMarkersByTimeRef.current.get(time) ?? [];

      const candleX = mainChart.timeScale().timeToCoordinate(time as any);

      if (candleX == null) {
        setTooltip(null);
        setTradeTooltip(null);
        return;
      }

      const hoveredTrade = tradesAtTime.find((trade) => {
        if (!mainSeriesRef.current || candleX == null) return false;

        const highY = mainSeriesRef.current.candleSeries.priceToCoordinate(
          candle.h,
        );
        const lowY = mainSeriesRef.current.candleSeries.priceToCoordinate(
          candle.l,
        );

        if (highY == null || lowY == null) return false;

        const markerY = trade.side === "BUY" ? lowY + 22 : highY - 22;

        const xTolerance = 16;
        const yTolerance = 22;

        return (
          Math.abs(param.point.x - candleX) <= xTolerance &&
          Math.abs(param.point.y - markerY) <= yTolerance
        );
      });

      if (hoveredTrade) {
        setTooltip(null);
        setTradeTooltip({
          x: param.point.x,
          y: param.point.y,
          trade: hoveredTrade,
        });
        return;
      }

      setTradeTooltip(null);

      const top = Math.min(highY, lowY);
      const bottom = Math.max(highY, lowY);

      const isNearCandleX = Math.abs(param.point.x - candleX) <= 10;

      const tolerance = 8;
      const isNearCandle =
        isNearCandleX &&
        param.point.y >= top - tolerance &&
        param.point.y <= bottom + tolerance;

      if (!isNearCandle) {
        setTooltip(null);
        setTradeTooltip(null);
        return;
      }

      setTooltip({
        x: param.point.x,
        y: param.point.y,
        candle,
      });
    };

    mainChart.timeScale().subscribeVisibleLogicalRangeChange(syncSubPanes);
    mainChart.subscribeCrosshairMove(handleCrosshairMove);

    const ro = new ResizeObserver(() => {
      mainChart.applyOptions({
        width: mainEl.clientWidth,
        height: mainHeight,
      });

      if (rsiChart && rsiEl) {
        rsiChart.applyOptions({
          width: rsiEl.clientWidth,
          height: subPaneHeight,
        });
      }

      if (macdChart && macdEl) {
        macdChart.applyOptions({
          width: macdEl.clientWidth,
          height: subPaneHeight,
        });
      }
    });

    ro.observe(mainEl);
    if (rsiEl) ro.observe(rsiEl);
    if (macdEl) ro.observe(macdEl);

    mainChart.applyOptions({
      width: mainEl.clientWidth,
      height: mainHeight,
    });

    if (rsiChart && rsiEl) {
      rsiChart.applyOptions({
        width: rsiEl.clientWidth,
        height: subPaneHeight,
      });
    }

    if (macdChart && macdEl) {
      macdChart.applyOptions({
        width: macdEl.clientWidth,
        height: subPaneHeight,
      });
    }

    return () => {
      mainChart.timeScale().unsubscribeVisibleLogicalRangeChange(syncSubPanes);
      mainChart.unsubscribeCrosshairMove(handleCrosshairMove);
      ro.disconnect();

      mainChart.remove();
      rsiChart?.remove();
      macdChart?.remove();

      mainChartRef.current = null;
      rsiChartRef.current = null;
      macdChartRef.current = null;

      mainSeriesRef.current = null;
      volumeSeriesRef.current = null;
      rsiSeriesRef.current = null;
      macdSeriesRef.current = null;
      bollingerSeriesRef.current = null;
      initializedRef.current = false;
      previousChartIdRef.current = null;
      prevCandleLengthRef.current = 0;
      previousLastCandleTimeRef.current = null;
      tradeMarkersRef.current = null;
      setDrawingChart(null);
      setDrawingCandleSeries(null);
      setDrawingChartReady(false);
      setTooltip(null);
      setTradeTooltip(null);
    };
  }, [chartId, dateDisplayMode, height, locale, mainHeight, showRsi, showMacd, subPaneHeight]);

  /**
   * 데이터 업데이트 effect
   * - chart 변경 시 전체 데이터를 교체하고 viewport를 초기화
   * - 같은 chart의 NEXT/ADVANCE는 새 데이터만 append
   * - NEXT로 봉이 하나 늘어나면 오른쪽 끝으로 부드럽게 이동
   */
  useEffect(() => {
    const mainChart = mainChartRef.current;
    const mainSeries = mainSeriesRef.current;

    if (!mainChart || !mainSeries) return;

    const previousLength = prevCandleLengthRef.current;
    const updateMode = getChartDataUpdateMode({
      initialized: initializedRef.current,
      previousChartId: previousChartIdRef.current,
      chartId,
      previousLength,
      previousLastTime: previousLastCandleTimeRef.current,
      candleTimes: candles.map((candle) => candle.t),
    });
    const isAppendOnly = updateMode === "APPEND";

    if (isAppendOnly) {
      toCandlestickData(candles.slice(previousLength)).forEach((candle) => {
        mainSeries.candleSeries.update(candle);
      });
    } else {
      mainSeries.candleSeries.setData(toCandlestickData(candles));
    }

    mainChart.applyOptions({
      rightPriceScale: {
        scaleMargins: {
          top: 0.08,
          bottom: indicatorSettings.volume.enabled ? 0.22 : 0.08,
        },
      },
    });

    if (indicatorSettings.volume.enabled) {
      if (!volumeSeriesRef.current) {
        volumeSeriesRef.current = createVolumeSeries(mainChart);
        volumeSeriesRef.current.volumeSeries.setData(toVolumeData(candles));
      } else if (isAppendOnly) {
        toVolumeData(candles.slice(previousLength)).forEach((volume) => {
          volumeSeriesRef.current?.volumeSeries.update(volume);
        });
      } else {
        volumeSeriesRef.current.volumeSeries.setData(toVolumeData(candles));
      }
    } else if (volumeSeriesRef.current) {
      mainChart.removeSeries(volumeSeriesRef.current.volumeSeries);
      volumeSeriesRef.current = null;
    }

    syncMaSeries({
      chart: mainChart,
      maSeriesMap: mainSeries.maSeriesMap,
      lines: maLines,
    });

    maLines.forEach((line) => {
      mainSeries.maSeriesMap[line.period]?.setData(
        toVisibleMovingAverageData(
          maSourceCandles,
          candles,
          line.period,
          indicatorSettings.ma.type,
        ),
      );
    });

    if (indicatorSettings.bollinger.enabled) {
      if (!bollingerSeriesRef.current) {
        bollingerSeriesRef.current = {
          upper: mainChart.addSeries(LineSeries, {
            color: indicatorSettings.bollinger.upperColor,
            lineWidth: indicatorSettings.bollinger.upperWidth as 1 | 2 | 3 | 4,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          }),
          middle: mainChart.addSeries(LineSeries, {
            color: indicatorSettings.bollinger.middleColor,
            lineWidth: indicatorSettings.bollinger.middleWidth as 1 | 2 | 3 | 4,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          }),
          lower: mainChart.addSeries(LineSeries, {
            color: indicatorSettings.bollinger.lowerColor,
            lineWidth: indicatorSettings.bollinger.lowerWidth as 1 | 2 | 3 | 4,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          }),
        };
      }

      const bollingerSeries = bollingerSeriesRef.current;

      bollingerSeries.upper.applyOptions({
        color: indicatorSettings.bollinger.upperColor,
        lineWidth: indicatorSettings.bollinger.upperWidth as 1 | 2 | 3 | 4,
      });

      bollingerSeries.middle.applyOptions({
        color: indicatorSettings.bollinger.middleColor,
        lineWidth: indicatorSettings.bollinger.middleWidth as 1 | 2 | 3 | 4,
      });

      bollingerSeries.lower.applyOptions({
        color: indicatorSettings.bollinger.lowerColor,
        lineWidth: indicatorSettings.bollinger.lowerWidth as 1 | 2 | 3 | 4,
      });

      const bollinger = calculateBollinger(
        candles,
        indicatorSettings.bollinger.period,
        indicatorSettings.bollinger.multiplier,
      );

      bollingerSeries.upper.setData(bollinger.upper);
      bollingerSeries.middle.setData(bollinger.middle);
      bollingerSeries.lower.setData(bollinger.lower);
    } else {
      const existingBollingerSeries = bollingerSeriesRef.current;

      if (existingBollingerSeries) {
        mainChart.removeSeries(existingBollingerSeries.upper);
        mainChart.removeSeries(existingBollingerSeries.middle);
        mainChart.removeSeries(existingBollingerSeries.lower);

        bollingerSeriesRef.current = null;
      }
    }

    if (showRsi && rsiChartRef.current && rsiSeriesRef.current) {
      rsiSeriesRef.current.rsiSeries.applyOptions({
        color: indicatorSettings.rsi.color,
      });

      rsiSeriesRef.current.upperLine.applyOptions({
        color: indicatorSettings.rsi.upperColor,
      });

      rsiSeriesRef.current.lowerLine.applyOptions({
        color: indicatorSettings.rsi.lowerColor,
      });

      const rsiData = calculateRSI(candles, indicatorSettings.rsi.period);

      rsiSeriesRef.current.rsiSeries.setData(rsiData);
      rsiSeriesRef.current.upperLine.setData(
        levelData(candles, indicatorSettings.rsi.upper),
      );
      rsiSeriesRef.current.lowerLine.setData(
        levelData(candles, indicatorSettings.rsi.lower),
      );
    }

    if (showMacd && macdChartRef.current && macdSeriesRef.current) {
      macdSeriesRef.current.macdSeries.applyOptions({
        color: indicatorSettings.macd.macdColor,
      });

      macdSeriesRef.current.signalSeries.applyOptions({
        color: indicatorSettings.macd.signalColor,
      });

      const macd = calculateMACD(
        candles,
        indicatorSettings.macd.fastPeriod,
        indicatorSettings.macd.slowPeriod,
        indicatorSettings.macd.signalPeriod,
        indicatorSettings.macd.histogramUpColor,
        indicatorSettings.macd.histogramDownColor,
      );
      macdSeriesRef.current.histogramSeries.setData(macd.histogram);
      macdSeriesRef.current.macdSeries.setData(macd.macdLine);
      macdSeriesRef.current.signalSeries.setData(macd.signalLine);
    }

    const animationFrame = requestAnimationFrame(() => {
      // The effect may have been cleaned up because the identity/pane changed.
      if (mainChartRef.current !== mainChart) return;

      if (shouldResetChartViewport(updateMode)) {
        mainChart.timeScale().fitContent();
        rsiChartRef.current?.timeScale().fitContent();
        macdChartRef.current?.timeScale().fitContent();
      } else if (isAppendOnly) {
        mainChart.timeScale().scrollToPosition(0, true);
        rsiChartRef.current?.timeScale().scrollToPosition(0, true);
        macdChartRef.current?.timeScale().scrollToPosition(0, true);
      }
    });

    initializedRef.current = true;
    previousChartIdRef.current = chartId;
    prevCandleLengthRef.current = candles.length;
    previousLastCandleTimeRef.current = candles.at(-1)?.t ?? null;

    return () => cancelAnimationFrame(animationFrame);
  }, [chartId, candles, indicatorSettings, maLines, maSourceCandles, showRsi, showMacd]);

  useEffect(() => {
    const chart = mainChartRef.current;
    const markerCandle = decisionPointMarker
      ? candles[decisionPointMarker.candleIndex]
      : undefined;

    if (!chart || !markerCandle) {
      setDecisionPointX(null);
      return;
    }

    let animationFrame = 0;
    const updatePosition = () => {
      cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(() => {
        if (mainChartRef.current !== chart) return;
        setDecisionPointX(
          chart.timeScale().timeToCoordinate(
            Math.floor(markerCandle.t / 1000) as UTCTimestamp,
          ),
        );
      });
    };

    updatePosition();
    chart.timeScale().subscribeVisibleLogicalRangeChange(updatePosition);

    return () => {
      cancelAnimationFrame(animationFrame);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(updatePosition);
    };
  }, [candles, decisionPointMarker, chartId, mainHeight]);

  useEffect(() => {
    if (!tradeMarkersRef.current) return;

    tradeMarkersRef.current.setMarkers(
      tradeMarkers.map((marker) => ({
        time: Math.floor(marker.time / 1000) as any,
        position: marker.side === "BUY" ? "belowBar" : "aboveBar",
        color: marker.side === "BUY" ? "#22c55e" : "#ef4444",
        shape: marker.side === "BUY" ? "arrowUp" : "arrowDown",
        text: "",
      })),
    );
  }, [chartId, tradeMarkers]);

  return (
    <div className="relative h-full w-full">
      <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-[11px] text-muted-foreground">
        {indicatorSettings.volume.enabled && <span>{t("training.indicator.volume")}</span>}

        {indicatorSettings.ma.enabled &&
          indicatorSettings.ma.lines.map((line) => {
            const prefix =
              indicatorSettings.ma.type === "EMA"
                ? "EMA"
                : indicatorSettings.ma.type === "WMA"
                  ? "WMA"
                  : "MA";

            return (
              <span key={line.period} style={{ color: line.color }}>
                {prefix}
                {line.period}
              </span>
            );
          })}

        {showRsi && (
          <span className="text-orange-400">
            RSI{indicatorSettings.rsi.period}
          </span>
        )}

        {showMacd && (
          <span className="text-sky-400">
            MACD {indicatorSettings.macd.fastPeriod}{" "}
            {indicatorSettings.macd.slowPeriod}{" "}
            {indicatorSettings.macd.signalPeriod}
          </span>
        )}

        {indicatorSettings.bollinger.enabled && (
          <span style={{ color: indicatorSettings.bollinger.upperColor }}>
            BB {indicatorSettings.bollinger.period}
          </span>
        )}
      </div>

      <div
        className="relative w-full"
        style={{
          height: mainHeight,
          overflow: decisionPointMarker?.plotBottomInset == null ? undefined : "hidden",
        }}
      >
        <div ref={mainContainerRef} className="h-full w-full" />
        {decisionPointMarker && decisionPointX != null && (
          <div
            data-decision-point-marker
            className="pointer-events-none absolute top-0 z-10 border-l-[3px] border-dashed border-emerald-400"
            style={{
              left: decisionPointX,
              bottom: decisionPointMarker.plotBottomInset ?? 0,
            }}
          >
            <span className="absolute right-3 top-3 whitespace-nowrap rounded-md border border-emerald-300/60 bg-[#08110d]/95 px-3 py-2 text-[16px] font-bold tracking-[0.08em] text-emerald-200 shadow-lg shadow-black/40">
              {decisionPointMarker.label}
            </span>
          </div>
        )}
        {showDrawingToolbar && drawingEditingEnabled && (
          <DrawingToolbar
            tool={drawingTool}
            onSelectTool={(nextTool) => onSelectDrawingTool?.(nextTool)}
            onDelete={() => onDeleteSelectedDrawing?.()}
            canDelete={canDeleteDrawing}
            onClear={() => onClearDrawings?.()}
            canClear={canClearDrawings}
            collapsed={drawingRailCollapsed}
            onToggleCollapsed={() => onToggleDrawingRail?.()}
          />
        )}
        {drawingChartReady && (
          <DrawingOverlay
            chart={drawingChart}
            candleSeries={drawingCandleSeries}
            chartId={chartId}
            drawings={drawings}
            tool={drawingTool}
            pendingDrawing={pendingDrawing}
            selectedDrawing={selectedDrawing}
            onAddPoint={(targetChartId, point) =>
              onAddDrawingPoint?.(targetChartId, point)
            }
            onCommitText={(value) => onCommitDrawingText?.(value) ?? false}
            onCancelDraft={() => onCancelDrawingDraft?.()}
            onSelectDrawing={(selection) => onSelectDrawing?.(selection)}
            editingEnabled={drawingEditingEnabled}
          />
        )}
      </div>

      {tooltip && (
        <div
          className="pointer-events-none absolute z-20 w-[150px] rounded-lg border border-border/50 bg-background/95 px-3 py-2 text-[11px] shadow-xl backdrop-blur"
          style={tooltipStyle}
        >
          {formatCandleTooltipDate(tooltip.candle.t, locale, dateDisplayMode, tooltip.candle.idx)}

          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-muted-foreground">
            <span>{t("training.chart.open")}</span>
            <span className="text-right text-foreground">
              {tooltip.candle.o.toLocaleString()}
            </span>

            <span>{t("training.chart.high")}</span>
            <span className="text-right text-red-400">
              {tooltip.candle.h.toLocaleString()}
            </span>

            <span>{t("training.chart.low")}</span>
            <span className="text-right text-blue-400">
              {tooltip.candle.l.toLocaleString()}
            </span>

            <span>{t("training.chart.close")}</span>
            <span className="text-right text-foreground">
              {tooltip.candle.c.toLocaleString()}
            </span>

            <span>{t("training.chart.volume")}</span>
            <span className="text-right text-foreground">
              {tooltip.candle.v.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {tradeTooltip && (
        <div
          className="pointer-events-none absolute z-30 w-[140px] rounded-lg border border-border/50 bg-background/95 px-3 py-2 text-[11px] shadow-xl backdrop-blur"
          style={tradeTooltipStyle}
        >
          <div
            className={
              tradeTooltip.trade.side === "BUY"
                ? "font-semibold text-green-400"
                : "font-semibold text-red-400"
            }
          >
            {tradeTooltip.trade.side}
            {(tradeTooltip.trade.count ?? 1) > 1
              ? ` ×${tradeTooltip.trade.count}`
              : ""}
          </div>

          <div className="mt-1 flex justify-between text-muted-foreground">
            <span>{t("training.chart.price")}</span>
            <span className="text-foreground">
              {tradeTooltip.trade.price.toLocaleString()}
            </span>
          </div>

          {tradeTooltip.trade.qty && (
            <div className="flex justify-between text-muted-foreground">
              <span>{t("training.chart.quantity")}</span>
              <span className="text-foreground">
                {t("training.chart.shares", { count: tradeTooltip.trade.qty })}
              </span>
            </div>
          )}
        </div>
      )}

      {showRsi && (
        <div className="mt-2 rounded-xl border border-border/40 bg-background/10 p-2">
          <div className="mb-1 px-1 text-[10px] text-muted-foreground">
            RSI {indicatorSettings.rsi.period}
          </div>
          <div
            ref={rsiContainerRef}
            className="w-full"
            style={{ height: subPaneHeight }}
          />
        </div>
      )}

      {showMacd && (
        <div className="mt-2 rounded-xl border border-border/40 bg-background/10 p-2">
          <div className="mb-1 px-1 text-[10px] text-muted-foreground">
            MACD {indicatorSettings.macd.fastPeriod}{" "}
            {indicatorSettings.macd.slowPeriod}{" "}
            {indicatorSettings.macd.signalPeriod}
          </div>
          <div
            ref={macdContainerRef}
            className="w-full"
            style={{ height: subPaneHeight }}
          />
        </div>
      )}
    </div>
  );
}
