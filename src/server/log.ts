import pino from "pino";
const logger = pino({
  base: undefined,
  level: process.env.LOG_LEVEL || "info",
});
export function operation(
  name:
    | "health_error"
    | "sign_in"
    | "sign_out"
    | "registration"
    | "payment_callback",
  outcome: "ok" | "failed",
) {
  logger.info({ operation: name, outcome });
}
