import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  Maximize2,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { toPng } from "html-to-image";
import { useSearchParams } from "react-router-dom";
import {
  contentStudioApi,
  type BlindContentCase,
  type ContentCaseMetadata,
  type RevealedContentCase,
} from "@/api/contentStudioApi";
import { BrandWordmark } from "@/components/brand/BrandWordmark";
import CandleChart from "@/components/training/chart/CandleChart";
import { DEFAULT_INDICATORS } from "@/components/training/chart/indicator/indicatorDefaults";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/LanguageProvider";
import {
  CONTENT_CAPTURE_HEIGHT,
  CONTENT_CAPTURE_WIDTH,
  CONTENT_PREVIEW_MAX_WIDTH,
  createContentCaptureFilename,
  inspectContentCandleQuality,
  previewScaleForWidth,
} from "@/lib/admin/contentCapture";
import {
  calculateContentOutcomeMetrics,
  DEFAULT_CONTENT_STUDIO_INDICATORS,
  decisionPointIndex,
  selectedContentStudioMaPeriods,
  shiftedVisibleIndex,
  toBlindChartCandles,
  toBlindIndicatorCandles,
  toRevealedChartCandles,
  toRevealedIndicatorCandles,
  type ContentStudioIndicatorToggles,
} from "@/lib/admin/contentStudio";
import type { IndicatorSettings } from "@/types/training";

type CaptureFrameProps = {
  contentCase: BlindContentCase | null;
  reveal: RevealedContentCase | null;
  contentNumber: number;
  indicatorSettings: IndicatorSettings;
};

const CaptureFrame = forwardRef<HTMLDivElement, CaptureFrameProps>(function CaptureFrame(
  { contentCase, reveal, contentNumber, indicatorSettings },
  ref,
) {
  const { t } = useI18n();
  const candles = useMemo(() => {
    if (reveal) return toRevealedChartCandles(reveal);
    return contentCase ? toBlindChartCandles(contentCase) : [];
  }, [contentCase, reveal]);
  const indicatorCandles = useMemo(() => {
    if (reveal) return toRevealedIndicatorCandles(reveal);
    return contentCase ? toBlindIndicatorCandles(contentCase) : [];
  }, [contentCase, reveal]);
  const contentLabel = String(Math.max(1, contentNumber)).padStart(3, "0");

  return (
    <div
      ref={ref}
      data-capture-frame
      className="relative overflow-hidden bg-[#090d0c] text-white"
      style={{ width: CONTENT_CAPTURE_WIDTH, height: CONTENT_CAPTURE_HEIGHT }}
    >
      <div className="flex h-full flex-col px-7 py-7">
        <header className="flex h-12 shrink-0 items-center justify-between gap-6">
          <BrandWordmark className="gap-2 text-[24px] [&>img]:h-9 [&>img]:w-9" />
          <div className="flex items-center gap-4 text-right">
            <span className="text-[13px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
              {t(reveal ? "admin.studio.revealed" : "admin.studio.blind")}
            </span>
            <span className="text-[20px] font-semibold tabular-nums text-zinc-200">#{contentLabel}</span>
          </div>
        </header>

        <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1311]">
          {candles.length > 0 ? (
            <CandleChart
              chartId={contentNumber * 10_000 + (reveal ? 9_999 : contentCase?.visibleThroughIndex ?? 0)}
              candles={candles}
              indicatorCandles={indicatorCandles}
              height={1190}
              dateDisplayMode={reveal ? "ACTUAL" : "HIDDEN"}
              indicatorSettings={indicatorSettings}
              decisionPointMarker={contentCase ? {
                candleIndex: decisionPointIndex(contentCase),
                label: t("admin.studio.decisionPoint"),
                plotBottomInset: 32,
              } : undefined}
            />
          ) : (
            <div className="grid h-[1190px] place-items-center px-12 text-center text-xl text-zinc-500">
              {t("admin.studio.empty")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

function CapturePreview({
  captureRef,
  contentCase,
  reveal,
  contentNumber,
  indicatorSettings,
  maxWidth = CONTENT_PREVIEW_MAX_WIDTH,
}: CaptureFrameProps & {
  captureRef: React.RefObject<HTMLDivElement | null>;
  maxWidth?: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [previewWidth, setPreviewWidth] = useState(0);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setPreviewWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = previewScaleForWidth(previewWidth);

  return (
    <div
      ref={hostRef}
      className="relative mx-auto w-full overflow-hidden rounded-xl border border-white/10 bg-[#090d0c] shadow-2xl shadow-black/30"
      style={{ maxWidth, aspectRatio: `${CONTENT_CAPTURE_WIDTH} / ${CONTENT_CAPTURE_HEIGHT}` }}
    >
      {scale > 0 && (
        <div
          style={{
            width: CONTENT_CAPTURE_WIDTH,
            height: CONTENT_CAPTURE_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          <CaptureFrame
            ref={captureRef}
            contentCase={contentCase}
            reveal={reveal}
            contentNumber={contentNumber}
            indicatorSettings={indicatorSettings}
          />
        </div>
      )}
    </div>
  );
}

function CopyableCaseInfo({
  label,
  value,
  copied,
  copyLabel,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  copyLabel: string;
  onCopy: () => void;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border/50 bg-background/40 px-3 py-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex min-w-0 items-center justify-between gap-2">
        <span className="min-w-0 select-text break-all text-sm font-medium text-foreground">{value}</span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0"
          aria-label={`${copyLabel}: ${label}`}
          title={copyLabel}
          onClick={onCopy}
        >
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
          <span className="sr-only">{copied ? "✓" : copyLabel}</span>
        </Button>
      </dd>
    </div>
  );
}

function formatMetricNumber(value: number, language: "en" | "ko", currency: string) {
  return new Intl.NumberFormat(language === "ko" ? "ko-KR" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value) + " " + currency;
}

function formatPercent(value: number, signed = false) {
  const normalized = Math.abs(value) < 0.005 ? 0 : value;
  const prefix = signed && normalized > 0 ? "+" : "";
  return prefix + normalized.toFixed(2) + "%";
}

export default function ContentStudioPage() {
  const { language, t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const captureMode = searchParams.get("capture") === "1";
  const [contentCase, setContentCase] = useState<BlindContentCase | null>(null);
  const [reveal, setReveal] = useState<RevealedContentCase | null>(null);
  const [metadata, setMetadata] = useState<ContentCaseMetadata | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataFailed, setMetadataFailed] = useState(false);
  const [copiedMetadataField, setCopiedMetadataField] = useState("");
  const [caseKeyInput, setCaseKeyInput] = useState("");
  const [contentNumber, setContentNumber] = useState(1);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [indicatorToggles, setIndicatorToggles] =
    useState<ContentStudioIndicatorToggles>({
      ...DEFAULT_CONTENT_STUDIO_INDICATORS,
    });
  const initiallyLoaded = useRef(false);
  const captureFrameRef = useRef<HTMLDivElement | null>(null);
  const caseNumbersRef = useRef(new Map<string, number>());
  const nextContentNumberRef = useRef(1);

  const indicatorSettings = useMemo(
    (): IndicatorSettings => {
      const periods = new Set(selectedContentStudioMaPeriods(indicatorToggles));
      return {
        ...DEFAULT_INDICATORS,
        volume: { enabled: indicatorToggles.volume },
        ma: {
          ...DEFAULT_INDICATORS.ma,
          enabled: periods.size > 0,
          lines: DEFAULT_INDICATORS.ma.lines
            .filter((line) => periods.has(line.period))
            .map((line) => ({ ...line, width: 2 as const })),
        },
        bollinger: { ...DEFAULT_INDICATORS.bollinger },
        ichimoku: { ...DEFAULT_INDICATORS.ichimoku },
        volumeProfile: { ...DEFAULT_INDICATORS.volumeProfile },
        rsi: { ...DEFAULT_INDICATORS.rsi, enabled: indicatorToggles.rsi },
        macd: { ...DEFAULT_INDICATORS.macd },
      };
    },
    [indicatorToggles],
  );

  const applyCase = useCallback((
    nextCase: BlindContentCase,
    preserveReveal = false,
  ) => {
    let assignedNumber = caseNumbersRef.current.get(nextCase.caseKey);
    if (assignedNumber == null) {
      assignedNumber = nextContentNumberRef.current;
      caseNumbersRef.current.set(nextCase.caseKey, assignedNumber);
      nextContentNumberRef.current += 1;
    }
    setContentNumber(assignedNumber);
    setContentCase(nextCase);
    setMetadata(null);
    setMetadataFailed(false);
    setCopiedMetadataField("");
    setCaseKeyInput(nextCase.caseKey);
    setReveal((current) => (
      preserveReveal && current?.caseKey === nextCase.caseKey ? current : null
    ));
    setError("");
    setDownloaded(false);
  }, []);

  const loadRandom = useCallback(async () => {
    setBusy(true);
    try { applyCase(await contentStudioApi.randomCase()); }
    catch { setError(t("admin.studio.failed")); }
    finally { setBusy(false); }
  }, [applyCase, t]);

  useEffect(() => {
    if (initiallyLoaded.current) return;
    initiallyLoaded.current = true;
    void loadRandom();
  }, [loadRandom]);

  useEffect(() => {
    if (!contentCase) {
      setMetadata(null);
      setMetadataFailed(false);
      return;
    }

    let active = true;
    setMetadata(null);
    setMetadataLoading(true);
    setMetadataFailed(false);
    void contentStudioApi.getMetadata(
      contentCase.caseKey,
      contentCase.visibleThroughIndex,
    ).then((nextMetadata) => {
      if (active) setMetadata(nextMetadata);
    }).catch(() => {
      if (active) setMetadataFailed(true);
    }).finally(() => {
      if (active) setMetadataLoading(false);
    });

    return () => {
      active = false;
    };
  }, [contentCase]);

  useEffect(() => {
    if (!captureMode) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSearchParams({}, { replace: true });
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [captureMode, setSearchParams]);

  const loadCase = async (
    caseKey: string,
    throughIndex?: number,
    preserveReveal = false,
  ) => {
    const key = caseKey.trim();
    if (!key) return;
    setBusy(true);
    try {
      applyCase(
        await contentStudioApi.loadCase(key, throughIndex),
        preserveReveal,
      );
    }
    catch { setError(t("admin.studio.failed")); }
    finally { setBusy(false); }
  };

  const moveBy = (steps: -5 | -1 | 1 | 5) => {
    if (!contentCase) return;
    void loadCase(
      contentCase.caseKey,
      shiftedVisibleIndex(contentCase, steps),
      true,
    );
  };

  const toggleIndicator = (key: keyof ContentStudioIndicatorToggles) => {
    setIndicatorToggles((current) => ({
      ...current,
      [key]: !current[key],
    }));
    setDownloaded(false);
  };

  const revealCase = async () => {
    if (!contentCase) return;
    setBusy(true);
    try {
      setReveal(await contentStudioApi.reveal(contentCase.caseKey));
      setDownloaded(false);
      setError("");
    } catch {
      setError(t("admin.studio.failed"));
    } finally {
      setBusy(false);
    }
  };

  const copyCaseKey = async () => {
    if (!contentCase) return;
    try {
      await navigator.clipboard.writeText(contentCase.caseKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError(t("admin.studio.failed"));
    }
  };

  const copyMetadataValue = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedMetadataField(field);
      window.setTimeout(() => setCopiedMetadataField(""), 1500);
    } catch {
      setError(t("admin.studio.failed"));
    }
  };

  const savePng = async () => {
    const frame = captureFrameRef.current;
    if (!frame || !contentCase) return;
    setExporting(true);
    setDownloaded(false);
    setError("");
    try {
      await document.fonts.ready;
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const dataUrl = await toPng(frame, {
        width: CONTENT_CAPTURE_WIDTH,
        height: CONTENT_CAPTURE_HEIGHT,
        pixelRatio: 1,
        cacheBust: true,
        backgroundColor: "#090d0c",
      });
      const anchor = document.createElement("a");
      anchor.download = createContentCaptureFilename(contentNumber, Boolean(reveal));
      anchor.href = dataUrl;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setDownloaded(true);
    } catch {
      setError(t("admin.studio.pngFailed"));
    } finally {
      setExporting(false);
    }
  };

  const quality = useMemo(
    () => inspectContentCandleQuality(reveal?.candles ?? contentCase?.candles ?? []),
    [contentCase, reveal],
  );
  const indicatorWarmupCount = (
    reveal?.indicatorWarmupCandles
    ?? contentCase?.indicatorWarmupCandles
    ?? []
  ).length;
  const outcomeMetrics = useMemo(
    () => (reveal ? calculateContentOutcomeMetrics(reveal) : null),
    [reveal],
  );

  if (captureMode) {
    return (
      <main className="min-h-dvh bg-black p-0 sm:p-6">
        <p className="sr-only">{t("admin.studio.exitCapture")}</p>
        <CapturePreview
          captureRef={captureFrameRef}
          contentCase={contentCase}
          reveal={reveal}
          contentNumber={contentNumber}
          indicatorSettings={indicatorSettings}
          maxWidth={CONTENT_CAPTURE_WIDTH}
        />
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-background px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <BrandWordmark className="text-xl" />
            <h1 className="mt-5 text-2xl font-semibold">{t("admin.studio.title")}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{t("admin.studio.subtitle")}</p>
          </div>
          <LanguageSwitcher />
        </header>

        <section className="mt-6 rounded-xl border border-border/60 bg-card/40 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void loadRandom()} disabled={busy || exporting}><RefreshCw />{t("admin.studio.random")}</Button>
            <Button variant="outline" onClick={() => moveBy(-5)} disabled={busy || exporting || !contentCase || contentCase.visibleThroughIndex <= contentCase.analysisBars - 1}><SkipBack />{t("admin.studio.backFive")}</Button>
            <Button variant="outline" onClick={() => moveBy(-1)} disabled={busy || exporting || !contentCase || contentCase.visibleThroughIndex <= contentCase.analysisBars - 1}><SkipBack />{t("admin.studio.backOne")}</Button>
            <Button variant="outline" onClick={() => moveBy(1)} disabled={busy || exporting || !contentCase || contentCase.atEnd}><SkipForward />{t("admin.studio.nextOne")}</Button>
            <Button variant="outline" onClick={() => moveBy(5)} disabled={busy || exporting || !contentCase || contentCase.atEnd}><SkipForward />{t("admin.studio.nextFive")}</Button>
            <Button variant="outline" onClick={() => contentCase && void loadCase(contentCase.caseKey, undefined, true)} disabled={busy || exporting || !contentCase}><RotateCcw />{t("admin.studio.reset")}</Button>
            <Button variant="outline" onClick={() => void revealCase()} disabled={busy || exporting || !contentCase}><Eye />{t("admin.studio.reveal")}</Button>
            <Button variant="secondary" onClick={() => setSearchParams({ capture: "1" })} disabled={!contentCase || exporting}><Maximize2 />{t("admin.studio.capture")}</Button>
            <Button onClick={() => void savePng()} disabled={busy || exporting || !contentCase}>
              <Download />
              {t(exporting ? "admin.studio.savingPng" : reveal ? "admin.studio.saveRevealedPng" : "admin.studio.savePng")}
            </Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/50 pt-4">
            <span className="mr-1 text-xs font-semibold text-muted-foreground">
              {t("admin.studio.indicators")}
            </span>
            {([
              ["sma5", "SMA 5"],
              ["sma20", "SMA 20"],
              ["sma60", "SMA 60"],
              ["volume", t("admin.studio.volume")],
              ["rsi", "RSI"],
            ] as Array<[keyof ContentStudioIndicatorToggles, string]>).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={indicatorToggles[key] ? "secondary" : "outline"}
                aria-pressed={indicatorToggles[key]}
                onClick={() => toggleIndicator(key)}
                disabled={busy || exporting}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Input aria-label={t("admin.studio.caseKey")} value={caseKeyInput} onChange={(event) => setCaseKeyInput(event.target.value)} placeholder={t("admin.studio.caseKeyPlaceholder")} className="font-mono text-xs" />
            <Button variant="outline" onClick={() => void loadCase(caseKeyInput)} disabled={busy || exporting || !caseKeyInput.trim()}>{t("admin.studio.load")}</Button>
            <Button variant="ghost" onClick={() => void copyCaseKey()} disabled={!contentCase || exporting}><Copy />{t(copied ? "admin.studio.copied" : "admin.studio.copy")}</Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t("admin.studio.pngHint")}</p>
          {downloaded && <p className="mt-2 text-sm text-emerald-400" role="status">{t("admin.studio.pngSaved")}</p>}
          {(quality.invalidOhlc || quality.possibleCorporateAction) && (
            <p className="mt-3 flex items-start gap-2 text-sm text-amber-300" role="status">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {t(quality.invalidOhlc ? "admin.studio.invalidOhlc" : "admin.studio.possibleAdjustment", {
                ratio: quality.maxCloseJumpRatio.toFixed(2),
              })}
            </p>
          )}
          {contentCase && indicatorWarmupCount < 120 && (
            <p className="mt-3 flex items-start gap-2 text-sm text-amber-300" role="status">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {t("admin.studio.insufficientWarmup", { count: indicatorWarmupCount })}
            </p>
          )}
          {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
          {busy && <p className="mt-3 text-xs text-muted-foreground" role="status">{t("admin.studio.loading")}</p>}
        </section>

        <section className="mt-6">
          <div className="mb-3 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{t("admin.studio.previewLabel")}</p>
          </div>
          <CapturePreview
            captureRef={captureFrameRef}
            contentCase={contentCase}
            reveal={reveal}
            contentNumber={contentNumber}
            indicatorSettings={indicatorSettings}
          />
        </section>

        <section
          data-admin-case-info
          className="mx-auto mt-6 max-w-3xl rounded-xl border border-border/60 bg-card/40 p-4"
          aria-labelledby="admin-case-info-title"
        >
          <div>
            <h2 id="admin-case-info-title" className="text-base font-semibold">
              {t("admin.studio.caseInfoTitle")}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("admin.studio.caseInfoDescription")}
            </p>
          </div>
          {metadataLoading && (
            <p className="mt-4 text-sm text-muted-foreground" role="status">
              {t("admin.studio.caseInfoLoading")}
            </p>
          )}
          {metadataFailed && (
            <p className="mt-4 text-sm text-destructive" role="alert">
              {t("admin.studio.caseInfoFailed")}
            </p>
          )}
          {metadata && (
            <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ["name", t("admin.studio.companyName"), metadata.name],
                ["ticker", t("admin.studio.ticker"), metadata.ticker],
                ["market", t("admin.studio.market"), metadata.market],
                ["decisionDate", t("admin.studio.decisionDate"), metadata.decisionDate],
                ["currentDate", t("admin.studio.currentDate"), metadata.currentDate],
                ["endDate", t("admin.studio.endDate"), metadata.endDate],
              ] as const).map(([field, label, value]) => (
                <CopyableCaseInfo
                  key={field}
                  label={label}
                  value={value}
                  copied={copiedMetadataField === field}
                  copyLabel={t(copiedMetadataField === field ? "admin.studio.copied" : "admin.studio.copy")}
                  onCopy={() => void copyMetadataValue(field, value)}
                />
              ))}
            </dl>
          )}
          {reveal && (
            <div className="mt-6 border-t border-border/50 pt-5">
              <h3 className="text-sm font-semibold">{t("admin.studio.outcomeMetricsTitle")}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {t("admin.studio.outcomeMetricsDescription")}
              </p>
              {outcomeMetrics ? (
                <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {([
                    [
                      "closeChangePercent",
                      t("admin.studio.closeChangePercent"),
                      formatPercent(outcomeMetrics.closeChangePercent, true),
                    ],
                    [
                      "declineFromDecisionPercent",
                      t("admin.studio.declineFromDecisionPercent"),
                      formatPercent(outcomeMetrics.declineFromDecisionPercent),
                    ],
                    [
                      "decisionClose",
                      t("admin.studio.decisionClose"),
                      formatMetricNumber(outcomeMetrics.decisionClose, language, reveal.currency),
                    ],
                    [
                      "resultClose",
                      t("admin.studio.resultClose"),
                      formatMetricNumber(outcomeMetrics.resultClose, language, reveal.currency),
                    ],
                    [
                      "tradingDays",
                      t("admin.studio.tradingDays"),
                      t("admin.studio.tradingDaysValue", { count: outcomeMetrics.tradingDays }),
                    ],
                    [
                      "lowestLow",
                      t("admin.studio.lowestLow"),
                      formatMetricNumber(outcomeMetrics.lowestLow, language, reveal.currency),
                    ],
                    [
                      "lowestLowDate",
                      t("admin.studio.lowestLowDate"),
                      outcomeMetrics.lowestLowDate,
                    ],
                  ] as const).map(([field, label, value]) => (
                    <CopyableCaseInfo
                      key={field}
                      label={label}
                      value={value}
                      copied={copiedMetadataField === field}
                      copyLabel={t(copiedMetadataField === field ? "admin.studio.copied" : "admin.studio.copy")}
                      onCopy={() => void copyMetadataValue(field, value)}
                    />
                  ))}
                </dl>
              ) : (
                <p className="mt-4 text-sm text-amber-300" role="status">
                  {t("admin.studio.outcomeMetricsUnavailable")}
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
