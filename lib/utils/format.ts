const MINUTES_PER_DAY = 1_440;
const DOT = "·";

/**
 * Display label of a simulated minute (ENGINE.md section 6.1): minute 0 is Day 1 00:00, so 3,460 is
 * "Day 3 · 09:40". Seed posts have negative minutes and show as "Day 0 · HH:MM".
 */
export function formatSimLabel(simMinute: number): string {
  const minute = Math.floor(simMinute);
  const day = minute < 0 ? 0 : Math.floor(minute / MINUTES_PER_DAY) + 1;
  const ofDay = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = String(Math.floor(ofDay / 60)).padStart(2, "0");
  const mm = String(ofDay % 60).padStart(2, "0");
  return `Day ${day} ${DOT} ${hh}:${mm}`;
}
