'use client';
import { useEffect, useState } from 'react';
import { creativeDraftSchema, type CreativeForm } from '@/domain/creative/brief';
import { MORNING_SKETCH } from '@/domain/creative/music';
import { newStudioWork, type StudioWork } from '@/domain/creative/works';
import { IMAGE_PROMPT_LIMITS } from '@/config/images';
import { API_ROUTES } from '@/config/api-routes';
import { useStudioWorks } from './useStudioWorks';

export const EXAMPLE =
  'Light sadness in the morning. Early spring in my hometown, walking to school, in love for the first time. They do not feel the same way.';

/** The composed example keeps one id, so listening twice does not add it twice. */
const SKETCH_ID = 'morning-sketch';

interface Brief {
  feeling: string;
  form: CreativeForm;
  style: string;
}

export function useCreativeStudio() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const { works, add, update, remove } = useStudioWorks();
  const [feeling, setFeeling] = useState('');
  const [form, setForm] = useState<CreativeForm>('music');
  const [style, setStyle] = useState('');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [revision, setRevision] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsLogin, setNeedsLogin] = useState(false);
  const [imagePrompt, setImagePrompt] = useState('');

  // Explicitly opened, else the newest: a reload lands on the last work.
  const current = works.find(w => w.id === currentId) ?? works[0] ?? null;

  useEffect(() => {
    setImagePrompt(
      current?.form === 'image' ? current.draft.text.slice(0, IMAGE_PROMPT_LIMITS.max) : ''
    );
  }, [current?.id, current?.form, current?.draft.text]);

  async function request(brief: Brief, parent?: StudioWork, note = '') {
    if (busy) {
      return;
    }
    setBusy(true);
    setError('');
    setNeedsLogin(false);
    try {
      const response = await fetch(API_ROUTES.AI.CREATIVE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...brief,
          revision: note,
          previous: parent ? parent.draft.text : '',
          previousScore: parent?.form === 'music' ? parent.draft.score : undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setNeedsLogin(response.status === 401);
        throw new Error(result.error?.message || 'Could not create this work. Try again.');
      }
      const work = newStudioWork({
        ...brief,
        draft: creativeDraftSchema.parse(result.data),
        source: parent ? 'Revision' : 'AI-assisted draft',
        ...(parent ? { parentId: parent.id, note } : {}),
      });
      add(work);
      setCurrentId(work.id);
      setRevision('');
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not create a draft. Your brief is still here.'
      );
    } finally {
      setBusy(false);
    }
  }

  /** A new work from the brief on the left. */
  const create = () => request({ feeling, form, style });

  /** The shown work, changed by the note. Its own brief, whatever the form says now. */
  function revise() {
    if (current && revision.trim()) {
      void request(
        { feeling: current.feeling, form: current.form, style: current.style },
        current,
        revision.trim()
      );
    }
  }

  /** The same feeling in another form, in one tap. */
  function reinterpret(next: CreativeForm) {
    if (!current) {
      return;
    }
    setForm(next);
    void request({ feeling: current.feeling, form: next, style: current.style });
  }

  /** Open a kept work, and put its brief back on the left. */
  function open(id: string) {
    const work = works.find(w => w.id === id);
    if (!work) {
      return;
    }
    setCurrentId(id);
    setFeeling(work.feeling);
    setForm(work.form);
    setStyle(work.style);
    setRevision('');
    setError('');
  }

  async function generateImage() {
    if (!current || busy) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(API_ROUTES.AI.IMAGES_GENERATE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: imagePrompt }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error?.message || 'Could not generate the image.');
      }
      update(current.id, { image: result.data.url });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate an image.');
    } finally {
      setBusy(false);
    }
  }

  function audition() {
    const brief = { feeling: EXAMPLE, form: 'music' as const, style: 'Soft, spare, bittersweet' };
    setFeeling(brief.feeling);
    setForm(brief.form);
    setStyle(brief.style);
    setError('');
    add(
      newStudioWork(
        {
          ...brief,
          source: 'Composed example · no AI request',
          draft: {
            title: 'The road before the bell',
            text: 'A hesitant melody over warm minor chords. Space between the notes leaves the feeling unresolved; the last phrase almost returns home.',
            score: MORNING_SKETCH,
          },
        },
        new Date(),
        SKETCH_ID
      )
    );
    setCurrentId(SKETCH_ID);
  }

  /** The work now lives in My things too. */
  const markSaved = (id: string, documentId: string) => update(id, { documentId });

  function removeWork(id: string) {
    remove(id);
    if (id === current?.id) {
      setCurrentId(null);
    }
  }

  return {
    ready,
    feeling,
    setFeeling,
    form,
    setForm,
    style,
    setStyle,
    works,
    current,
    revision,
    setRevision,
    busy,
    error,
    needsLogin,
    imagePrompt,
    setImagePrompt,
    create,
    revise,
    reinterpret,
    open,
    removeWork,
    markSaved,
    generateImage,
    audition,
  };
}

export type CreativeStudioState = ReturnType<typeof useCreativeStudio>;
