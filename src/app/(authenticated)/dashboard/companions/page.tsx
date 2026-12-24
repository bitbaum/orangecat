'use client';

import EntityDashboardPage from '@/components/entity/EntityDashboardPage';
import { aiAssistantEntityConfig } from '@/config/entities/ai-assistants';
import type { AIAssistant } from '@/types/database';

export default function AIAssistantsDashboardPage() {
  return (
    <EntityDashboardPage<AIAssistant>
      config={aiAssistantEntityConfig}
      title={`My ${aiAssistantEntityConfig.namePlural}`}
      description="Each has its own job and remembers the person it talks to"
      createButtonLabel="Make a bot"
    />
  );
}
