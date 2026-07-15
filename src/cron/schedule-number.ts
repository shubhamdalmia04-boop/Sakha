/** Coerces cron schedule number fields with strict finite-number parsing. */
import { parseStrictFiniteNumber } from "@sakha/normalization-core/number-coercion";

/** Coerces schedule numeric fields without accepting partial or non-finite numbers. */
export function coerceFiniteScheduleNumber(value: unknown): number | undefined {
  return parseStrictFiniteNumber(value);
}
