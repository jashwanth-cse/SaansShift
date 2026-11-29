/** Presentation of calculated values without turning unknown values into zero. */
/**
 * Formats a finite number to `decimals` fixed decimal places, or `"Unknown"` if missing.
 */
export function formatRounded(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return "Unknown";
  return value.toFixed(decimals);
}

/**
 * Formats an exposure proxy cleanly without unnecessary `.0` decimals.
 */
export function formatProxyIntOrDec(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Unknown";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
