/** A copy of `value` without the keys whose value is `undefined` (null, 0 and false are kept). */
export function withoutUndefined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

/**
 * `{ ...base, ...patch }` where an `undefined` in the patch never overwrites a base value (T1.7
 * review ruling: settings merges on R1/R4 and in server actions, which can receive `undefined`).
 */
export function mergeDefined<B extends object, P extends object>(
  base: B,
  patch: P | undefined,
): B & Partial<P> {
  return { ...base, ...(patch ? withoutUndefined(patch) : {}) } as B & Partial<P>;
}
