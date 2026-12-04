import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface SocialLinkField {
  platform: string;
  value: string;
}

/**
 * The link rows of the claim form. Every row is named the same way ("Platform
 * 2", "Link or handle 2"): only row 1 used to carry labels, so the others had
 * no name at all. The API names a bad row `socialLinks.<index>.<key>`.
 */
export function ClaimLinkRows({
  links,
  errors,
  onChange,
  onRemove,
}: {
  links: SocialLinkField[];
  errors: Record<string, string>;
  onChange: (index: number, field: keyof SocialLinkField, value: string) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <>
      {links.map((link, index) => {
        const n = index + 1;
        return (
          <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="sm:w-36 sm:flex-none">
              <Input
                id={`claim-link-platform-${n}`}
                name={`socialLinks.${index}.platform`}
                label={`Platform ${n}`}
                value={link.platform}
                error={errors[`socialLinks.${index}.platform`]}
                onChange={e => onChange(index, 'platform', e.target.value)}
                placeholder="Instagram"
              />
            </div>
            <div className="min-w-0 sm:flex-1">
              <Input
                id={`claim-link-value-${n}`}
                name={`socialLinks.${index}.value`}
                label={`Link or handle ${n}`}
                value={link.value}
                error={errors[`socialLinks.${index}.value`]}
                onChange={e => onChange(index, 'value', e.target.value)}
                placeholder="https://…"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start sm:mt-7"
              onClick={() => onRemove(index)}
              aria-label={`Remove link ${n}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        );
      })}
    </>
  );
}
