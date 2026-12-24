/** A failed save says which field, in the form's words, and never the database's. */
import { insertErrorResponse } from '@/lib/api/insertError';

vi.mock('next/server', async () => ({
  NextRequest: (await import('next/dist/server/web/spec-extension/request')).NextRequest,
  NextResponse: (await import('next/dist/server/web/spec-extension/response')).NextResponse,
}));

async function answer(error: unknown) {
  const response = insertErrorResponse(error);
  if (!response) {
    return null;
  }
  const body = await response.json();
  return { status: response.status, message: body.error.message, details: body.error.details };
}

const refused = (table: string, constraint: string) => ({
  code: '23514',
  message: `new row for relation "${table}" violates check constraint "${constraint}"`,
});

it('a missing value names its field', async () => {
  expect(
    await answer({
      code: '23502',
      message:
        'null value in column "start_date" of relation "events" violates not-null constraint',
    })
  ).toEqual({
    status: 400,
    message: 'The start date is missing. Fill it in and save again.',
    details: {
      fields: [
        { field: 'start_date', message: 'The start date is missing. Fill it in and save again.' },
      ],
    },
  });
});

it('a refused value names its field, however the constraint is spelled', async () => {
  const say = async (e: unknown) => (await answer(e))?.message;
  expect(await say(refused('user_services', 'user_services_hourly_rate_check'))).toBe(
    'This hourly rate is not accepted. Change it and save again.'
  );
  expect(await say(refused('events', 'events_event_type_check'))).toBe(
    'This type of event is not accepted. Change it and save again.'
  );
  expect(await say(refused('loans', 'check_interest_rate'))).toBe(
    'This interest rate is not accepted. Change it and save again.'
  );
});

it('a column nobody named gets the general sentence, not its database name', async () => {
  const missing = await answer({ code: '23502', message: 'null value in column "actor_id" of …' });
  expect(missing?.message).toBe('Something required is missing. Check the form and save again.');
  const check = await answer(refused('loans', 'loans_xyz_check'));
  expect(check?.message).toBe('One of the values is not accepted. Check the form and save again.');
});

it('a duplicate is a 409 that names what is taken', async () => {
  expect(
    await answer({ code: '23505', message: 'dup', details: 'Key (slug)=(choir) already exists.' })
  ).toMatchObject({
    status: 409,
    message: 'This web address is already taken. Choose another one and save again.',
  });
  expect((await answer({ code: '23505', message: 'dup' }))?.message).toBe(
    'You already have one like this. Nothing new was saved.'
  );
});

it('what the person cannot fix stays with the caller', async () => {
  for (const error of [
    { code: '42501', message: 'rls' },
    { code: '42703' },
    new Error('x'),
    null,
  ]) {
    expect(await answer(error)).toBeNull();
  }
});

it('a rule about two values names the one to look at', async () => {
  expect((await answer(refused('loans', 'loans_check')))?.message).toBe(
    'This amount still owed is not accepted. Change it and save again.'
  );
});
