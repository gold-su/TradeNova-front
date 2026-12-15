import { Languages } from "lucide-react";
import { useI18n } from "@/i18n/LanguageProvider";
import type { Language } from "@/i18n/resources";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <div
      className={cn(
        "inline-flex min-h-9 items-center gap-0.5 rounded-md border border-border/70 bg-background/60 p-1 shadow-sm",
        compact && "mb-3 w-full self-stretch",
      )}
      role="group"
      aria-label={t("common.changeLanguage")}
    >
      <Languages className="mx-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {(["en", "ko"] as const).map((option) => (
        <button
          key={option}
          type="button"
          lang={option}
          aria-label={option === "en" ? "English" : "한국어"}
          aria-pressed={language === option}
          className={cn(
            "inline-flex min-h-8 min-w-10 items-center justify-center rounded px-2.5 text-xs font-semibold transition",
            compact && "flex-1 px-4",
            language === option
              ? "bg-primary/15 text-primary"
              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
          onClick={() => setLanguage(option as Language)}
        >
          {option === "en" ? "EN" : "한국어"}
        </button>
      ))}
    </div>
  );
}
