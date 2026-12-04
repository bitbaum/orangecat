'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Trash2, Copy, Check } from 'lucide-react';
import EntityListShell from '@/components/entity/EntityListShell';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { ROUTES } from '@/config/routes';
import { API_ROUTES } from '@/config/api-routes';
import { logger } from '@/utils/logger';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { apiFieldErrors } from '@/lib/api/fieldErrors';
import { suggestedUsernameProblem } from '@/components/claim/claimFormFields';

interface SocialLinkField {
  platform: string;
  value: string;
}

const EMPTY_LINK: SocialLinkField = { platform: '', value: '' };

export default function NewProfileClaimPage() {
  const router = useRouter();
  const { copied, copy } = useCopyToClipboard();

  const [name, setName] = useState('');
  const [suggestedUsername, setSuggestedUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [website, setWebsite] = useState('');
  const [links, setLinks] = useState<SocialLinkField[]>([EMPTY_LINK]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [claimUrl, setClaimUrl] = useState<string | null>(null);
  // Field name (as the API names it) -> what is wrong with it, shown beside the input.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldError = (field: string) =>
    setFieldErrors(prev => {
      if (!(field in prev)) {
        return prev;
      }
      const rest = { ...prev };
      delete rest[field];
      return rest;
    });

  const updateLink = (index: number, field: keyof SocialLinkField, value: string) => {
    setLinks(prev => prev.map((link, i) => (i === index ? { ...link, [field]: value } : link)));
  };

  const removeLink = (index: number) => {
    setLinks(prev => prev.filter((_, i) => i !== index));
    // Rows below this one change number, so their errors no longer line up.
    setFieldErrors(prev =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith('socialLinks.')))
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) {
      return;
    }
    const problems: Record<string, string> = {};
    if (!name.trim()) {
      problems.name = 'Give the profile a name first.';
    }
    const usernameProblem = suggestedUsernameProblem(suggestedUsername);
    if (usernameProblem) {
      problems.suggestedUsername = usernameProblem;
    }
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) {
      document.getElementById(`claim-${Object.keys(problems)[0]}`)?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const socialLinks = links
        .filter(link => link.platform.trim() && link.value.trim())
        .map(link => ({ platform: link.platform.trim(), value: link.value.trim() }));

      const res = await fetch(API_ROUTES.PROFILE_CLAIMS.BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          bio: bio.trim() || undefined,
          avatarUrl: avatarUrl.trim() || undefined,
          website: website.trim() || undefined,
          suggestedUsername: suggestedUsername.trim() || undefined,
          socialLinks: socialLinks.length ? socialLinks : undefined,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        // A 422 names the fields at fault: put each beside its input. The toast
        // alone ("Invalid request") left the person to guess which one.
        const fromApi = apiFieldErrors(body);
        if (Object.keys(fromApi).length > 0) {
          setFieldErrors(fromApi);
          document.getElementById(`claim-${Object.keys(fromApi)[0]}`)?.focus();
        } else {
          toast.error(apiErrorMessage(body, 'Could not create the claim link.'));
        }
        return;
      }

      const url = `${window.location.origin}${body.data.claimUrl}`;
      setClaimUrl(url);
      toast.success('Claim link ready — send it to them.');
    } catch (error) {
      logger.error('Failed to create profile claim', error, 'ProfileClaims');
      toast.error('Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (claimUrl) {
    return (
      <EntityListShell title="Profile claim created" description="Send this link to them.">
        <Card variant="elevated" className="max-w-xl">
          <CardContent className="space-y-4 pt-6">
            <p className="text-sm text-fg-secondary">
              This link shows {name} a preview of the profile you drafted and lets them claim it
              with their own account. It stays private to them until they do.
            </p>
            <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-page p-3">
              <code className="flex-1 truncate text-sm text-fg-primary">{claimUrl}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => copy(claimUrl)}
                aria-label="Copy claim link"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => router.push(ROUTES.DASHBOARD.PROFILE_CLAIMS)}>
                View all claims
              </Button>
              <Button
                variant="ghost"
                onClick={() => router.push(ROUTES.DASHBOARD.PROFILE_CLAIMS_NEW)}
              >
                Draft another
              </Button>
            </div>
          </CardContent>
        </Card>
      </EntityListShell>
    );
  }

  return (
    <EntityListShell
      title="Draft a profile for someone"
      description="Fill in what you know — they'll see a preview and can claim it with their own account."
    >
      <form onSubmit={handleSubmit} noValidate className="max-w-xl space-y-6">
        <Card>
          <CardContent className="space-y-4 pt-6">
            <Input
              id="claim-name"
              label="Name"
              required
              value={name}
              error={fieldErrors.name}
              onChange={e => {
                setName(e.target.value);
                clearFieldError('name');
              }}
              placeholder="How they're known publicly"
            />
            <Input
              id="claim-suggestedUsername"
              label="Suggested username"
              value={suggestedUsername}
              error={fieldErrors.suggestedUsername}
              onChange={e => {
                setSuggestedUsername(e.target.value);
                clearFieldError('suggestedUsername');
              }}
              onBlur={() => {
                const problem = suggestedUsernameProblem(suggestedUsername);
                if (problem) {
                  setFieldErrors(prev => ({ ...prev, suggestedUsername: problem }));
                }
              }}
              placeholder="lila"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              description="At least 3 characters, e.g. jd-zurich — it becomes their Lightning address. They can change it. Left blank, OrangeCat assigns one."
            />
            <Textarea
              id="claim-bio"
              label="Bio"
              value={bio}
              error={fieldErrors.bio}
              onChange={e => {
                setBio(e.target.value);
                clearFieldError('bio');
              }}
              placeholder="A couple of sentences for their profile"
              rows={4}
            />
            <Input
              id="claim-avatarUrl"
              label="Avatar image URL"
              value={avatarUrl}
              error={fieldErrors.avatarUrl}
              onChange={e => {
                setAvatarUrl(e.target.value);
                clearFieldError('avatarUrl');
              }}
              placeholder="https://…"
            />
            <Input
              id="claim-website"
              label="Website"
              value={website}
              error={fieldErrors.website}
              onChange={e => {
                setWebsite(e.target.value);
                clearFieldError('website');
              }}
              placeholder="https://…"
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 pt-6">
            <p className={'text-sm font-medium text-fg-primary'}>Links</p>
            {links.map((link, index) => {
              // Every row is named the same way ("Platform 2", "Link or handle
              // 2"): only row 1 used to carry labels, so the others had no
              // name at all. The API names a bad row `socialLinks.<index>.<key>`.
              const n = index + 1;
              return (
                <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                  <div className="sm:w-36 sm:flex-none">
                    <Input
                      id={`claim-link-platform-${n}`}
                      name={`socialLinks.${index}.platform`}
                      label={`Platform ${n}`}
                      value={link.platform}
                      error={fieldErrors[`socialLinks.${index}.platform`]}
                      onChange={e => {
                        updateLink(index, 'platform', e.target.value);
                        clearFieldError(`socialLinks.${index}.platform`);
                      }}
                      placeholder="Instagram"
                    />
                  </div>
                  <div className="min-w-0 sm:flex-1">
                    <Input
                      id={`claim-link-value-${n}`}
                      name={`socialLinks.${index}.value`}
                      label={`Link or handle ${n}`}
                      value={link.value}
                      error={fieldErrors[`socialLinks.${index}.value`]}
                      onChange={e => {
                        updateLink(index, 'value', e.target.value);
                        clearFieldError(`socialLinks.${index}.value`);
                      }}
                      placeholder="https://…"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="self-start sm:mt-7"
                    onClick={() => removeLink(index)}
                    aria-label={`Remove link ${n}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLinks(prev => [...prev, { ...EMPTY_LINK }])}
            >
              <Plus className="mr-1 h-4 w-4" />
              Add another link
            </Button>
          </CardContent>
        </Card>

        <Button type="submit" size="lg" isLoading={isSubmitting} disabled={isSubmitting}>
          Create claim link
        </Button>
      </form>
    </EntityListShell>
  );
}
