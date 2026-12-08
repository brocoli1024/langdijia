import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
export function trustedRun(p: JWTPayload) {
  return (
    p.repository_id === "1480630007" &&
    p.ref === "refs/heads/main" &&
    p.workflow_ref ===
      "brocoli1024/langdijia/.github/workflows/reminders.yml@refs/heads/main" &&
    ["schedule", "workflow_dispatch", "push"].includes(String(p.event_name))
  );
}
export async function authorizedReminder(header: string | null) {
  if (!header?.startsWith("Bearer ")) return false;
  try {
    const { payload } = await jwtVerify(header.slice(7), keys, {
      issuer,
      audience: "https://langdijia.onrender.com/api/reminders",
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat"],
      maxTokenAge: "6m",
    });
    return trustedRun(payload);
  } catch {
    return false;
  }
}
