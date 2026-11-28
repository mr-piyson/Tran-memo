import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartNoAxesCombinedIcon } from "lucide-react";
import { BackIcon } from "@/components/shared/DirectionalIcons";
import { EmptyPanel, headerClass, headerSubClass, headerTitleClass } from "@/components/shared/panel";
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
import { useCategories } from "@/hooks/use-categories";
import { useCategoryTotals, useEntityTotals, useMonthlyTotals } from "@/hooks/use-reports";
import type { ReportFilter } from "@/lib/db/store";
import { formatMonth } from "@/lib/format/date";
import { formatAmount } from "@/lib/format/money";

type Range = "all" | "30d" | "90d" | "12m";

const RANGES: Array<{ value: Range; label: string }> = [
  { value: "all", label: "All time" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "12m", label: "Last 12 months" },
];

function rangeFilter(range: Range): ReportFilter {
  if (range === "all") return {};
  const days = range === "30d" ? 30 : range === "90d" ? 90 : 365;
  const from = new Date();
  from.setDate(from.getDate() - days);
  return { from: from.toISOString().slice(0, 10) };
}

const OTHER_COLOR = "#64748b";
const amountTooltip = (value: unknown) => [formatAmount(Number(value)), ""] as const;

export default function ReportsPage() {
  const navigate = useNavigate();
  const [range, setRange] = useState<Range>("all");
  const filter = useMemo(() => rangeFilter(range), [range]);
  const { data: byCategory = [] } = useCategoryTotals(filter);
  const { data: byMonth = [] } = useMonthlyTotals();
  const { data: byEntity = [] } = useEntityTotals(filter);
  const { data: categories = [] } = useCategories();

  const total = byCategory.reduce((sum, row) => sum + row.total, 0);
  const lineCount = byCategory.reduce((sum, row) => sum + row.count, 0);
  const styleById = useMemo(
    () =>
      new Map(
        categories.map((category) => [
          category.id,
          { color: category.color || OTHER_COLOR, emoji: category.emoji || "" },
        ]),
      ),
    [categories],
  );
  const categoryData = byCategory.map((row) => {
    const style = row.categoryId === null ? undefined : styleById.get(row.categoryId);
    return {
      ...row,
      fill: style?.color ?? OTHER_COLOR,
      emoji: style?.emoji ?? "",
    };
  });
  const monthlyData = byMonth.map((row) => ({ ...row, label: formatMonth(row.month) }));
  const entityData = byEntity.slice(0, 8).map((row) => ({ ...row, label: row.name }));

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className={headerClass}>
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => void navigate({ to: "/" })}>
          <BackIcon />
        </Button>
        <div className="min-w-0 flex-1">
          <div className={headerTitleClass}>Reports</div>
          <div className={headerSubClass}>Expenses across every invoice</div>
        </div>
        <Select value={range} onValueChange={(value) => value && setRange(value as Range)}>
          <SelectTrigger aria-label="Report period" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectGroup>
              {RANGES.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-4 overflow-y-auto p-4 pb-10">
        {lineCount === 0 ? (
          <EmptyPanel
            text="No expenses in this period yet"
            icon={<ChartNoAxesCombinedIcon strokeWidth={1} className="size-[90px]" />}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <SummaryCard label="Total spent" value={formatAmount(total)} />
              <SummaryCard label="Invoice lines" value={String(lineCount)} />
              <SummaryCard label="Categories used" value={String(byCategory.length)} />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Spending by category</CardTitle>
                <CardDescription>See where invoice-line expenses go.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey="total"
                        nameKey="name"
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {categoryData.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Pie>
                      <Tooltip formatter={amountTooltip} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {categoryData.map((entry) => (
                    <span key={entry.name} className="flex items-center gap-1.5">
                      {entry.emoji ? (
                        <span className="text-xs leading-none" aria-hidden="true">{entry.emoji}</span>
                      ) : (
                        <span className="size-2 rounded-full" style={{ backgroundColor: entry.fill }} />
                      )}
                      {entry.name}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Monthly trend</CardTitle>
                <CardDescription>All recorded expense lines, month by month.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={monthlyData} margin={{ left: 0, right: 8, top: 8 }}>
                      <defs>
                        <linearGradient id="spentFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.45} />
                          <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis tickLine={false} axisLine={false} width={64} fontSize={11} />
                      <Tooltip formatter={amountTooltip} />
                      <Area
                        type="monotone"
                        dataKey="total"
                        stroke="var(--primary)"
                        fill="url(#spentFill)"
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Top entities</CardTitle>
                <CardDescription>Who accounts for the most expense.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={entityData}
                      layout="vertical"
                      margin={{ left: 8, right: 8, top: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" tickLine={false} axisLine={false} fontSize={11} />
                      <YAxis
                        type="category"
                        dataKey="label"
                        width={86}
                        tickLine={false}
                        axisLine={false}
                        fontSize={11}
                      />
                      <Tooltip formatter={amountTooltip} cursor={{ fill: "var(--overlay-hover)" }} />
                      <Bar dataKey="total" fill="var(--primary)" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </section>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <Card size="sm">
      <CardContent className="pt-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="mt-1 text-xl font-medium tabular-nums">{value}</div>
      </CardContent>
    </Card>
  );
}
