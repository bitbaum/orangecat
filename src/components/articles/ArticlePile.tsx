'use client';

import { PileComposer, type PileResult } from '@bitbaum/writingkit/react';
import '@bitbaum/chatkit/styles.css';
import '@bitbaum/writingkit/styles.css';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { composeArticleFromPile } from '@/services/articles/ai-client';
import { uploadUserImage } from '@/services/images/upload';

/**
 * The front door of an empty article: throw everything in, Cat writes it.
 * Behaviour and layout are writingkit's `PileComposer`; OrangeCat supplies the
 * words, the microphone endpoint, picture storage and the compose route.
 */
export default function ArticlePile({
  userId,
  onComposed,
}: {
  userId: string;
  onComposed: (article: PileResult) => void;
}) {
  return (
    <div className="oc-article-pile">
      <PileComposer
        voice={CHAT_VOICE}
        onComposed={onComposed}
        labels={{
          title: 'Write with Cat',
          help: 'Throw in everything: your thoughts, a pasted chat, links, notes, pictures. Speak if that is easier. Cat writes the article with pictures and sources; you change what you like after.',
          writing: 'Cat is writing your article…',
        }}
        transport={{
          compose: async (items, { signal }) => {
            try {
              return await composeArticleFromPile(items, signal);
            } catch (error) {
              return {
                problem:
                  error instanceof Error
                    ? error.message
                    : 'Cat could not write the article. Your material is kept: try again.',
              };
            }
          },
          uploadImage: async file => {
            const result = await uploadUserImage(userId, file, 'article-inline');
            if (!result.success || !result.url) {
              throw new Error(result.error);
            }
            return { src: result.url };
          },
        }}
      />
    </div>
  );
}
