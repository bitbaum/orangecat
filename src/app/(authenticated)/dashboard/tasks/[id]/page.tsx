import { redirect } from 'next/navigation';
import { todoHref } from '@/components/planner/task-actions';

/** One to-do opens in its sheet on the list; notifications link to this address. */
export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(todoHref((await params).id));
}
