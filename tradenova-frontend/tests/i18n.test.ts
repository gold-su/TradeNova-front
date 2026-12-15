import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  persistLanguage,
  resolveBrowserLanguage,
  resolveInitialLanguage,
} from "../src/i18n/language.ts";
import { landingMessages } from "../src/i18n/resources/landing.ts";
import { trainingMessages } from "../src/i18n/resources/training.ts";
import {
  PUBLIC_BETA_SECTION_ID,
  PUBLIC_LANDING_NAV_ITEMS,
} from "../src/lib/landing/navigation.ts";

test("English remains the fallback when no valid preference or Korean browser locale exists", () => {
  assert.equal(DEFAULT_LANGUAGE, "en");
  assert.equal(resolveInitialLanguage(), "en");
  assert.equal(resolveInitialLanguage({ getItem: () => null }), "en");
  assert.equal(resolveInitialLanguage({ getItem: () => "ja" }, "ja-JP"), "en");
  assert.equal(resolveBrowserLanguage("en-US"), "en");
  assert.equal(resolveBrowserLanguage("ja-JP"), "en");
});

test("Korean browser locales select Korean only when no saved choice exists", () => {
  assert.equal(resolveInitialLanguage({ getItem: () => null }, "ko"), "ko");
  assert.equal(resolveInitialLanguage({ getItem: () => null }, "ko-KR"), "ko");
  assert.equal(resolveInitialLanguage({ getItem: () => null }, "KO-kr"), "ko");
});

test("a saved English or Korean preference overrides browser detection and persists", () => {
  assert.equal(resolveInitialLanguage({ getItem: () => "ko" }, "en-US"), "ko");
  assert.equal(resolveInitialLanguage({ getItem: () => "en" }, "ko-KR"), "en");

  const writes: Array<[string, string]> = [];
  persistLanguage({
    getItem: () => null,
    setItem: (key, value) => writes.push([key, value]),
  }, "ko");
  assert.deepEqual(writes, [[LANGUAGE_STORAGE_KEY, "ko"]]);
});

test("blocked storage safely falls back to the browser locale", () => {
  const blockedStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
  };

  assert.equal(resolveInitialLanguage(blockedStorage, "ko-KR"), "ko");
});

test("the document language is resolved before React mounts", () => {
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  const languageAssignment = main.indexOf("document.documentElement.lang = resolveInitialLanguage");
  const reactMount = main.indexOf("createRoot(");

  assert.ok(languageAssignment >= 0);
  assert.ok(reactMount > languageAssignment);
});

test("semantic resources contain natural EN and KO product copy", () => {
  assert.equal(trainingMessages.en.plan.currentView, "Current View");
  assert.equal(trainingMessages.ko.plan.currentView, "현재 관점");
  assert.equal(trainingMessages.en.chart.shares, "{count} shares");
  assert.equal(trainingMessages.ko.chart.shares, "{count}주");
});

test("public brand metadata uses DeciReps and the production domain", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
  const sitemap = readFileSync(new URL("../public/sitemap.xml", import.meta.url), "utf8");

  assert.equal(landingMessages.en.meta.title, "DeciReps | Train your trading decisions");
  assert.equal(landingMessages.ko.meta.title, "DeciReps | 투자 판단을 훈련하세요");
  assert.match(html, /<meta property="og:site_name" content="DeciReps" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/decireps\.com\/" \/>/);
  assert.match(robots, /https:\/\/decireps\.com\/sitemap\.xml/);
  assert.match(sitemap, /<loc>https:\/\/decireps\.com\/<\/loc>/);
});

test("official DeciReps SVG assets are wired without executable or remote dependencies", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const wordmark = readFileSync(
    new URL("../src/components/brand/BrandWordmark.tsx", import.meta.url),
    "utf8",
  );
  const assets = [
    "../src/assets/brand/decireps-logo.svg",
    "../src/assets/brand/decireps-symbol.svg",
    "../public/decireps-favicon.svg",
  ];

  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\/decireps-favicon\.svg" \/>/);
  assert.match(wordmark, /import decirepsSymbol from "@\/assets\/brand\/decireps-symbol\.svg"/);
  assert.doesNotMatch(wordmark, /bg-\[#F1F5F4\]|rounded-md|px-1|py-0\.5/);

  for (const path of assets) {
    const svg = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(svg, /<svg\b[^>]*\bviewBox="[^"]+"/);
    assert.doesNotMatch(svg, /<script\b|<foreignObject\b|(?:xlink:)?href\s*=|\son[a-z]+\s*=|@font-face|font-family/i);
  }
});

test("public landing navigation exposes only working training preview and FAQ anchors", () => {
  const homePage = readFileSync(new URL("../src/pages/HomePage.tsx", import.meta.url), "utf8");

  assert.deepEqual(PUBLIC_LANDING_NAV_ITEMS, [
    { sectionId: "product-preview", labelKey: "landing.nav.preview" },
    { sectionId: "faq", labelKey: "landing.nav.faq" },
  ]);
  for (const { sectionId } of PUBLIC_LANDING_NAV_ITEMS) {
    assert.match(homePage, new RegExp(`id=["']${sectionId}["']`));
  }
  assert.equal(landingMessages.en.nav.preview, "Training preview");
  assert.equal(landingMessages.ko.nav.preview, "훈련 화면");
  assert.equal(landingMessages.en.nav.faq, "FAQ");
  assert.equal(landingMessages.ko.nav.faq, "FAQ");
});

test("header beta calls to action target the real waitlist section", () => {
  const appHeader = readFileSync(new URL("../src/components/layout/AppHeader.tsx", import.meta.url), "utf8");
  const homePage = readFileSync(new URL("../src/pages/HomePage.tsx", import.meta.url), "utf8");

  assert.equal(PUBLIC_BETA_SECTION_ID, "beta-apply");
  assert.match(homePage, /id=\{PUBLIC_BETA_SECTION_ID\}/);
  assert.equal(
    appHeader.match(/handleLandingSectionClick\(event, PUBLIC_BETA_SECTION_ID\)/g)?.length,
    2,
  );
});

test("localized labels never mutate API enum values", () => {
  const payload = {
    side: "BUY" as const,
    planRelation: "FOLLOWED_PLAN" as const,
  };
  assert.equal(trainingMessages.en.relation.followed, "Followed the plan");
  assert.equal(trainingMessages.ko.relation.followed, "계획대로");
  assert.deepEqual(payload, { side: "BUY", planRelation: "FOLLOWED_PLAN" });
});

test("the app document opts out of browser translation without changing its default language", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

  assert.match(html, /<html lang="en" translate="no" class="notranslate">/);
  assert.match(html, /<meta name="google" content="notranslate" \/>/);
});
