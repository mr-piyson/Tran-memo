import { useNavigate, useParams, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  CoinsIcon,
  DatabaseIcon,
  Settings2Icon,
  TagsIcon,
  type LucideIcon,
} from "lucide-react";
import { BackIcon, NextIcon } from "@/components/shared/DirectionalIcons";
import { CategoryManager } from "@/features/category/CategoryManager";
import { SyncSettings } from "@/features/setting/SyncSettings";
import { headerClass, headerSubClass, headerTitleClass } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCategories } from "@/hooks/use-categories";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import { isTauri, STORAGE_KEY, type AppSettings } from "@/lib/db/store";
import { DATE_FORMATS, formatDate } from "@/lib/format/date";
import { formatAmount } from "@/lib/format/money";
import { useUIStore } from "@/store/ui";

interface SettingsSection {
  key: string;
  title: string;
  description: string;
  icon: LucideIcon;
  summary: string;
}

const SECTIONS: SettingsSection[] = [
  {
    key: "general",
    title: "General",
    description: "How dates and layout are displayed throughout the app.",
    icon: Settings2Icon,
    summary: "Date format · Layout direction",
  },
  {
    key: "categories",
    title: "Ledger categories",
    description: "Classify invoice lines with your own categories.",
    icon: TagsIcon,
    summary: "Add, rename, archive and delete",
  },
  {
    key: "amounts",
    title: "Amounts",
    description: "The single currency used by the ledger.",
    icon: CoinsIcon,
    summary: "BHD · 3 decimal places",
  },
  {
    key: "data",
    title: "Data",
    description: "Where the ledger is stored on this device.",
    icon: DatabaseIcon,
    summary: "Local storage · Sync · Trash",
  },
];

/** Android-style settings: a list of panels, each opening its own screen. */
export default function SettingsPage() {
  const params = useParams({ strict: false }) as { section?: string };
  const section = SECTIONS.find((item) => item.key === params.section);
  return section ? <SettingsDetail section={section} /> : <SettingsHome />;
}

function SettingsHome() {
  const navigate = useNavigate();
  const { data: settings } = useSettings();
  const { data: categories } = useCategories();

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={headerTitleClass}>Settings</div>
          <div className={headerSubClass}>Preferences for this device</div>
        </div>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto p-4 pb-10">
        <p className="px-1 text-xs text-muted-foreground">
          Pick a panel to change how the ledger behaves.
        </p>
        <Card size="sm" className="overflow-hidden">
          <div className="divide-y divide-border">
            {SECTIONS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  void navigate({
                    to: "/settings/$section",
                    params: { section: item.key },
                  })
                }
                className="flex w-full items-center gap-3 px-3.5 py-3 text-start transition-colors hover:bg-overlay-hover"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-foreground [&_svg]:size-[18px]">
                  <item.icon />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {item.key === "general"
                      ? `${settings?.dateFormat ?? "DD/MM/YYYY"} · ${settings?.direction ?? "ltr"}`
                      : item.key === "categories"
                        ? `${categories?.length ?? 0} ${categories?.length === 1 ? "category" : "categories"}`
                        : item.summary}
                  </span>
                </span>
                <NextIcon className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </Card>
      </div>
    </section>
  );
}

function SettingsDetail({ section }: { section: SettingsSection }) {
  const navigate = useNavigate();
  const router = useRouter();
  const back = () => {
    // A deep link can open a panel with no history to pop; still go back.
    if (router.history.canGoBack()) router.history.back();
    else void navigate({ to: "/settings" });
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back to settings" onClick={back}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={headerTitleClass}>{section.title}</div>
          <div className={headerSubClass}>{section.description}</div>
        </div>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto p-4 pb-10">
        {section.key === "general" && <GeneralSettings />}
        {section.key === "categories" && <CategorySettings />}
        {section.key === "amounts" && <AmountSettings />}
        {section.key === "data" && <DataSettings />}
      </div>
    </section>
  );
}

function SettingRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 py-1">
      <div>
        <div className="text-xs font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function GeneralSettings() {
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  const current: AppSettings = settings ?? { dateFormat: "DD/MM/YYYY", direction: "ltr" };

  return (
    <Card size="sm">
      <CardContent className="flex flex-col divide-y divide-border">
        <SettingRow label="Date format" hint="Used in lists, invoice details and reports.">
          <Select
            items={DATE_FORMATS.map((format) => ({ label: format, value: format }))}
            value={current.dateFormat}
            onValueChange={(value) =>
              value && updateSettings.mutate({ dateFormat: value as AppSettings["dateFormat"] })
            }
          >
            <SelectTrigger id="date-format" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectGroup>
                {DATE_FORMATS.map((format) => (
                  <SelectItem key={format} value={format}>
                    {format} — {formatDate("2026-01-28T12:00:00", format)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </SettingRow>

        <SettingRow label="Layout direction" hint="Mirrors the interface for right-to-left languages.">
          <ToggleGroup
            value={[current.direction]}
            onValueChange={(values) => {
              const next = values[0];
              if (next === "ltr" || next === "rtl") updateSettings.mutate({ direction: next });
            }}
            variant="outline"
            size="sm"
            aria-label="Layout direction"
            className="w-fit"
          >
            <ToggleGroupItem value="ltr">LTR</ToggleGroupItem>
            <ToggleGroupItem value="rtl">RTL</ToggleGroupItem>
          </ToggleGroup>
        </SettingRow>
      </CardContent>
    </Card>
  );
}

function CategorySettings() {
  return (
    <Card size="sm">
      <CardContent>
        <CategoryManager />
      </CardContent>
    </Card>
  );
}

function AmountSettings() {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-3 text-xs text-muted-foreground">
        <p>
          All amounts are Bahraini dinar. One dinar equals 1000 fils, so values are stored with three
          decimal places and no currency selector is needed.
        </p>
        <div className="flex items-center justify-between rounded-[9px] border-2 border-surface-sunken bg-card px-3 py-2 text-foreground">
          <span>Example</span>
          <span className="tabular-nums">{formatAmount(12345)}</span>
        </div>
        <p>The line composer accepts values like 12.500 and displays them as 12.500 BD.</p>
      </CardContent>
    </Card>
  );
}

function DataSettings() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const requestConfirm = useUIStore((state) => state.requestConfirm);
  const setError = useUIStore((state) => state.setError);
  const native = isTauri();

  function clearData() {
    requestConfirm({
      title: "Clear app data?",
      description: "All entities, invoices, lines, categories and settings on this device will be deleted.",
      confirmLabel: "Clear data",
      onConfirm: async () => {
        if (native) {
          setError("Use your OS app storage settings to clear the local database.");
          return;
        }
        localStorage.removeItem(STORAGE_KEY);
        queryClient.clear();
        await navigate({ to: "/", replace: true });
      },
    });
  }

  return (
    <>
      <Card size="sm">
        <CardContent className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            {native
              ? "Entities, invoices and settings are stored in a local SQLite database on this device."
              : "Browser preview data is stored in localStorage on this device."}
          </p>
          {!native && (
            <Button variant="destructive" size="sm" className="w-fit" onClick={clearData}>
              Clear browser preview data
            </Button>
          )}
        </CardContent>
      </Card>
      {native && (
        <Card size="sm">
          <SyncSettings />
        </Card>
      )}
    </>
  );
}
