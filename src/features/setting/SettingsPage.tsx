import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, DatabaseIcon, LanguagesIcon, Settings2Icon, TagsIcon } from "lucide-react";
import { CategoryManager } from "@/features/category/CategoryManager";
import { headerClass, headerSubClass, headerTitleClass } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import { isTauri, STORAGE_KEY, type AppSettings } from "@/lib/db/store";
import { DATE_FORMATS, formatDate } from "@/lib/format/date";
import { useUIStore } from "@/store/ui";

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start gap-3">
        <span className="mt-0.5 grid size-8 place-items-center rounded-lg bg-secondary [&_svg]:size-4">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: settings } = useSettings();
  const updateSettings = useUpdateSettings();
  const requestConfirm = useUIStore((state) => state.requestConfirm);
  const setError = useUIStore((state) => state.setError);
  const current: AppSettings = settings ?? { dateFormat: "DD/MM/YYYY", direction: "ltr" };

  function clearData() {
    requestConfirm({
      title: "Clear app data?",
      description: "All entities, invoices, lines, categories and settings on this device will be deleted.",
      confirmLabel: "Clear data",
      onConfirm: async () => {
        if (isTauri()) {
          setError("Use your OS app storage settings to clear the local database.");
          return;
        }
        localStorage.removeItem(STORAGE_KEY);
        useUIStore.setState({ lastSelection: null });
        queryClient.clear();
        await navigate({ to: "/", replace: true });
      },
    });
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
          <ArrowLeftIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={headerTitleClass}>Settings</div>
          <div className={headerSubClass}>Appearance, categories and data</div>
        </div>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto p-4 pb-10">
        <Section
          icon={<Settings2Icon />}
          title="General"
          description="How dates and layout are displayed throughout the app."
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="date-format" className="text-xs font-medium">
                Date format
              </label>
              <Select
                items={DATE_FORMATS.map((format) => ({ label: format, value: format }))}
                value={current.dateFormat}
                onValueChange={(value) =>
                  value &&
                  updateSettings.mutate({ dateFormat: value as AppSettings["dateFormat"] })
                }
              >
                <SelectTrigger id="date-format" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectGroup>
                    {DATE_FORMATS.map((format) => (
                      <SelectItem key={format} value={format}>
                        {format} — {formatDate("2026-01-28T00:00:00.000Z", format)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium">Layout direction</span>
              <ToggleGroup
                value={[current.direction]}
                onValueChange={(values) => {
                  const next = values[0];
                  if (next === "ltr" || next === "rtl") {
                    updateSettings.mutate({ direction: next });
                  }
                }}
                variant="outline"
                size="sm"
                aria-label="Layout direction"
                className="w-fit"
              >
                <ToggleGroupItem value="ltr">LTR</ToggleGroupItem>
                <ToggleGroupItem value="rtl">RTL</ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
        </Section>

        <Section
          icon={<TagsIcon />}
          title="Ledger categories"
          description="Use these when adding invoice lines in chat-style input."
        >
          <CategoryManager />
        </Section>

        <Section
          icon={<LanguagesIcon />}
          title="Amounts"
          description="All amounts are Bahraini dinar, stored as fils with three decimals."
        >
          <p className="text-xs text-muted-foreground">
            1 BD = 1000 fils. The composer accepts values like 12.500 and displays them as 12.500 BD.
          </p>
        </Section>

        <Section
          icon={<DatabaseIcon />}
          title="Data"
          description={
            isTauri()
              ? "Entities, invoices and settings are stored in a local SQLite database."
              : "Browser preview data is stored in localStorage."
          }
        >
          {!isTauri() && (
            <Button variant="destructive" size="sm" onClick={clearData}>
              Clear browser preview data
            </Button>
          )}
        </Section>
      </div>
    </section>
  );
}
