import { redirect } from 'next/navigation';
import { ADD_PARAM } from '@/components/planner/task-actions';
import { ROUTES } from '@/config/routes';

/** A new to-do is one line on the list; this address is in links and in the search. */
export default function NewTaskPage() {
  redirect(`${ROUTES.DASHBOARD.TASKS}?${ADD_PARAM}=1`);
}
