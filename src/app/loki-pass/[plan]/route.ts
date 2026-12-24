/**
 * GET /loki-pass/<personal|pro|team>: where Loki's plan buttons lead. Sends the
 * buyer to the product page of that pass, where OrangeCat's ordinary checkout
 * takes over. A plan that is not for sale goes back to Loki's prices rather
 * than to a page that is not there.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { isLokiPlan } from '@/config/loki-passes';
import { lokiPassProductId } from '@/services/loki/passes';

export const dynamic = 'force-dynamic';

const LOKI_PRICES = 'https://loki.orangecat.ch/pricing';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ plan: string }> }
): Promise<NextResponse> {
  const { plan } = await params;
  const id = isLokiPlan(plan) ? await lokiPassProductId(plan) : null;
  // A relative address: behind the proxy the request's own host is internal.
  return new NextResponse(null, {
    status: 302,
    headers: { Location: id ? `/products/${id}` : LOKI_PRICES, 'Cache-Control': 'no-store' },
  });
}
