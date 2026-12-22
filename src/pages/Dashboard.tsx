import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient";
import { formatMoney as money } from "../lib/money";

type RangeKey = "current" | "3" | "6" | "12" | "all";

type ProfitRow = {
  dateISO: string;
  soldAt: string;
  profit: number;
  revenue: number;
};

type ProfitAdjustment = {
  dateISO: string;
  amount: number;
};

type MonthlyRecord = {
  key: string;
  label: string;
  profit: number;
  revenue: number;
};

type YearlyTrackerMonth = {
  key: string;
  label: string;
  profit: number;
  isUpcoming: boolean;
  difference: number;
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKLY_REVENUE_GOAL = 1000;
const WEEKLY_PROFIT_GOAL = 500;
const MONTHLY_PROFIT_GOAL = 3500;
const YEARLY_TRACKER_MONTHS = Array.from({ length: 12 }, (_, index) => {
  const date = new Date(2026, 11 + index, 1);
  return {
    key: ymKey(date),
    label: date.toLocaleDateString(undefined, { month: "short", year: "numeric" }),
  };
});
const YEARLY_PROFIT_GOAL = MONTHLY_PROFIT_GOAL * YEARLY_TRACKER_MONTHS.length;

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addMonths(d: Date, delta: number) {
  return new Date(d.getFullYear(), d.getMonth() + delta, 1);
}

function ymKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function labelMonth(d: Date) {
  return `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
}

export default function Dashboard() {
  const [sales, setSales] = useState<ProfitRow[]>([]);
  const [profitAdjustments, setProfitAdjustments] = useState<ProfitAdjustment[]>([]);
  const [range, setRange] = useState<RangeKey>("6");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(() => new Date());

  async function loadSales() {
    setLoading(true);
    setErr("");

    try {
      const [salesRes, adjustmentsRes] = await Promise.all([
        supabase
          .from("sales")
          .select("id,sale_date,created_at,total_revenue")
          .order("sale_date", { ascending: false })
          .limit(2000),
        supabase
          .from("profit_adjustments")
          .select("adjustment_date,amount"),
      ]);

      if (salesRes.error) throw salesRes.error;

      const salesRows = (salesRes.data as any[]) ?? [];
      if (adjustmentsRes.error) {
        setProfitAdjustments([]);
        setErr(`Could not load return adjustments: ${adjustmentsRes.error.message}`);
      } else {
        setProfitAdjustments(((adjustmentsRes.data as any[]) ?? []).map((row) => ({
          dateISO: String(row.adjustment_date).slice(0, 10),
          amount: Number(row.amount),
        })));
      }
      const saleIds = salesRows.map((s) => s.id).filter(Boolean);

      if (!saleIds.length) {
        setSales([]);
        setLoading(false);
        return;
      }

      const linesRes = await supabase
        .from("sale_lines")
        .select("sale_id,item_id,units,price,fees")
        .in("sale_id", saleIds);
      if (linesRes.error) throw linesRes.error;

      const linesRows = (linesRes.data as any[]) ?? [];

      const linesBySale = new Map<number, any[]>();
      for (const line of linesRows) {
        const sid = Number(line.sale_id);
        if (!linesBySale.has(sid)) linesBySale.set(sid, []);
        linesBySale.get(sid)!.push(line);
      }

      const computed: ProfitRow[] = salesRows.map((sale) => {
        const sid = Number(sale.id);
        const saleLines = linesBySale.get(sid) ?? [];

        const profit = saleLines.reduce((sum, line) => sum + Number(line.price ?? 0), 0);
        const revenue = Number(sale.total_revenue ?? 0);

        const dateISO = String(sale.sale_date ?? "").slice(0, 10) || String(sale.created_at ?? "").slice(0, 10) || "1970-01-01";
        const soldAt = String(sale.created_at ?? sale.sale_date ?? "");

        return {
          dateISO,
          soldAt,
          profit,
          revenue,
        };
      });

      setSales(computed);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
      setSales([]);
      setProfitAdjustments([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSales();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const timer = window.setTimeout(() => setNow(new Date()), Math.max(0, nextMonth.getTime() - Date.now() + 1000));
    return () => window.clearTimeout(timer);
  }, [now]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const getDate = (s: ProfitRow) => {
    const raw = s?.dateISO ?? null;
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isFinite(d.getTime()) ? d : null;
  };

  const getProfit = (s: ProfitRow) => Number.isFinite(Number(s?.profit ?? 0)) ? Number(s.profit ?? 0) : 0;

  const monthWindow = useMemo(() => {
    const curStart = startOfMonth(now);
    if (range === "current") return { start: curStart, count: 1, title: "Current Month" };
    if (range === "3") return { start: addMonths(curStart, -2), count: 3, title: "Last 3 Months" };
    if (range === "6") return { start: addMonths(curStart, -5), count: 6, title: "Last 6 Months" };
    if (range === "12") return { start: addMonths(curStart, -11), count: 12, title: "Last 12 Months" };

    const earliest = [...sales.map(getDate), ...profitAdjustments.map((adjustment) => new Date(`${adjustment.dateISO}T00:00:00`))]
      .filter((d): d is Date => d !== null && Number.isFinite(d.getTime()))
      .reduce<Date | null>((min, d) => {
        const month = startOfMonth(d);
        if (!min || month.getTime() < min.getTime()) return month;
        return min;
      }, null);

    const start = earliest ?? curStart;
    const diff = (curStart.getFullYear() - start.getFullYear()) * 12 + (curStart.getMonth() - start.getMonth());
    const count = Math.max(1, diff + 1);
    return { start, count, title: "All Time" };
  }, [sales, profitAdjustments, range, now]);

  const monthly = useMemo(() => {
    const { start, count } = monthWindow;
    const months: { key: string; label: string; total: number }[] = [];

    for (let i = 0; i < count; i++) {
      const d = addMonths(start, i);
      months.push({ key: ymKey(d), label: labelMonth(d), total: 0 });
    }

    const map = new Map(months.map((m) => [m.key, m]));

    for (const s of sales) {
      const d = getDate(s);
      if (!d) continue;
      const key = ymKey(startOfMonth(d));
      if (map.has(key)) map.get(key)!.total += getProfit(s);
    }

    for (const adjustment of profitAdjustments) {
      const d = new Date(`${adjustment.dateISO}T00:00:00`);
      if (!Number.isFinite(d.getTime())) continue;
      const key = ymKey(startOfMonth(d));
      if (map.has(key)) map.get(key)!.total -= adjustment.amount;
    }

    return months;
  }, [sales, profitAdjustments, monthWindow]);

  const currentMonthProfit = useMemo(() => {
    const key = ymKey(startOfMonth(now));
    return monthly.find((m) => m.key === key)?.total ?? 0;
  }, [monthly, now]);

  const monthlyRecords = useMemo(() => {
    const records = new Map<string, MonthlyRecord>();

    for (const sale of sales) {
      const [year, month] = sale.dateISO.split("-").map(Number);
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) continue;

      const key = `${year}-${String(month).padStart(2, "0")}`;
      const record = records.get(key) ?? {
        key,
        label: `${MONTH_NAMES[month - 1]} ${year}`,
        profit: 0,
        revenue: 0,
      };
      record.profit += getProfit(sale);
      record.revenue += Number.isFinite(sale.revenue) ? sale.revenue : 0;
      records.set(key, record);
    }

    for (const adjustment of profitAdjustments) {
      const [year, month] = adjustment.dateISO.split("-").map(Number);
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) continue;

      const key = `${year}-${String(month).padStart(2, "0")}`;
      const record = records.get(key) ?? {
        key,
        label: `${MONTH_NAMES[month - 1]} ${year}`,
        profit: 0,
        revenue: 0,
      };
      record.profit -= adjustment.amount;
      records.set(key, record);
    }

    return Array.from(records.values());
  }, [sales, profitAdjustments]);

  const recordRevenueMonth = monthlyRecords.reduce<MonthlyRecord | null>(
    (best, record) => !best || record.revenue > best.revenue ? record : best,
    null,
  );
  const recordProfitMonth = monthlyRecords.reduce<MonthlyRecord | null>(
    (best, record) => !best || record.profit > best.profit ? record : best,
    null,
  );

  const yearlyTracker = useMemo(() => {
    const profitByMonth = new Map(monthlyRecords.map((record) => [record.key, record.profit]));
    const currentMonthKey = ymKey(startOfMonth(now));
    const currentMonthIndex = YEARLY_TRACKER_MONTHS.findIndex((month) => month.key === currentMonthKey);
    const elapsedMonthCount = currentMonthIndex >= 0
      ? currentMonthIndex + 1
      : currentMonthKey < YEARLY_TRACKER_MONTHS[0].key ? 0 : YEARLY_TRACKER_MONTHS.length;

    const months: YearlyTrackerMonth[] = YEARLY_TRACKER_MONTHS.map((month, index) => {
      const profit = profitByMonth.get(month.key) ?? 0;
      return {
        ...month,
        profit,
        isUpcoming: index >= elapsedMonthCount,
        difference: profit - MONTHLY_PROFIT_GOAL,
      };
    });

    const profitToDate = months
      .slice(0, elapsedMonthCount)
      .reduce((total, month) => total + month.profit, 0);
    const targetToDate = elapsedMonthCount * MONTHLY_PROFIT_GOAL;

    return {
      months,
      profitToDate,
      targetToDate,
      paceDifference: profitToDate - targetToDate,
      progress: Math.max(0, Math.min(100, (profitToDate / YEARLY_PROFIT_GOAL) * 100)),
      currentPaceMonth: elapsedMonthCount === 0
        ? "cycle start"
        : YEARLY_TRACKER_MONTHS[elapsedMonthCount - 1].label,
    };
  }, [monthlyRecords, now]);
  const visibleYearMonths = yearlyTracker.months.filter((month) => !month.isUpcoming);

  const selectedWindowTotal = useMemo(() => monthly.reduce((sum, item) => sum + item.total, 0), [monthly]);

  const chartMonthly = monthly;

  const maxBar = Math.max(1, ...chartMonthly.map((m) => m.total));
  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  const weekStartISO = dateKey(weekStart);
  const todayISO = dateKey(now);
  const weeklyRevenue = sales.reduce(
    (total, sale) => sale.dateISO >= weekStartISO && sale.dateISO <= todayISO ? total + sale.revenue : total,
    0,
  );
  const weeklyProfit = sales.reduce(
    (total, sale) => sale.dateISO >= weekStartISO && sale.dateISO <= todayISO ? total + sale.profit : total,
    0,
  );
  const weeklyRevenueProgress = Math.min(100, (weeklyRevenue / WEEKLY_REVENUE_GOAL) * 100);
  const weeklyProfitProgress = Math.max(0, Math.min(100, (weeklyProfit / WEEKLY_PROFIT_GOAL) * 100));
  const weeklyRevenueRemaining = Math.max(0, WEEKLY_REVENUE_GOAL - weeklyRevenue);
  const weeklyProfitRemaining = Math.max(0, WEEKLY_PROFIT_GOAL - weeklyProfit);
  const weekLabel = `${weekStart.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${weekEnd.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
  const monthlyProfitProgress = Math.max(0, Math.min(100, (currentMonthProfit / MONTHLY_PROFIT_GOAL) * 100));
  const monthlyProfitRemaining = Math.max(0, MONTHLY_PROFIT_GOAL - currentMonthProfit);
  const monthLabel = now.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const currentMonthKey = ymKey(startOfMonth(now));
  const currentMonthReturns = profitAdjustments.reduce(
    (total, adjustment) => adjustment.dateISO.slice(0, 7) === currentMonthKey ? total + adjustment.amount : total,
    0,
  );
  const rollingSales = useMemo(() => {
    const periods = [
      { key: "24h", label: "Last 24 hours", duration: 24 * 60 * 60 * 1000 },
      { key: "7d", label: "Last 7 days", duration: 7 * 24 * 60 * 60 * 1000 },
      { key: "30d", label: "Last 30 days", duration: 30 * 24 * 60 * 60 * 1000 },
    ];
    const currentTime = now.getTime();

    return periods.map((period) => {
      const start = currentTime - period.duration;
      const matchingSales = sales.filter((sale) => {
        const timestamp = new Date(sale.soldAt).getTime();
        return Number.isFinite(timestamp) && timestamp >= start && timestamp <= currentTime;
      });
      return {
        key: period.key,
        label: period.label,
        count: matchingSales.length,
        revenue: matchingSales.reduce((total, sale) => total + (Number.isFinite(sale.revenue) ? sale.revenue : 0), 0),
        profit: matchingSales.reduce((total, sale) => total + (Number.isFinite(sale.profit) ? sale.profit : 0), 0),
      };
    });
  }, [sales, now]);

  const NebulaMark = () => (
    <div className="dash-nebulaMark" aria-hidden="true">
      <span className="dash-nebulaCloud dash-nebulaCloudOne" />
      <span className="dash-nebulaCloud dash-nebulaCloudTwo" />
      <span className="dash-nebulaCore" />
      <span className="dash-nebulaOrbit" />
      <span className="dash-nebulaStar dash-nebulaStarOne" />
      <span className="dash-nebulaStar dash-nebulaStarTwo" />
      <span className="dash-nebulaStar dash-nebulaStarThree" />
    </div>
  );

  return (
    <div className="dash-page page">
      <div className="dash-top">
        <div className="dash-brandWrap">
          <NebulaMark />
          <div>
            <h1>Dream Room</h1>
          </div>
        </div>

        <div className="dash-tools">
          <select className="dash-select" value={range} onChange={(e) => setRange(e.target.value as RangeKey)}>
            <option value="current">Current month</option>
            <option value="3">Last 3 months</option>
            <option value="6">Last 6 months</option>
            <option value="12">Last 12 months</option>
            <option value="all">All time</option>
          </select>

          <button className="btn" onClick={() => loadSales()} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>

      <section className="dash-rollingSales" aria-labelledby="rolling-sales-title">
        <div className="dash-rollingHeading">
          <div>
            <h2 id="rolling-sales-title">Recent Sales</h2>
            <span>Revenue and profit · rolling totals</span>
          </div>
        </div>
        <div
          className="dash-rollingGrid"
          role="region"
          aria-label="Sales totals by time period"
          tabIndex={0}
        >
          {rollingSales.map((period) => (
            <article className="dash-rollingCard" key={period.key}>
              <span className="dash-rollingLabel">{period.label}</span>
              <div className="dash-rollingMetrics">
                <div className="dash-rollingMetric">
                  <span className="dash-rollingMetricLabel">Revenue</span>
                  <strong className="dash-rollingRevenue">{money(period.revenue)}</strong>
                </div>
                <div className="dash-rollingMetric">
                  <span className="dash-rollingMetricLabel">Profit</span>
                  <strong className="dash-rollingProfit">{money(period.profit)}</strong>
                </div>
              </div>
              <span className="dash-rollingCount">{period.count} {period.count === 1 ? "sale" : "sales"}</span>
            </article>
          ))}
        </div>
        <span className="dash-rollingSwipeHint">Swipe to view each period</span>
      </section>

      <section className="dash-goalsSection" aria-labelledby="goals-title">
        <div className="dash-goalsHeading">
          <div>
            <h2 id="goals-title">Goals</h2>
          </div>
        </div>

        <div className="dash-goalsGrid">
          <article className="dash-goalItem" aria-labelledby="monthly-profit-title">
            <div className="dash-cardHeader">
              <h2 id="monthly-profit-title">Monthly Profit Goal</h2>
              <span>{monthLabel}</span>
            </div>
            <div className="dash-weekGoalTotals">
              <strong>{money(currentMonthProfit)}</strong>
              <span>of {money(MONTHLY_PROFIT_GOAL)}</span>
            </div>
            {currentMonthReturns > 0 ? (
              <div className="dash-goalReturns" aria-label={`Returns deducted this month: ${money(currentMonthReturns)}`}>
                <span>Returns deducted this month</span>
                <strong>-{money(currentMonthReturns)}</strong>
              </div>
            ) : null}
            <div
              className="dash-weekGoalTrack"
              role="progressbar"
              aria-label="Monthly profit goal progress"
              aria-valuemin={0}
              aria-valuemax={MONTHLY_PROFIT_GOAL}
              aria-valuenow={Math.min(currentMonthProfit, MONTHLY_PROFIT_GOAL)}
            >
              <div className="dash-weekGoalBar" style={{ width: `${monthlyProfitProgress}%` }} />
            </div>
            <div className="dash-weekGoalFooter">
              <span>{loading ? "Loading this month's sales…" : currentMonthProfit >= MONTHLY_PROFIT_GOAL ? "Monthly goal reached!" : `${money(monthlyProfitRemaining)} to go`}</span>
              <span>{monthlyProfitProgress.toFixed(0)}%</span>
            </div>
          </article>

          <article className="dash-goalItem" aria-labelledby="weekly-revenue-title">
            <div className="dash-cardHeader">
              <h2 id="weekly-revenue-title">Weekly Revenue Goal</h2>
              <span>This week · {weekLabel}</span>
            </div>
            <div className="dash-weekGoalTotals">
              <strong>{money(weeklyRevenue)}</strong>
              <span>of {money(WEEKLY_REVENUE_GOAL)}</span>
            </div>
            <div
              className="dash-weekGoalTrack"
              role="progressbar"
              aria-label="Weekly revenue goal progress"
              aria-valuemin={0}
              aria-valuemax={WEEKLY_REVENUE_GOAL}
              aria-valuenow={Math.min(weeklyRevenue, WEEKLY_REVENUE_GOAL)}
            >
              <div className="dash-weekGoalBar" style={{ width: `${weeklyRevenueProgress}%` }} />
            </div>
            <div className="dash-weekGoalFooter">
              <span>{loading ? "Loading this week's sales…" : weeklyRevenue >= WEEKLY_REVENUE_GOAL ? "Weekly goal reached!" : `${money(weeklyRevenueRemaining)} to go`}</span>
              <span>{weeklyRevenueProgress.toFixed(0)}%</span>
            </div>
          </article>

          <article className="dash-goalItem" aria-labelledby="weekly-profit-title">
            <div className="dash-cardHeader">
              <h2 id="weekly-profit-title">Weekly Profit Goal</h2>
              <span>This week · {weekLabel}</span>
            </div>
            <div className="dash-weekGoalTotals">
              <strong>{money(weeklyProfit)}</strong>
              <span>of {money(WEEKLY_PROFIT_GOAL)}</span>
            </div>
            <div
              className="dash-weekGoalTrack"
              role="progressbar"
              aria-label="Weekly profit goal progress"
              aria-valuemin={0}
              aria-valuemax={WEEKLY_PROFIT_GOAL}
              aria-valuenow={Math.min(weeklyProfit, WEEKLY_PROFIT_GOAL)}
            >
              <div className="dash-weekGoalBar" style={{ width: `${weeklyProfitProgress}%` }} />
            </div>
            <div className="dash-weekGoalFooter">
              <span>{loading ? "Loading this week's sales…" : weeklyProfit >= WEEKLY_PROFIT_GOAL ? "Weekly goal reached!" : `${money(weeklyProfitRemaining)} to go`}</span>
              <span>{weeklyProfitProgress.toFixed(0)}%</span>
            </div>
          </article>
        </div>
      </section>

      <section className="dash-yearlyTracker dash-card" aria-labelledby="yearly-tracker-title">
        <div className="dash-yearlyHeader">
          <div>
            <span className="dash-yearlyEyebrow">Annual profit tracker</span>
            <h2 id="yearly-tracker-title">Dec 2026 – Nov 2027</h2>
            <p>$3,500 profit target each month</p>
          </div>
          <div className="dash-annualGoal">
            <span>Annual goal</span>
            <strong>{money(YEARLY_PROFIT_GOAL)}</strong>
          </div>
        </div>

        <div className="dash-yearlyProgress">
          <div className="dash-yearlyStats">
            <div>
              <span>Profit this cycle</span>
              <strong>{money(yearlyTracker.profitToDate)}</strong>
            </div>
            <div>
              <span>Target through {yearlyTracker.currentPaceMonth}</span>
              <strong>{money(yearlyTracker.targetToDate)}</strong>
            </div>
            <div className={`dash-paceStatus ${yearlyTracker.paceDifference > 0 ? "ahead" : yearlyTracker.paceDifference < 0 ? "behind" : "onPace"}`}>
              <span>Current pace</span>
              <strong>
                {yearlyTracker.paceDifference > 0
                  ? `${money(yearlyTracker.paceDifference)} ahead`
                  : yearlyTracker.paceDifference < 0
                    ? `${money(Math.abs(yearlyTracker.paceDifference))} behind`
                    : "On target"}
              </strong>
            </div>
          </div>
          <div
            className="dash-yearlyTrack"
            role="progressbar"
            aria-label="Annual profit goal progress"
            aria-valuemin={0}
            aria-valuemax={YEARLY_PROFIT_GOAL}
            aria-valuenow={Math.max(0, Math.min(yearlyTracker.profitToDate, YEARLY_PROFIT_GOAL))}
          >
            <div className="dash-yearlyBar" style={{ width: `${yearlyTracker.progress}%` }} />
          </div>
          <div className="dash-yearlyFootnote">
            Annual progress: {yearlyTracker.progress.toFixed(0)}% · Pace compares actual profit to the cumulative monthly goal.
          </div>
        </div>

        <div className="dash-yearMonths">
          {visibleYearMonths.length === 0 ? (
            <div className="dash-yearEmpty">Your first tracker month appears in December 2026.</div>
          ) : visibleYearMonths.map((month) => {
            const progress = Math.max(0, Math.min(100, (month.profit / MONTHLY_PROFIT_GOAL) * 100));
            const isCurrent = month.key === ymKey(startOfMonth(now));
            const status = month.isUpcoming
              ? "Upcoming"
              : month.difference > 0
                ? `${money(month.difference)} up`
                : month.difference < 0
                  ? `${money(Math.abs(month.difference))} short`
                  : "On target";

            return (
              <div
                key={month.key}
                className={`dash-yearMonth${month.isUpcoming ? " isUpcoming" : ""}${isCurrent ? " isCurrent" : ""}`}
                aria-label={`${month.label}: ${month.isUpcoming ? "upcoming" : `${money(month.profit)} profit, ${status} against monthly goal`}`}
              >
                <div className="dash-yearMonthHeader">
                  <span>{month.label}</span>
                  {isCurrent ? <small>Now</small> : null}
                </div>
                <strong>{month.isUpcoming ? "—" : money(month.profit)}</strong>
                <span className="dash-yearMonthStatus">{status}</span>
                <div className="dash-yearMonthTrack">
                  <div className="dash-yearMonthBar" style={{ width: `${month.isUpcoming ? 0 : progress}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="dash-kpiGrid">
        <div className="dash-kpi">
          <div className="dash-kpiLabel">Window</div>
          <div className="dash-kpiValue">{monthWindow.title}</div>
        </div>

        <div className="dash-kpi">
          <div className="dash-kpiLabel">Total profit</div>
          <div className="dash-kpiValue">{money(monthly.reduce((sum, item) => sum + item.total, 0))}</div>
        </div>

        <div className="dash-kpi">
          <div className="dash-kpiLabel">Best month</div>
          <div className="dash-kpiValue">{(() => {
            const best = [...monthly].sort((a, b) => b.total - a.total)[0];
            return best ? best.label : "—";
          })()}</div>
        </div>

        <div className="dash-kpi">
          <div className="dash-kpiLabel">Avg profit / month</div>
          <div className="dash-kpiValue">{money(selectedWindowTotal / Math.max(1, monthly.length))}</div>
        </div>
      </div>

      {err ? <div className="dash-error">{err}</div> : null}

      <div className="dash-card">
        <div className="dash-cardHeader">
          <h2>Profit by Month</h2>
          <span>{monthWindow.title}</span>
        </div>

        <div className="dash-table">
          {monthly.map((item) => {
            const pct = Math.max(0, Math.min(100, (item.total / maxBar) * 100));
            return (
              <div key={item.key} className="dash-row">
                <span>{item.label}</span>
                <strong>{money(item.total)}</strong>
                <em>{pct.toFixed(0)}%</em>
              </div>
            );
          })}
        </div>

        <div className="dash-chartWrap">
          <div className="dash-chart">
            {chartMonthly.map((item, idx) => {
              const height = item.total > 0 ? Math.max((item.total / maxBar) * 100, 6) : 0;
              return (
                <div key={idx} className="dash-barItem">
                  <div className="dash-barValue">{money(item.total)}</div>
                  <div className="dash-barTrack">
                    <div className="dash-bar" style={{ height: `${height}%`, minHeight: item.total > 0 ? "10%" : 0 }} title={`${item.label}: ${money(item.total)}`} />
                  </div>
                  <div className="dash-barLabel">{item.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <section className="dash-records dash-card" aria-labelledby="monthly-records-title">
        <div className="dash-recordsIntro">
          <span>Monthly records · Pace setters</span>
          <h2 id="monthly-records-title">Record months</h2>
        </div>
        <div className="dash-recordsGrid">
          <div className="dash-record">
            <span>Record revenue</span>
            <strong>{recordRevenueMonth ? money(recordRevenueMonth.revenue) : "—"}</strong>
            <small>{recordRevenueMonth?.label ?? "No sales recorded yet"}</small>
          </div>
          <div className="dash-record">
            <span>Record profit</span>
            <strong>{recordProfitMonth ? money(recordProfitMonth.profit) : "—"}</strong>
            <small>{recordProfitMonth?.label ?? "No sales recorded yet"}</small>
          </div>
        </div>
      </section>

      <style>{`
        .dashboardLayout {
          --red-1: #d9b8ff;
          --red-2: #8d55ff;
          --red-3: #ff83df;
          --black-1: #080511;
          --black-2: #110b22;
          --black-3: #1b1234;
          --amber: #a9f4ff;
          --text: rgba(249,244,255,0.97);
          --muted: rgba(232,224,250,0.84);
          --line: rgba(197, 165, 255, 0.34);
          position: relative;
          isolation: isolate;
          min-height: 100vh;
          background: #080511;
        }

        .dashboardLayout * { box-sizing: border-box; }

        .dashboardLayout::before,
        .dashboardLayout::after {
          content: "";
          position: fixed;
          inset: 0;
          z-index: 0;
          pointer-events: none;
        }

        .dashboardLayout::before {
          background:
            radial-gradient(ellipse at 12% 18%, rgba(109, 56, 205, 0.42), transparent 38%),
            radial-gradient(ellipse at 84% 32%, rgba(183, 41, 167, 0.28), transparent 34%),
            radial-gradient(ellipse at 53% 92%, rgba(35, 101, 190, 0.28), transparent 40%),
            radial-gradient(1px 1px at 12% 18%, rgba(255,255,255,.9) 50%, transparent 100%),
            radial-gradient(1.5px 1.5px at 68% 74%, rgba(207,187,255,.9) 50%, transparent 100%),
            radial-gradient(1px 1px at 91% 12%, rgba(255,255,255,.8) 50%, transparent 100%),
            radial-gradient(1px 1px at 32% 86%, rgba(169,244,255,.8) 50%, transparent 100%),
            radial-gradient(1.5px 1.5px at 27% 44%, rgba(255,255,255,.82) 50%, transparent 100%),
            radial-gradient(1px 1px at 77% 52%, rgba(183,155,255,.9) 50%, transparent 100%),
            radial-gradient(1.5px 1.5px at 4% 71%, rgba(169,244,255,.9) 50%, transparent 100%),
            radial-gradient(1px 1px at 51% 9%, rgba(255,255,255,.8) 50%, transparent 100%),
            radial-gradient(1.5px 1.5px at 87% 89%, rgba(255,176,236,.82) 50%, transparent 100%),
            radial-gradient(1px 1px at 18% 63%, rgba(255,255,255,.9) 50%, transparent 100%),
            radial-gradient(1.5px 1.5px at 63% 29%, rgba(169,244,255,.84) 50%, transparent 100%),
            radial-gradient(1px 1px at 43% 93%, rgba(207,187,255,.9) 50%, transparent 100%),
            #080511;
          background-size: auto, auto, auto, 150px 140px, 230px 190px, 280px 230px, 190px 210px, 120px 160px, 170px 130px, 250px 220px, 320px 260px, 140px 210px, 210px 170px, 180px 230px, 270px 150px, auto;
          animation: dashStarDrift 54s linear infinite alternate;
          opacity: .78;
        }

        .dashboardLayout::after {
          inset: -45%;
          background: conic-gradient(
            from 35deg at 50% 50%,
            transparent 0deg,
            rgba(120, 55, 245, 0.2) 48deg,
            transparent 105deg,
            rgba(255, 64, 190, 0.16) 165deg,
            transparent 225deg,
            rgba(50, 180, 255, 0.16) 292deg,
            transparent 360deg
          );
          filter: blur(90px);
          opacity: .55;
          mix-blend-mode: screen;
          transform-origin: center;
          animation: dashNebulaSpin 58s linear infinite;
        }

        .dashboardLayout > .topNavWrap,
        .dashboardLayout > .pageWrap {
          position: relative;
          z-index: 1;
        }

        .dashboardLayout .topNav {
          border-color: rgba(192, 147, 255, 0.32);
          background: linear-gradient(120deg, rgba(17, 9, 37, 0.78), rgba(31, 12, 49, 0.62), rgba(8, 24, 45, 0.68));
          box-shadow: 0 18px 60px rgba(0,0,0,.4), 0 0 34px rgba(140,75,255,.17);
        }

        .dashboardLayout .topNav a {
          border-color: rgba(191, 157, 255, .24);
          background: rgba(255,255,255,.025);
        }

        .dashboardLayout .topNav a:hover,
        .dashboardLayout .topNav a.active {
          border-color: rgba(195, 164, 255, .72);
          background: linear-gradient(120deg, rgba(141,85,255,.3), rgba(255,131,223,.12), rgba(93,200,255,.1));
          box-shadow: 0 0 22px rgba(166,112,255,.28);
        }

        .dashboardLayout .brandSub {
          color: rgba(216, 199, 255, .72);
        }

        .dash-page {
          position: relative;
          width: 100%;
          max-width: 1480px;
          min-width: 0;
          min-height: 100vh;
          margin: 0 auto;
          padding: 16px;
          background: transparent;
          color: var(--text);
        }

        .dash-nebulaMark {
          position: relative;
          flex: 0 0 76px;
          width: 76px;
          height: 62px;
          filter: drop-shadow(0 0 13px rgba(193, 145, 255, .55));
          isolation: isolate;
        }

        .dash-nebulaCloud {
          position: absolute;
          border-radius: 50%;
          filter: blur(5px);
          mix-blend-mode: screen;
        }

        .dash-nebulaCloudOne {
          top: 17px;
          left: 3px;
          width: 52px;
          height: 30px;
          background: radial-gradient(ellipse, rgba(151, 77, 255, .88), rgba(151, 77, 255, .2) 58%, transparent 76%);
          animation: dashCloudDrift 7s ease-in-out infinite alternate;
        }

        .dash-nebulaCloudTwo {
          top: 8px;
          right: 1px;
          width: 49px;
          height: 38px;
          background: radial-gradient(ellipse, rgba(255, 91, 211, .7), rgba(55, 190, 255, .28) 54%, transparent 77%);
          animation: dashCloudDrift 8.5s ease-in-out -2s infinite alternate-reverse;
        }

        .dash-nebulaCore {
          position: absolute;
          top: 19px;
          left: 29px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: radial-gradient(circle at 35% 35%, #fff 0 7%, #b8f5ff 16%, #a777ff 43%, rgba(106, 52, 207, .1) 76%);
          box-shadow: 0 0 10px 4px rgba(178, 126, 255, .7), 0 0 22px 10px rgba(84, 150, 255, .23);
          animation: dashCorePulse 4.5s ease-in-out infinite;
        }

        .dash-nebulaOrbit {
          position: absolute;
          top: 14px;
          left: 10px;
          width: 55px;
          height: 32px;
          border: 1px solid rgba(187, 157, 255, .72);
          border-left-color: rgba(99, 222, 255, .14);
          border-bottom-color: rgba(255, 122, 224, .45);
          border-radius: 50%;
          box-shadow: 0 0 8px rgba(168, 125, 255, .48), inset 0 0 8px rgba(168, 125, 255, .2);
          transform: rotate(-24deg);
          animation: dashOrbit 14s linear infinite;
        }

        .dash-nebulaStar {
          position: absolute;
          width: 3px;
          height: 3px;
          border-radius: 50%;
          background: #e8faff;
          box-shadow: 0 0 7px 2px rgba(151, 231, 255, .8);
          animation: dashStarTwinkle 2.8s ease-in-out infinite alternate;
        }

        .dash-nebulaStarOne { top: 9px; left: 18px; }
        .dash-nebulaStarTwo { top: 43px; right: 9px; animation-delay: -1s; }
        .dash-nebulaStarThree { top: 14px; right: 5px; width: 2px; height: 2px; animation-delay: -1.8s; }

        @keyframes dashCloudDrift {
          from { transform: translate(-3px, 2px) scale(.92) rotate(-8deg); }
          to { transform: translate(4px, -2px) scale(1.12) rotate(9deg); }
        }

        @keyframes dashCorePulse {
          0%, 100% { transform: scale(.9); filter: brightness(.9); }
          50% { transform: scale(1.12); filter: brightness(1.3); }
        }

        @keyframes dashOrbit {
          from { transform: rotate(-24deg); }
          to { transform: rotate(336deg); }
        }

        @keyframes dashStarTwinkle {
          from { opacity: .35; transform: scale(.7); }
          to { opacity: 1; transform: scale(1.35); }
        }

        @keyframes dashStarDrift {
          from { background-position: 0 0, 0 0, 0 0, 0 0, 50px 35px, 90px 20px, 30px 70px, 10px 60px, 60px 15px, 25px 90px, 80px 40px, 35px 25px, 90px 70px, 10px 35px, 70px 80px, 0 0; }
          to { background-position: -50px 30px, 45px -35px, 60px 50px, 150px 140px, -230px 190px, 280px -230px, -190px 210px, -120px -160px, 170px 130px, -250px -220px, 320px 260px, -140px 210px, 210px -170px, -180px 230px, 270px -150px, 0 0; }
        }

        @keyframes dashNebulaSpin {
          from { transform: rotate(0deg) scale(1); }
          to { transform: rotate(360deg) scale(1.08); }
        }

        .dash-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 16px;
          flex-wrap: wrap;
        }

        .dash-brandWrap {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .dash-brandWrap h1 {
          margin: 0;
          font-size: clamp(2rem, 7vw, 3rem);
          line-height: 1.1;
          font-weight: 900;
          background: linear-gradient(110deg, #f6ddff, #a875ff 28%, #7cecff 52%, #ff8ad9 76%, #f6ddff);
          background-size: 220% 100%;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          filter: drop-shadow(0 0 8px rgba(185, 132, 255, .52)) drop-shadow(0 0 20px rgba(95, 205, 255, .22));
          animation: none;
        }

        @keyframes dashTitleNebula {
          from { background-position: 0% 50%; }
          to { background-position: 100% 50%; }
        }

        .dash-tools {
          display: flex;
          gap: 10px;
          align-items: center;
          flex-wrap: wrap;
        }

        .dash-select {
          min-width: 180px;
          padding: 10px 12px;
          border-radius: 10px;
          border: 1px solid var(--line);
          background: rgba(12, 11, 13, 0.9);
          color: var(--text);
          font-weight: 700;
        }

        .dashboardLayout .btn {
          border: 1px solid var(--line);
          background: rgba(22, 12, 42, 0.82);
          color: var(--text);
          border-radius: 10px;
          padding: 10px 12px;
          font-weight: 700;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        .dashboardLayout .btn.primary {
          background: linear-gradient(135deg, var(--red-1), var(--red-2));
          border-color: transparent;
        }

        .dash-kpiGrid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 16px;
        }

        .dash-kpi {
          min-width: 0;
          background: linear-gradient(145deg, rgba(42, 22, 68, .68), rgba(13, 10, 30, .82));
          border: 1px solid rgba(187, 142, 255, .22);
          border-radius: 14px;
          padding: 14px;
        }

        .dash-kpiLabel {
          font-size: 10px;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: var(--amber);
          font-weight: 800;
        }

        .dash-kpiValue {
          margin-top: 8px;
          font-size: 1.1rem;
          font-weight: 800;
          line-height: 1.2;
          overflow-wrap: anywhere;
          background: linear-gradient(135deg, var(--red-1), var(--red-3));
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .dashboardLayout .smallValue {
          font-size: 0.92rem;
        }

        .dash-nextEvent {
          background: linear-gradient(135deg, rgba(255,85,85,0.12), rgba(15, 11, 13, 0.92));
        }

        .dash-nextText {
          margin-top: 8px;
          color: var(--muted);
          font-size: 12px;
          line-height: 1.35;
        }

        .dash-eventActions {
          display: flex;
          gap: 8px;
          margin-top: 10px;
          flex-wrap: wrap;
        }

        .dash-error {
          background: rgba(93, 24, 93, 0.4);
          color: #ffd9ff;
          border: 1px solid rgba(255, 120, 224, 0.4);
          border-radius: 12px;
          padding: 12px;
          margin-bottom: 16px;
        }

        .dash-card {
          background: linear-gradient(145deg, rgba(28, 19, 51, .94), rgba(9, 8, 24, .97));
          border: 1px solid rgba(197, 165, 255, .32);
          border-radius: 16px;
          padding: 16px;
          box-shadow: 0 14px 36px rgba(0,0,0,.28), inset 0 1px 0 rgba(255,255,255,.045);
          backdrop-filter: blur(18px);
        }

        .dash-goalsSection {
          margin-bottom: 14px;
          padding: 14px;
          border: 1px solid rgba(190, 157, 255, .26);
          border-radius: 18px;
          background: linear-gradient(145deg, rgba(20, 14, 39, .78), rgba(10, 9, 25, .86));
          box-shadow: 0 12px 30px rgba(0,0,0,.2), inset 0 1px rgba(255,255,255,.04);
        }

        .dash-goalsHeading {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          margin-bottom: 10px;
        }

        .dash-goalsHeading h2 {
          margin: 0;
          font-size: 1rem;
        }

        .dash-goalsGrid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }

        .dash-goalItem {
          display: grid;
          min-width: 0;
          grid-template-columns: minmax(0, 1fr) auto;
          align-items: center;
          gap: 6px 10px;
          padding: 11px;
          border: 1px solid rgba(190, 157, 255, .2);
          border-radius: 13px;
          background: linear-gradient(145deg, rgba(34, 24, 58, .62), rgba(13, 12, 31, .76));
        }

        .dash-goalItem .dash-cardHeader {
          grid-column: 1;
          min-width: 0;
          margin: 0;
          gap: 2px;
        }

        .dash-goalItem .dash-cardHeader h2 {
          font-size: .82rem;
          line-height: 1.2;
        }

        .dash-goalItem .dash-cardHeader span {
          color: var(--muted);
          font-size: .66rem;
          letter-spacing: .03em;
          line-height: 1.2;
          text-transform: none;
        }

        .dash-goalItem .dash-weekGoalTotals {
          grid-column: 2;
          grid-row: 1;
          justify-content: flex-end;
          gap: 4px;
          margin: 0;
          white-space: nowrap;
        }

        .dash-goalItem .dash-weekGoalTotals strong {
          font-size: clamp(.95rem, 1.5vw, 1.15rem);
        }

        .dash-goalItem .dash-weekGoalTotals span {
          font-size: .68rem;
        }

        .dash-goalReturns {
          grid-column: 1 / -1;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 8px;
          border: 1px solid rgba(255, 183, 151, .2);
          border-radius: 9px;
          background: rgba(255, 157, 132, .07);
          color: rgba(255, 219, 205, .78);
          font-size: .68rem;
        }

        .dash-goalReturns strong {
          color: #ffd1bc;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }

        .dash-goalItem .dash-weekGoalTrack,
        .dash-goalItem .dash-weekGoalFooter {
          grid-column: 1 / -1;
        }

        .dash-goalItem .dash-weekGoalTrack {
          height: 5px;
        }

        .dash-goalItem .dash-weekGoalFooter {
          gap: 8px;
          margin-top: 0;
          font-size: .68rem;
          line-height: 1.2;
        }

        .dash-goalItem .dash-weekGoalFooter span:first-child {
          min-width: 0;
          overflow-wrap: anywhere;
        }

        .dash-goalItem .dash-weekGoalFooter span:last-child {
          flex: 0 0 auto;
        }

        .dash-rollingSales {
          margin: 0 0 16px;
          padding: 14px;
          border: 1px solid rgba(124, 224, 255, .18);
          border-radius: 18px;
          background: linear-gradient(125deg, rgba(10, 23, 38, .52), rgba(15, 11, 33, .38));
        }

        .dash-rollingHeading {
          margin-bottom: 10px;
        }

        .dash-rollingHeading h2 {
          margin: 0;
          font-size: 1rem;
        }

        .dash-rollingHeading span {
          color: var(--muted);
          font-size: .76rem;
        }

        .dash-rollingGrid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
          min-width: 0;
        }

        .dash-rollingGrid:focus-visible {
          outline: 2px solid rgba(175, 151, 255, .8);
          outline-offset: 3px;
          border-radius: 12px;
        }

        .dash-rollingCard {
          display: grid;
          min-width: 0;
          gap: 9px;
          padding: 12px 14px;
          border: 1px solid rgba(124, 224, 255, .14);
          border-radius: 13px;
          background: linear-gradient(145deg, rgba(17, 26, 47, .7), rgba(8, 11, 25, .72));
        }

        .dash-rollingSwipeHint {
          display: none;
        }

        .dash-rollingLabel {
          color: rgba(225, 219, 255, .9);
          font-size: .74rem;
          font-weight: 750;
          letter-spacing: .08em;
          text-transform: uppercase;
        }

        .dash-rollingMetrics {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }

        .dash-rollingMetric {
          display: grid;
          min-width: 0;
          gap: 3px;
        }

        .dash-rollingMetricLabel {
          color: rgba(192, 230, 255, .56);
          font-size: .62rem;
          font-weight: 800;
          letter-spacing: .1em;
          text-transform: uppercase;
        }

        .dash-rollingMetric strong {
          min-width: 0;
          font-size: clamp(.95rem, 2.1vw, 1.25rem);
          font-variant-numeric: tabular-nums;
          overflow-wrap: anywhere;
        }

        .dash-rollingRevenue {
          color: #b7eeff;
        }

        .dash-rollingProfit {
          color: #d7c0ff;
        }

        .dash-rollingCount {
          color: var(--muted);
          font-size: .8rem;
        }

        .dash-records {
          display: grid;
          width: 100%;
          min-width: 0;
          grid-template-columns: minmax(180px, .7fr) minmax(0, 1.3fr);
          align-items: center;
          gap: 16px;
          margin-top: 20px;
          padding: 12px 16px;
          border-color: rgba(203, 169, 104, .28);
          background:
            radial-gradient(ellipse at 10% 55%, rgba(183, 132, 61, .1), transparent 38%),
            linear-gradient(115deg, rgba(18, 15, 17, .94), rgba(8, 9, 14, .96), rgba(19, 15, 12, .92));
          box-shadow: 0 12px 30px rgba(0, 0, 0, .28), inset 0 1px 0 rgba(226, 190, 122, .06), 0 0 22px rgba(201, 155, 78, .07);
          animation: none;
        }

        .dash-recordsIntro > span,
        .dash-record > span {
          display: block;
          color: rgba(221, 190, 127, .86);
          font-size: 10px;
          font-weight: 850;
          letter-spacing: .13em;
          text-transform: uppercase;
        }

        .dash-recordsIntro h2 {
          margin: 4px 0 0;
          font-size: .96rem;
          color: rgba(247, 237, 216, .92);
        }

        .dash-recordsGrid {
          display: grid;
          width: 100%;
          min-width: 0;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        .dash-record {
          width: 100%;
          max-width: 100%;
          min-width: 0;
          display: grid;
          grid-template-columns: 1fr auto;
          align-items: baseline;
          gap: 2px 12px;
          padding: 9px 12px;
          border: 1px solid rgba(190, 145, 255, .15);
          border-radius: 12px;
          border-color: rgba(201, 165, 101, .16);
          background: linear-gradient(125deg, rgba(28, 23, 18, .64), rgba(8, 9, 14, .72));
        }

        .dash-record > span {
          min-width: 0;
          color: var(--muted);
          letter-spacing: .09em;
        }

        .dash-record strong {
          min-width: 0;
          grid-column: 2;
          grid-row: 1 / span 2;
          color: #f2dfb6;
          font-size: clamp(1rem, 2vw, 1.2rem);
          text-shadow: 0 0 12px rgba(215, 173, 94, .22);
          white-space: nowrap;
          text-align: right;
        }

        .dash-record small {
          color: rgba(214, 204, 184, .64);
          font-size: .76rem;
        }

        .dash-yearlyTracker {
          margin-bottom: 16px;
          border-color: rgba(128, 189, 255, .18);
          background: linear-gradient(125deg, rgba(20, 17, 53, .58), rgba(31, 14, 53, .48), rgba(10, 25, 47, .5));
          animation: none;
        }

        .dash-yearlyHeader {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 10px;
        }

        .dash-yearlyEyebrow,
        .dash-annualGoal > span {
          color: var(--amber);
          font-size: 10px;
          font-weight: 850;
          letter-spacing: .13em;
          text-transform: uppercase;
        }

        .dash-yearlyHeader h2 {
          margin: 4px 0;
          font-size: 1.25rem;
        }

        .dash-yearlyHeader p {
          margin: 0;
          color: var(--muted);
          font-size: .86rem;
        }

        .dash-annualGoal {
          flex: 0 0 auto;
          padding: 10px 14px;
          border: 1px solid rgba(185, 157, 255, .22);
          border-radius: 12px;
          background: rgba(9, 9, 30, .48);
          text-align: right;
        }

        .dash-annualGoal strong {
          display: block;
          margin-top: 2px;
          color: #f0d7ff;
          font-size: 1.35rem;
          text-shadow: 0 0 16px rgba(192, 132, 255, .35);
        }

        .dash-yearlyProgress {
          margin-bottom: 10px;
          padding: 0;
        }

        .dash-yearlyStats {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 10px;
        }

        .dash-yearlyStats > div {
          display: flex;
          flex-direction: column;
          gap: 3px;
        }

        .dash-yearlyStats span {
          color: var(--muted);
          font-size: .72rem;
          letter-spacing: .06em;
          text-transform: uppercase;
        }

        .dash-yearlyStats strong {
          color: var(--text);
          font-size: 1rem;
          font-weight: 850;
        }

        .dash-yearlyStats .ahead strong { color: #9fffd1; }
        .dash-yearlyStats .behind strong { color: #ff9fca; }
        .dash-yearlyStats .onPace strong { color: #a9f4ff; }

        .dash-yearlyTrack,
        .dash-yearMonthTrack {
          height: 8px;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,.09);
          border-radius: 999px;
          background: rgba(255,255,255,.06);
        }

        .dash-yearlyBar,
        .dash-yearMonthBar {
          height: 100%;
          border-radius: inherit;
          background: linear-gradient(90deg, #7165ff, #d879ff 55%, #70e7ff);
          box-shadow: 0 0 14px rgba(185, 116, 255, .38);
          transition: width 180ms ease;
        }

        .dash-yearlyFootnote {
          margin-top: 7px;
          color: rgba(211, 199, 240, .68);
          font-size: .72rem;
        }

        .dash-yearMonths {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 4px 10px;
        }

        .dash-yearMonth {
          min-width: 0;
          padding: 7px 5px;
          border-bottom: 1px solid rgba(185, 157, 255, .1);
          background: transparent;
        }

        .dash-yearMonth.isCurrent {
          border-color: rgba(245, 220, 150, .48);
          background: rgba(245, 220, 150, .035);
          --year-month-color: 245, 220, 150;
        }

        .dash-yearMonth.isCurrent > strong,
        .dash-yearMonth.isCurrent .dash-yearMonthStatus {
          color: rgb(var(--year-month-color));
        }

        .dash-yearMonth.isCurrent .dash-yearMonthBar {
          background: linear-gradient(90deg, rgba(var(--year-month-color), .72), rgb(var(--year-month-color)), #fff);
          box-shadow: 0 0 12px rgba(var(--year-month-color), .52);
        }

        .dash-yearMonth.isUpcoming {
          opacity: .63;
        }

        .dash-yearEmpty {
          grid-column: 1 / -1;
          padding: 14px;
          border: 1px dashed rgba(185, 157, 255, .24);
          border-radius: 12px;
          color: var(--muted);
          text-align: center;
        }

        .dash-yearMonthHeader {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4px;
          color: var(--muted);
          font-size: .72rem;
          font-weight: 750;
        }

        .dash-yearMonthHeader small {
          color: #a9f4ff;
          font-size: .62rem;
          text-transform: uppercase;
        }

        .dash-yearMonth > strong {
          display: block;
          margin: 6px 0 2px;
          color: var(--text);
          font-size: clamp(.85rem, 1.4vw, 1rem);
          white-space: nowrap;
        }

        .dash-yearMonthStatus {
          display: block;
          min-height: 1.15em;
          margin-bottom: 6px;
          color: var(--muted);
          font-size: .68rem;
        }

        .dash-yearMonth:not(.isUpcoming) .dash-yearMonthStatus {
          color: #ffb6df;
        }

        .dash-yearMonthTrack {
          height: 4px;
        }

        .dash-weekGoalTotals {
          display: flex;
          align-items: baseline;
          gap: 8px;
          margin-bottom: 12px;
        }

        .dash-weekGoalTotals strong {
          font-size: clamp(1.7rem, 5vw, 2.4rem);
          font-weight: 900;
          color: var(--red-3);
        }

        .dash-weekGoalTotals span,
        .dash-weekGoalFooter {
          color: var(--muted);
          font-size: 0.9rem;
        }

        .dash-weekGoalTrack {
          height: 14px;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 999px;
          background: rgba(255,255,255,0.06);
        }

        .dash-weekGoalBar {
          height: 100%;
          border-radius: inherit;
          background: linear-gradient(90deg, #8d55ff, #e873ff 52%, #70e7ff);
          box-shadow: 0 0 18px rgba(185, 116, 255, .42);
          transition: width 180ms ease;
        }

        .dash-weekGoalFooter {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          margin-top: 8px;
        }

        .dash-cardHeader {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 12px;
          flex-wrap: wrap;
        }

        .dash-cardHeader h2 {
          margin: 0;
          font-size: 1.1rem;
        }

        .dash-cardHeader span {
          color: var(--amber);
          font-size: 11px;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          font-weight: 800;
        }

        .dash-table {
          display: grid;
          gap: 8px;
          margin-bottom: 16px;
        }

        .dash-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto auto;
          gap: 12px;
          align-items: center;
          padding: 10px 12px;
          background: rgba(143, 102, 210, .075);
          border: 1px solid rgba(204, 173, 255, .1);
          border-radius: 10px;
        }

        .dash-row span {
          color: var(--muted);
          font-size: 0.9rem;
        }

        .dash-row strong {
          color: var(--red-3);
          font-size: 0.95rem;
          font-weight: 800;
        }

        .dash-row em {
          color: var(--amber);
          font-style: normal;
          font-size: 0.8rem;
          font-weight: 700;
          text-align: right;
        }

        .dash-chartWrap {
          border: 1px solid var(--line);
          border-radius: 14px;
          background: rgba(19, 13, 38, .52);
          padding: 12px 8px 8px;
          overflow-x: auto;
        }

        .dash-chart {
          display: flex;
          align-items: flex-end;
          justify-content: flex-start;
          gap: 10px;
          min-height: 260px;
          padding-top: 8px;
          width: max-content;
          min-width: 100%;
        }

        .dash-barItem {
          flex: 0 0 56px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          min-width: 56px;
        }

        .dash-barTrack {
          width: 44px;
          height: 180px;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          background: rgba(141, 103, 206, .08);
          border: 1px solid rgba(204, 173, 255, .1);
          border-radius: 8px 8px 0 0;
          overflow: hidden;
        }

        .dash-bar {
          width: 100%;
          min-height: 10%;
          background: linear-gradient(180deg, #a9f4ff, #a46cff 45%, #e873ff);
          border-radius: 8px 8px 0 0;
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 0 20px rgba(167,112,255,.38);
        }

        .dash-barValue {
          font-size: 9px;
          font-weight: 800;
          color: var(--amber);
          text-align: center;
          white-space: nowrap;
        }

        .dash-barLabel {
          font-size: 9px;
          color: var(--muted);
          text-align: center;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          font-weight: 700;
        }

        @media (max-width: 760px) {
          .dash-page { padding: 10px; }

          .dash-records {
            grid-template-columns: 1fr;
          }

          .dash-recordsGrid {
            grid-template-columns: 1fr;
          }

          .dash-goalsGrid {
            grid-template-columns: 1fr;
          }

          .dash-yearMonths {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }

          .dash-kpiGrid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .dash-chart {
            min-height: 220px;
            gap: 8px;
          }

          .dash-barTrack {
            height: 150px;
            width: 38px;
          }

          .dash-barItem {
            flex-basis: 48px;
            min-width: 48px;
          }
        }

        @media (max-width: 560px) {
          .dash-top {
            align-items: flex-start;
            flex-direction: column;
          }

          .dash-rollingGrid {
            display: flex;
            overflow-x: auto;
            padding-bottom: 6px;
            scroll-snap-type: x mandatory;
            scroll-behavior: smooth;
            overscroll-behavior-x: contain;
            scrollbar-width: thin;
            scrollbar-color: rgba(165, 143, 232, .5) transparent;
          }

          .dash-rollingCard {
            flex: 0 0 84%;
            max-width: 300px;
            scroll-snap-align: start;
          }

          .dash-rollingSwipeHint {
            display: block;
            margin-top: 2px;
            color: var(--muted);
            font-size: .72rem;
          }

          .dash-goalsGrid {
            grid-template-columns: 1fr;
          }

          .dash-yearMonths {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .dash-yearlyStats {
            grid-template-columns: 1fr;
          }

          .dash-records {
            grid-template-columns: 1fr;
            min-width: 0;
            padding: 12px;
            overflow: hidden;
          }

          .dash-recordsGrid {
            grid-template-columns: 1fr;
            min-width: 0;
          }

          .dash-record {
            grid-template-columns: minmax(0, 1fr);
            gap: 3px;
          }

          .dash-record strong {
            grid-column: 1;
            grid-row: auto;
            max-width: 100%;
            font-size: clamp(.95rem, 5vw, 1.15rem);
            text-align: left;
            white-space: normal;
            overflow-wrap: anywhere;
            word-break: break-word;
          }

          .dash-record small {
            min-width: 0;
            overflow-wrap: anywhere;
          }

          .dash-tools {
            width: 100%;
            display: grid;
            grid-template-columns: 1fr auto;
          }

          .dash-select {
            width: 100%;
            min-width: 0;
          }

          .dash-kpiGrid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }

          .dash-kpi {
            padding: 11px;
          }

          .dash-kpiValue {
            font-size: .98rem;
          }

          .dash-select,
          .dash-tools .btn {
            min-height: 44px;
          }

          .dash-brandWrap {
            width: 100%;
          }

          .dash-brandWrap h1 {
            font-size: clamp(1.85rem, 8vw, 2.45rem);
          }

          .dash-row {
            grid-template-columns: 1fr auto;
          }

          .dash-row em {
            display: none;
          }

          .dash-chartWrap {
            padding: 10px 6px 6px;
          }

          .dash-barTrack {
            height: 120px;
            width: 34px;
          }

          .dash-barItem {
            flex-basis: 42px;
            min-width: 42px;
          }

          .dash-barValue {
            font-size: 8px;
          }

          .dash-barLabel {
            font-size: 8px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .dashboardLayout::before,
          .dashboardLayout::after,
          .dash-page .dash-card,
          .dash-nebulaCloud,
          .dash-nebulaCore,
          .dash-nebulaOrbit,
          .dash-nebulaStar,
          .dash-yearMonth.isCurrent,
          .dash-brandWrap h1 {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}
