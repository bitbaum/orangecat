'use server';

import { FIELDS } from '@bitbaum/adminkit';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { ROUTES } from '@/config/routes';
import { caller, team } from '@/lib/manage/access';
import { markRead } from '@/lib/manage/data';

/**
 * The back office's form actions. Each reads who is asking again: an action
 * is an address anybody can post to, whatever page showed the form.
 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function read(form: FormData) {
  if (!(await caller())) {
    notFound();
  }
  const id = String(form.get(FIELDS.id) ?? '');
  if (!UUID.test(id)) {
    return;
  }
  await markRead(id, form.get(FIELDS.done) === '1');
  revalidatePath('/manage/inbox');
}

/** People join and leave on the team group's own page; before there is one, it is made first. */
export async function toTeam() {
  if (!(await caller())) {
    notFound();
  }
  const group = await team();
  redirect(group ? ROUTES.GROUPS.VIEW(group.slug) : ROUTES.DASHBOARD.GROUPS_CREATE);
}
