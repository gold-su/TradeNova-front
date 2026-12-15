import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Eye, FastForward, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import CandleChart from "@/components/training/chart/CandleChart";
import { DEFAULT_INDICATORS } from "@/components/training/chart/indicator/indicatorDefaults";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/LanguageProvider";
import {
  advanceDemoVisibleCount,
  calculateDemoCloseChange,
  DEMO_CANDLES,
  DEMO_CASE_ID,
  DEMO_INITIAL_VISIBLE_COUNT,
  type DemoDecision,
  type DemoReason,
} from "@/lib/demo/demoCase";
import { trackLandingEvent } from "@/lib/landing/analytics";
import { BETA_WAITLIST_PATH } from "@/lib/publicBetaAccess";

type DemoPhase = "DECISION" | "PROGRESS" | "RESULT";

const DECISIONS: DemoDecision[] = ["BUY", "SELL", "HOLD"];
const REASONS: DemoReason[] = ["MOMENTUM", "SUPPORT", "WAIT_CONFIRMATION"];

const decisionKey: Record<DemoDecision, string> = {
  BUY: "demo.buy",
  SELL: "demo.sell",
  HOLD: "demo.hold",
};

const reasonKey: Record<DemoReason, string> = {
  MOMENTUM: "demo.reasonMomentum",
  SUPPORT: "demo.reasonSupport",
  WAIT_CONFIRMATION: "demo.reasonWait",
};

const demoIndicators = {
  ...DEFAULT_INDICATORS,
  ma: { ...DEFAULT_INDICATORS.ma, enabled: false },
  volume: { enabled: true },
};

function decisionTone(decision: DemoDecision, selected: boolean) {
  if (!selected) return "border-border/70 bg-background/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground";
  if (decision === "BUY") return "border-emerald-400/70 bg-emerald-400/10 text-emerald-300";
  if (decision === "SELL") return "border-red-400/70 bg-red-400/10 text-red-300";
  return "border-sky-400/70 bg-sky-400/10 text-sky-300";
}

export default function DemoPage() {
  const { language, t } = useI18n();
  const [phase, setPhase] = useState<DemoPhase>("DECISION");
  const [decision, setDecision] = useState<DemoDecision | null>(null);
  const [reason, setReason] = useState<DemoReason | null>(null);
  const [visibleCount, setVisibleCount] = useState(DEMO_INITIAL_VISIBLE_COUNT);
  const [runId, setRunId] = useState(1);
  const startedTracked = useRef(false);
  const completedTracked = useRef(false);

  useEffect(() => {
    if (startedTracked.current) return;
    startedTracked.current = true;
    trackLandingEvent("demo_started");
  }, []);

  const visibleCandles = useMemo(
    () => DEMO_CANDLES.slice(0, visibleCount),
    [visibleCount],
  );
  const result = useMemo(() => calculateDemoCloseChange(), []);
  const locale = language === "ko" ? "ko-KR" : "en-US";
  const formatPrice = (value: number) => new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

  const completeDemo = () => {
    setVisibleCount(DEMO_CANDLES.length);
    setPhase("RESULT");
    if (!completedTracked.current) {
      completedTracked.current = true;
      trackLandingEvent("demo_completed", { decision });
    }
  };

  const submitDecision = () => {
    if (!decision || !reason) return;
    setPhase("PROGRESS");
    trackLandingEvent("demo_decision_submitted", { decision });
  };

  const showNext = () => {
    const nextCount = advanceDemoVisibleCount(visibleCount);
    setVisibleCount(nextCount);
    if (nextCount === DEMO_CANDLES.length) completeDemo();
  };

  const restart = () => {
    setPhase("DECISION");
    setDecision(null);
    setReason(null);
    setVisibleCount(DEMO_INITIAL_VISIBLE_COUNT);
    setRunId((value) => value + 1);
    completedTracked.current = false;
  };

  return (
    <main className="min-h-[calc(100dvh-3.5rem)] bg-[#0B1215] text-[#F1F5F4]">
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold tracking-[0.17em] text-emerald-400">{t("demo.eyebrow")}</p>
          <h1 className="mt-3 break-keep text-3xl font-semibold tracking-tight sm:text-4xl">
            {t("demo.title")}
          </h1>
          <p className="mt-4 max-w-2xl break-keep text-sm leading-7 text-slate-300 sm:text-base">
            {t("demo.body")}
          </p>
          <p className="mt-4 inline-flex rounded-full border border-amber-300/25 bg-amber-300/[0.06] px-3 py-1.5 text-xs text-amber-200">
            {t("demo.fictionalNotice")}
          </p>
        </div>

        <ol className="mt-8 grid gap-2 text-xs sm:grid-cols-3" aria-label={t("demo.eyebrow")}>
          {["DECISION", "PROGRESS", "RESULT"].map((item, index) => {
            const phases: DemoPhase[] = ["DECISION", "PROGRESS", "RESULT"];
            const activeIndex = phases.indexOf(phase);
            return (
              <li
                key={item}
                className={`rounded-lg border px-3 py-2.5 font-medium ${index <= activeIndex ? "border-emerald-400/35 bg-emerald-400/[0.07] text-emerald-300" : "border-white/10 text-slate-500"}`}
              >
                {t(`demo.${index === 0 ? "stepOne" : index === 1 ? "stepTwo" : "stepThree"}`)}
              </li>
            );
          })}
        </ol>

        <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#101b1e] p-3 shadow-2xl shadow-black/20 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs font-semibold tracking-[0.13em] text-emerald-300">
                {phase === "RESULT"
                  ? t("demo.revealedIdentity", { caseId: DEMO_CASE_ID })
                  : t("demo.identityHidden")}
              </span>
              <span className="text-xs tabular-nums text-slate-400">
                {t("demo.progress", { visible: visibleCount, total: DEMO_CANDLES.length })}
              </span>
            </div>
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B1215]">
              <CandleChart
                chartId={90_000 + runId}
                candles={visibleCandles}
                height={420}
                indicatorSettings={demoIndicators}
                indicatorDisplayMode="COMPACT"
                dateDisplayMode="HIDDEN"
              />
            </div>
          </section>

          <aside className="rounded-2xl border border-white/10 bg-[#142327] p-5 sm:p-6">
            {phase === "DECISION" && (
              <>
                <p className="text-xs font-semibold tracking-[0.14em] text-emerald-300">{t("demo.stepOne")}</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">{t("demo.stepOneBody")}</p>
                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold">{t("demo.decisionPrompt")}</legend>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {DECISIONS.map((item) => (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={decision === item}
                        className={`min-h-11 rounded-lg border text-sm font-semibold transition ${decisionTone(item, decision === item)}`}
                        onClick={() => setDecision(item)}
                      >
                        {t(decisionKey[item])}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="mt-6">
                  <legend className="text-sm font-semibold">{t("demo.reasonPrompt")}</legend>
                  <div className="mt-3 grid gap-2">
                    {REASONS.map((item) => (
                      <button
                        key={item}
                        type="button"
                        aria-pressed={reason === item}
                        className={`rounded-lg border px-3 py-2.5 text-left text-sm transition ${reason === item ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-200" : "border-white/10 text-slate-300 hover:border-white/25"}`}
                        onClick={() => setReason(item)}
                      >
                        {t(reasonKey[item])}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <Button className="mt-6 h-11 w-full" disabled={!decision || !reason} onClick={submitDecision}>
                  {t("demo.submitDecision")} <ArrowRight />
                </Button>
              </>
            )}

            {phase === "PROGRESS" && decision && reason && (
              <>
                <p className="text-xs font-semibold tracking-[0.14em] text-emerald-300">{t("demo.stepTwo")}</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">{t("demo.stepTwoBody")}</p>
                <dl className="mt-6 space-y-4 rounded-xl border border-white/10 bg-black/10 p-4 text-sm">
                  <div><dt className="text-xs text-slate-500">{t("demo.yourDecision")}</dt><dd className="mt-1 font-semibold">{t(decisionKey[decision])}</dd></div>
                  <div><dt className="text-xs text-slate-500">{t("demo.yourReason")}</dt><dd className="mt-1 text-slate-200">{t(reasonKey[reason])}</dd></div>
                </dl>
                <div className="mt-6 grid gap-2">
                  <Button className="h-11" onClick={showNext} disabled={visibleCount >= DEMO_CANDLES.length}>
                    <FastForward /> {t("demo.next")}
                  </Button>
                  <Button className="h-11" variant="outline" onClick={completeDemo}>
                    <Eye /> {t("demo.revealResult")}
                  </Button>
                </div>
              </>
            )}

            {phase === "RESULT" && decision && reason && result && (
              <>
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" />
                  <p className="text-xs font-semibold tracking-[0.14em]">{t("demo.stepThree")}</p>
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-300">{t("demo.stepThreeBody")}</p>
                <dl className="mt-5 grid gap-3 text-sm">
                  <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-slate-500">{t("demo.yourDecision")}</dt><dd className="mt-1 font-semibold">{t(decisionKey[decision])}</dd></div>
                  <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-slate-500">{t("demo.yourReason")}</dt><dd className="mt-1 text-slate-200">{t(reasonKey[reason])}</dd></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-slate-500">{t("demo.decisionClose")}</dt><dd className="mt-1 tabular-nums">{formatPrice(result.decisionClose)}</dd></div>
                    <div className="rounded-lg border border-white/10 p-3"><dt className="text-xs text-slate-500">{t("demo.resultClose")}</dt><dd className="mt-1 tabular-nums">{formatPrice(result.resultClose)}</dd></div>
                  </div>
                  <div className="rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] p-3">
                    <dt className="text-xs text-slate-400">{t("demo.closeChange")}</dt>
                    <dd className={`mt-1 text-xl font-semibold tabular-nums ${result.closeChangePercent >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                      {result.closeChangePercent > 0 ? "+" : ""}{result.closeChangePercent.toFixed(2)}%
                    </dd>
                    <p className="mt-2 text-xs leading-5 text-slate-400">{t("demo.changeDisclaimer")}</p>
                  </div>
                </dl>
                <p className="mt-5 text-sm leading-6 text-slate-300">{t("demo.processReminder")}</p>
                <div className="mt-6 grid gap-2">
                  <Button className="h-11" asChild>
                    <Link
                      to={BETA_WAITLIST_PATH}
                      onClick={() => trackLandingEvent("demo_beta_cta_clicked")}
                    >
                      {t("demo.betaCta")} <ArrowRight />
                    </Link>
                  </Button>
                  <Button className="h-11" variant="outline" onClick={restart}>
                    <RotateCcw /> {t("demo.restart")}
                  </Button>
                </div>
              </>
            )}
          </aside>
        </div>

        <div className="mt-6 text-center">
          <Button variant="link" asChild><Link to="/">{t("demo.home")}</Link></Button>
        </div>
      </section>
    </main>
  );
}
