/**
 * Freezes `value` and every object reachable from it, so template data cannot be changed at runtime
 * (a change throws in strict mode). Returns the same value; shared and cyclic references are visited
 * once.
 */
export function deepFreeze<T>(value: T): T {
  freezeAll(value, new WeakSet());
  return value;
}

function freezeAll(value: unknown, seen: WeakSet<object>): void {
  if (typeof value !== "object" || value === null || seen.has(value)) return;
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) freezeAll(Reflect.get(value, key), seen);
  Object.freeze(value);
}
