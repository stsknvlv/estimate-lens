// Plain-language number formatting shared by the UI and the written brief.
// Everything is expressed as "% longer / shorter than estimated", never as a
// bare ratio, so a reader does not need to know what a factor is.

const over = (factor: number) => Math.round((factor - 1) * 100);

/** "+83%" or "−18%" (compact, for bars and table cells). */
export function fmtDelta(factor: number) {
  const n = over(factor);
  return n === 0 ? "0%" : n > 0 ? `+${n}%` : `−${-n}%`;
}

/** "83% longer", "18% shorter" or "on estimate". */
export function fmtLonger(factor: number) {
  const n = over(factor);
  return n === 0 ? "on estimate" : n > 0 ? `${n}% longer` : `${-n}% shorter`;
}

/** Sentence form: "took 83% longer than estimated". */
export function tookPhrase(factor: number) {
  const n = over(factor);
  return n === 0 ? "took as long as estimated" : n > 0 ? `took ${n}% longer than estimated` : `took ${-n}% less time than estimated`;
}

/** The share to add to an estimate: 1.75 -> 75. Negative means trim. */
export const addPercent = (multiplier: number) => Math.round(((multiplier - 1) * 100) / 5) * 5;
