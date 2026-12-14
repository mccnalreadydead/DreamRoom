const wholeDollarFormatter = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function formatMoney(value: number): string {
  return wholeDollarFormatter.format(Number.isFinite(value) ? value : 0);
}
