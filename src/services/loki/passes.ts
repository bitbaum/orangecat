/** The Loki passes as products here, as src/config/loki-passes.ts says. */
import { LOKI_PASSES, type LokiPlan } from '@/config/loki-passes';
import { planProductId } from '@/services/plans/product';

/** The id of the product to buy for this plan; null when it is not for sale. */
export function lokiPassProductId(plan: LokiPlan): Promise<string | null> {
  return planProductId(`loki:${plan}`, () => {
    const pass = LOKI_PASSES.find(p => p.plan === plan);
    return pass && pass.price !== null ? pass : null;
  });
}
