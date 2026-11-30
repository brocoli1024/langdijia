import { mockPayment, paymentEvent, settle } from "@/server/payment";
export async function POST(request: Request) {
  const body = await request.text();
  if (!mockPayment.verify(body, request.headers.get("x-signature") || ""))
    return new Response(null, { status: 403 });
  let value;
  try {
    value = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }
  const event = paymentEvent.safeParse(value);
  if (!event.success) return new Response(null, { status: 400 });
  await settle(event.data);
  return Response.json({ ok: true });
}
