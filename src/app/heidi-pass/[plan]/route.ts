/**
 * GET /heidi-pass/<plan>?order=<id>: where Heidi's plan button leads. Keeps the
 * order while the buyer pays, and sends them to the product, where the ordinary
 * checkout takes over. Without an order there is nobody to start the plan for,
 * so the visitor chooses the plan in Heidi first.
 */
import { HEIDI_URL, isHeidiPlan } from '@/config/heidi-passes';
import {
  isPlanOrderId,
  PLAN_ORDER_COOKIE,
  PLAN_ORDER_COOKIE_DAYS,
  planOrderCookieValue,
} from '@/config/plan-products';
import { heidiPassProductId } from '@/services/plans/heidi';

export const dynamic = 'force-dynamic';

const away = (location: string, cookie?: string) =>
  new Response(null, {
    status: 302,
    headers: {
      Location: location,
      'Cache-Control': 'no-store',
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    },
  });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ plan: string }> }
): Promise<Response> {
  const { plan } = await params;
  if (!isHeidiPlan(plan)) {
    return away(`${HEIDI_URL}/plans`);
  }
  const order = new URL(request.url).searchParams.get('order');
  if (!isPlanOrderId(order)) {
    return away(`${HEIDI_URL}/plans?review=${plan}`);
  }
  const productId = await heidiPassProductId(plan);
  if (!productId) {
    return away(`${HEIDI_URL}/plans?review=${plan}`);
  }
  const value = planOrderCookieValue({ app: 'heidi', plan, order, productId });
  // Readable by the page: it shows the way back. It holds nothing the address did not.
  return away(
    `/products/${productId}`,
    `${PLAN_ORDER_COOKIE}=${value}; Path=/; Max-Age=${PLAN_ORDER_COOKIE_DAYS * 86_400}; SameSite=Lax; Secure`
  );
}
