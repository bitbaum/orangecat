import { describe, expect, it } from 'vitest';
import { readTypedBeforeLoad } from '@/app/auth/useAuthForm';

const page = (fields: Record<string, string>) => ({
  getElementById: (id: string) => (id in fields ? ({ value: fields[id] } as never) : null),
});

describe('what was typed into sign-in before the page loaded', () => {
  it('is read off the page, field by field', () => {
    expect(readTypedBeforeLoad(page({ email: 'a@b.ch', password: 'secret' }))).toEqual({
      email: 'a@b.ch',
      password: 'secret',
      confirmPassword: '',
    });
  });

  it('is nothing on the server, and nothing when a field is not there', () => {
    expect(readTypedBeforeLoad(undefined)).toEqual({
      email: '',
      password: '',
      confirmPassword: '',
    });
    expect(readTypedBeforeLoad(page({}))).toEqual({ email: '', password: '', confirmPassword: '' });
  });
});
