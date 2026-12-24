import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';
import type { TaskAttachment } from '@/services/planner/task-attachment-shape';
import { addTodoFiles, removeTodoFile } from '@/services/planner/todo-files';

const ANA = '11111111-1111-4111-8111-111111111111';
const photo: TaskAttachment = {
  kind: 'image',
  path: `${ANA}/tasks/a.png`,
  name: 'a.png',
  mimeType: 'image/png',
};
const link: TaskAttachment = { kind: 'link', url: 'https://a.example/', label: 'a.example' };
const file = { kind: 'text' as const, name: 'notes.txt', content: 'hello' };
const zone = 'Europe/Zurich';

let db = createPlannerDb();
beforeEach(() => {
  db = createPlannerDb({
    tasks: [{ id: 't1', created_by: ANA, title: 'Tax', attachments: [photo, link] }],
  });
});
const kept = () => db.table('tasks')[0].attachments;

describe('what is on a to-do', () => {
  it('a new file is stored first, then put after what is there', async () => {
    const stored: TaskAttachment = { kind: 'text', path: `${ANA}/tasks/n.txt`, name: 'notes.txt' };
    const store = vi.fn(async () => [stored]);
    const done = await addTodoFiles(db.client, ANA, 't1', { files: [file] }, zone, store);
    expect(done).toMatchObject({ ok: true, todo: { attachments: [photo, link, stored] } });
  });

  it('a file that could not be stored changes nothing', async () => {
    const done = await addTodoFiles(
      db.client,
      ANA,
      't1',
      { files: [file] },
      zone,
      async () => null
    );
    expect(done).toMatchObject({ ok: false, code: 'failed' });
    expect(kept()).toEqual([photo, link]);
  });

  it('one is taken off by its file or address, and can be put back once', async () => {
    await removeTodoFile(db.client, ANA, 't1', photo.path, zone);
    expect(kept()).toEqual([link]);
    await addTodoFiles(db.client, ANA, 't1', { back: photo }, zone);
    await addTodoFiles(db.client, ANA, 't1', { back: photo }, zone);
    expect(kept()).toEqual([link, photo]);
  });

  it('never takes a file out of somebody else’s folder, nor changes their to-do', async () => {
    const theirs = { ...photo, path: '22222222-2222-4222-8222-222222222222/tasks/x.png' };
    expect(await addTodoFiles(db.client, ANA, 't1', { back: theirs }, zone)).toMatchObject({
      code: 'not_yours',
    });
    expect(await removeTodoFile(db.client, 'ben', 't1', photo.path, zone)).toMatchObject({
      code: 'not_found',
    });
    expect(kept()).toEqual([photo, link]);
  });
});
