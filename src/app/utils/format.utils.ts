/** Format large request-per-second figures concisely (e.g. 12500 -> "12.5k"). */
export function formatCompactRps(rps: number): string {
  const rounded = Math.round(rps);
  if (rounded >= 1000) {
    return `${(rounded / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${rounded}`;
}
