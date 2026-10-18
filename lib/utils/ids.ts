import { v7 } from "uuid";

/**
 * UUID v7 primary keys (DATA_MODEL.md section 1): time-ordered, generated in the app because
 * Postgres has no built-in v7 generator. Ids never feed randomness or equality (section 9 rule 2).
 */
export function newId(): string {
  return v7();
}
