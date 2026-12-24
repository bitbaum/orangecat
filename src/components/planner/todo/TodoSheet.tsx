'use client';

/**
 * One to-do, tapped: everything about it, changed where it stands. The same
 * sheet opens from the list, the calendar and a notification, and there is no
 * other form for a to-do.
 */
import { useCallback, useState } from 'react';
import { Sheet } from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import '@bitbaum/whenkit/styles.css';
import Button from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import { askCatOnOpen } from '@/lib/chat/cat-send-event';
import type { Todo } from '@/services/planner/todo-shape';
import { browserToday } from '../days';
import { FreeTimes } from '../FreeTimes';
import {
  DelegateLine,
  HandOver,
  handOver,
  useReportWatch,
  type Bot,
  type MyBots,
} from '../HandOver';
import { LoadingRows } from '../LoadingRows';
import { SavedLine } from '../SavedLine';
import { SavedText } from '../SavedText';
import { TaskAttachments } from '../TaskAttachments';
import { BotAsk } from '../TaskBot';
import { TryAgain } from '../TryAgain';
import { useRecord } from '../useRecord';
import { catAskForTask } from '../task-actions';
import { AskedBy } from './AskedBy';
import { AskSomeone } from './AskSomeone';
import { TODO_COPY as C } from './copy';
import { LokiLine, LokiSend } from './LokiSend';
import { editTodo, fetchTodo, takeOff, tickOff, untick, type TodoEdit } from './todo-calls';
import { TodoFiles } from './TodoFiles';
import { TodoWhen } from './TodoWhen';

interface TodoSheetProps {
  /** The to-do to show; null closes the sheet. */
  id: string | null;
  bots: MyBots;
  onClose: () => void;
  /** Something about it was saved: whoever lists it reads again. */
  onChanged: () => unknown;
  /** Give it an hour in the calendar. */
  onPlan: (title: string, day: string | null) => void;
}

export function TodoSheet({ id, ...rest }: TodoSheetProps) {
  return (
    <Sheet open={id !== null} onClose={rest.onClose} title={C.title} closeLabel={C.close}>
      <div className="oc-planner flex flex-col gap-5 p-4">
        {id && <OneTodo key={id} id={id} {...rest} />}
      </div>
    </Sheet>
  );
}

function OneTodo({
  id,
  bots,
  onClose,
  onChanged,
  onPlan,
}: Omit<TodoSheetProps, 'id'> & { id: string }) {
  const read = useCallback(() => fetchTodo(id), [id]);
  const change = useCallback((edit: TodoEdit) => editTodo(id, edit), [id]);
  const kept = useRecord<{ todo: Todo }, TodoEdit>(read, change, onChanged);
  const { state, save, write, reload, retry } = kept;
  const todo = kept.record?.todo ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useReportWatch(todo?.bot?.state === 'working', reload);

  if (state === 'loading') {
    return <LoadingRows label={C.loading} />;
  }
  if (state === 'failed') {
    return <TryAgain message={C.failed} onRetry={retry} />;
  }
  if (state === 'gone' || !todo) {
    return <p className="mb-0 text-base text-fg-secondary">{C.gone}</p>;
  }

  /** What ends with the sheet closed: a line with Undo takes its place. */
  async function finish(act: Promise<string | null>) {
    setBusy(true);
    const refused = await act;
    setBusy(false);
    setError(refused);
    if (!refused) {
      onClose();
    }
  }

  async function give(bot: Bot) {
    setBusy(true);
    const refused = await handOver(id, bot.id);
    setBusy(false);
    setError(refused);
    if (!refused) {
      await reload();
      onChanged();
    }
  }

  const reopen = () => void write(() => untick(id)).then(setError);
  const done = todo.done ? (
    <div className="flex items-center justify-between gap-3">
      <p className="mb-0 text-base text-fg-primary">{C.isDone}</p>
      <Button type="button" variant="outline" onClick={reopen}>
        {C.reopen}
      </Button>
    </div>
  ) : (
    <Button
      type="button"
      disabled={busy}
      onClick={() => void finish(tickOff({ ...todo, dueDay: todo.due_day }, onChanged))}
    >
      {C.done}
    </Button>
  );
  const problem = error && (
    <p role="alert" className="mb-0 text-sm text-status-negative">
      {error}
    </p>
  );

  if (todo.removed) {
    return (
      <>
        <p className="mb-0 text-base text-fg-secondary">{C.gone}</p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void write(() => editTodo(id, { removed: false })).then(setError)}
        >
          {C.back}
        </Button>
        {problem}
      </>
    );
  }
  if (!todo.editable) {
    return (
      <>
        <AskedTodo todo={todo} onAnswered={() => void reload().then(onChanged)} />
        {done}
        {problem}
      </>
    );
  }
  return (
    <>
      <SavedLine
        saving={kept.saving}
        onUndo={kept.canTakeBack ? () => void kept.takeBack().then(setError) : undefined}
      />
      <SavedText
        label={C.name}
        value={todo.title}
        maxLength={200}
        needed={C.needed}
        onSave={title => save({ title })}
      />
      <SavedText
        label={C.notes}
        value={todo.notes ?? ''}
        maxLength={5000}
        multiline
        placeholder={C.notesHint}
        onSave={notes => save({ notes: notes || null })}
      />
      {done}
      {problem}
      {!todo.done && (
        <>
          <TodoWhen todo={todo} today={browserToday()} save={save} />
          <FreeTimes
            taskId={id}
            onScheduled={() => {
              void reload();
              onChanged();
            }}
          />
        </>
      )}
      <TodoFiles todo={todo} write={write} />
      {!todo.done && (
        <>
          <div>
            {todo.bot && <DelegateLine delegate={todo.bot} bots={bots} />}
            <BotAsk
              delegate={todo.bot}
              bots={bots}
              onAnswered={() => void reload().then(onChanged)}
            />
            {todo.bot?.state !== 'working' && todo.bot?.state !== 'needs_you' && (
              <HandOver bots={bots} busy={busy} onPick={bot => void give(bot)} />
            )}
          </div>
          <LokiSend todo={todo} write={write} />
          <AskSomeone todoId={id} />
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onPlan(todo.title, todo.due_day)}
            >
              {C.plan}
            </Button>
            <Button
              href={ROUTES.DASHBOARD.CAT}
              variant="outline"
              onClick={() => askCatOnOpen(catAskForTask(todo, window.location.origin))}
            >
              {C.cat}
            </Button>
          </div>
        </>
      )}
      {todo.done && todo.loki && <LokiLine loki={todo.loki} />}
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => void finish(takeOff(todo, onChanged))}
        className="self-start text-status-negative"
      >
        {C.remove}
      </Button>
    </>
  );
}

/** One somebody else made: read it, answer them. It is changed by them. */
function AskedTodo({ todo, onAnswered }: { todo: Todo; onAnswered: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="mb-0 text-lg font-semibold text-fg-primary">{todo.title}</h2>
      {todo.notes && (
        <p className="mb-0 whitespace-pre-wrap text-base text-fg-secondary">{todo.notes}</p>
      )}
      <TaskAttachments title={todo.title} attachments={todo.attachments} />
      {todo.asked_by && <AskedBy taskId={todo.id} ask={todo.asked_by} onAnswered={onAnswered} />}
    </div>
  );
}
