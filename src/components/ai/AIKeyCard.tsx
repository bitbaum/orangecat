'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Key, Star, CheckCircle, AlertCircle, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { getAIProvider } from '@/data/aiProviders';
import { BADGE_COLORS } from '@/config/badge-colors';
import { UserApiKey } from './AIKeyManager';

interface AIKeyCardProps {
  apiKey: UserApiKey;
  isLoading: boolean;
  onSetPrimary: (id: string) => void;
  onRest?: (id: string, resting: boolean) => Promise<void>;
  onDelete: (key: UserApiKey) => void;
}

const REST_COPY = {
  keep: 'Keep it, but don’t use it',
  kept: 'This key is saved and nothing is spent on it.',
  inUse: 'Cat, bots and pictures may use this key.',
  badge: 'Kept, not used',
  notSaved: 'That did not save. Try again.',
};

export function AIKeyCard({
  apiKey: key,
  isLoading,
  onSetPrimary,
  onRest,
  onDelete,
}: AIKeyCardProps) {
  const [saving, setSaving] = useState(false);
  const rest = async (next: boolean) => {
    setSaving(true);
    try {
      await onRest?.(key.id, next);
    } catch {
      toast.error(REST_COPY.notSaved);
    } finally {
      setSaving(false);
    }
  };

  const keyProvider = getAIProvider(key.provider);

  return (
    <Card variant="minimal" className="p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'w-10 h-10 rounded-lg flex items-center justify-center',
              key.is_valid ? 'bg-status-positive-subtle' : 'bg-status-negative-subtle'
            )}
          >
            <Key
              className={cn(
                'w-5 h-5',
                key.is_valid ? 'text-status-positive' : 'text-status-negative'
              )}
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-medium">{key.key_name}</span>
              {key.is_primary && (
                <Badge className="bg-surface-raised text-fg-primary border-subtle">
                  <Star className="w-3 h-3 mr-1 fill-current" />
                  Primary
                </Badge>
              )}
              {key.resting ? (
                <Badge className="bg-surface-raised text-fg-secondary border-subtle">
                  {REST_COPY.badge}
                </Badge>
              ) : key.is_valid ? (
                <Badge className={BADGE_COLORS.success}>
                  <CheckCircle className="w-3 h-3 mr-1" />
                  Valid
                </Badge>
              ) : (
                <Badge className={BADGE_COLORS.error}>
                  <AlertCircle className="w-3 h-3 mr-1" />
                  Invalid
                </Badge>
              )}
            </div>
            <div className="text-sm text-fg-secondary flex items-center gap-2">
              <span>{keyProvider?.name || key.provider}</span>
              <span>•</span>
              <span className="font-mono">****{key.key_hint}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!key.is_primary && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onSetPrimary(key.id)}
              disabled={isLoading}
              title="Set as primary"
            >
              <Star className="w-4 h-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(key)}
            className="text-status-negative hover:text-status-negative/80 hover:bg-status-negative/10"
            title="Delete key"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
      {onRest && (
        <label className="mt-3 flex min-h-11 items-center gap-3 text-sm text-fg-primary">
          <Switch
            checked={key.resting}
            disabled={isLoading || saving}
            onCheckedChange={next => void rest(next)}
          />
          <span>
            {REST_COPY.keep}
            <span className="block text-fg-secondary">
              {key.resting ? REST_COPY.kept : REST_COPY.inUse}
            </span>
          </span>
        </label>
      )}
    </Card>
  );
}
