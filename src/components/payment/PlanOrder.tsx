'use client';

/**
 * A plan of another of our apps, on the page that sells it: how to begin
 * (nobody can be given a plan they did not choose there), and the way back
 * once it is paid.
 */
import { useSyncExternalStore } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import {
  PLAN_COPY,
  planOrderHref,
  planOrderIn,
  type PlanOrder as Order,
} from '@/config/plan-products';

const never = () => () => {};

/** The order this visitor came with for this product, if they did. */
export function usePlanOrder(productId: string): Order | null {
  const cookies = useSyncExternalStore(
    never,
    () => document.cookie,
    () => ''
  );
  const order = planOrderIn(cookies);
  return order?.productId === productId ? order : null;
}

/** In place of the ways to pay, when the plan has not been chosen in its app yet. */
export function PlanStartCard({ href }: { href: string }) {
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <p className="mb-0 font-medium text-fg-primary">{PLAN_COPY.startTitle}</p>
        <p className="mb-0 text-sm text-fg-secondary">{PLAN_COPY.startBody}</p>
        <Button href={href} className="w-full gap-2">
          {PLAN_COPY.startAction}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardContent>
    </Card>
  );
}

/** On the receipt: back to the app, where the plan is starting. Nothing for any other purchase. */
export function OpenPlan({ productId }: { productId: string }) {
  const order = usePlanOrder(productId);
  return order ? <Button href={planOrderHref(order)}>{PLAN_COPY.open}</Button> : null;
}
