export type ProPlanId = "pro_month" | "pro_year";

export const PLAN_DAYS: Record<ProPlanId, number> = {
  pro_month: 30,
  pro_year: 365,
};

export function isProPlanId(v: string): v is ProPlanId {
  return v === "pro_month" || v === "pro_year";
}

/** Для промо и прочих дневных грантов — ближайший идентификатор плана в subscriptions.plan. */
export function planIdForGrantDays(days: number): ProPlanId {
  return days >= PLAN_DAYS.pro_year ? "pro_year" : "pro_month";
}