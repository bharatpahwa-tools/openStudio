/** Format large request-per-second figures concisely (e.g. 12500 -> "12.5k", 1500000 -> "1.5M"). */
export function formatCompactRps(rps: number): string {
  const rounded = Math.round(rps);
  if (rounded >= 1_000_000_000) {
    return `${(rounded / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
  }
  if (rounded >= 1_000_000) {
    return `${(rounded / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (rounded >= 1000) {
    return `${(rounded / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${rounded}`;
}
