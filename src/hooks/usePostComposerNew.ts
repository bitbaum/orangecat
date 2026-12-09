import { useState, useCallback, useEffect, useMemo } from 'react';
import { logger } from '@/utils/logger';
import { useAuth } from '@/hooks/useAuth';
import {
  MAX_POST_IMAGES,
  type TimelineVisibility,
  type TimelineDisplayEvent,
  type PostImageMeta,
} from '@/types/timeline';
import { usePostDraft, type PostDraftController } from '@/hooks/usePostDraft';
import { fetchUserProjects, type UserProject } from '@/services/timeline/utils/post-composer';
import { usePostSubmission } from './usePostSubmission';
import { TIMELINE_CONTENT_LIMITS } from '@/config/timeline';

export interface PostComposerOptions {
  subjectType?: 'profile' | 'project';
  subjectId?: string;
  allowProjectSelection?: boolean;
  defaultVisibility?: TimelineVisibility;
  onSuccess?: (event?: TimelineDisplayEvent) => void;
  onOptimisticUpdate?: (event: TimelineDisplayEvent) => void;
  debounceMs?: number;
  enableDrafts?: boolean;
  enableRetry?: boolean;
  maxLength?: number;
  /** Parent event ID for replies/comments */
  parentEventId?: string;
  /**
   * What the composer opens with — a share intent (config/share.ts) or any
   * caller that already knows the first line. Drafts are off while it is
   * set: a saved draft loading over it would replace the thing the reader
   * came to post with whatever they left half-typed last week.
   */
  initialContent?: string;
}

interface PostComposerState {
  draft: PostDraftController;
  content: string;
  setContent: (content: string) => void;
  visibility: TimelineVisibility;
  setVisibility: (visibility: TimelineVisibility) => void;
  selectedProjects: string[];
  setSelectedProjects: (projects: string[]) => void;
  image: PostImageMeta | null;
  setImage: (image: PostImageMeta | null) => void;
  images: PostImageMeta[];
  addImage: (image: PostImageMeta) => void;
  removeImage: (index: number) => void;
  userProjects: UserProject[];
  loadingProjects: boolean;
  isPosting: boolean;
  error: string | null;
  postSuccess: boolean;
  retryCount: number;
  characterCount: number;
  isValid: boolean;
  canPost: boolean;
  handlePost: () => Promise<void>;
  toggleProjectSelection: (projectId: string) => void;
  reset: () => void;
  clearError: () => void;
  retry: () => Promise<void>;
}

export function usePostComposer(options: PostComposerOptions = {}): PostComposerState {
  const { user: authUser, profile } = useAuth();
  // The optimistic post is drawn from the profile, like the post that replaces it.
  const user = useMemo(() => (authUser ? { ...authUser, profile } : null), [authUser, profile]);
  const {
    subjectType = 'profile',
    subjectId,
    allowProjectSelection = false,
    defaultVisibility = 'public',
    onSuccess,
    onOptimisticUpdate,
    debounceMs = 300,
    initialContent,
    enableDrafts = initialContent === undefined,
    enableRetry = true,
    maxLength = TIMELINE_CONTENT_LIMITS.post,
    parentEventId,
  } = options;

  const [content, setContent] = useState(initialContent ?? '');
  const [visibility, setVisibility] = useState<TimelineVisibility>(defaultVisibility || 'public');
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [images, setImages] = useState<PostImageMeta[]>([]);
  const image = images[0] ?? null;
  const setImage = useCallback((next: PostImageMeta | null) => {
    setImages(next ? [next] : []);
  }, []);
  const addImage = useCallback((next: PostImageMeta) => {
    setImages(prev => (prev.length >= MAX_POST_IMAGES ? prev : [...prev, next]));
  }, []);
  const removeImage = useCallback((index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  }, []);
  const [userProjects, setUserProjects] = useState<UserProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  const draftSetters = useMemo(() => ({ setContent, setVisibility, setSelectedProjects }), []);
  const draft = usePostDraft(
    {
      ownerId: authUser?.id,
      subjectType,
      subjectId,
      parentEventId,
      enableDrafts,
      debounceMs,
      defaultVisibility,
    },
    { content, visibility, selectedProjects },
    draftSetters
  );
  const { clearDraft } = draft;

  useEffect(() => {
    if (!allowProjectSelection || !user?.id) {
      return;
    }
    setLoadingProjects(true);
    fetchUserProjects(user.id)
      .then(projects => {
        setUserProjects(projects);
        setLoadingProjects(false);
      })
      .catch(err => {
        setLoadingProjects(false);
        logger.error('Failed to load user projects', err, 'usePostComposer');
      });
  }, [allowProjectSelection, user?.id]);

  const characterCount = content.length;
  const isValid = content.trim().length > 0 && characterCount <= maxLength;
  const contentValid = isValid && !loadingProjects;

  const clearFormState = useCallback(() => {
    setContent('');
    setSelectedProjects([]);
    setImage(null);
  }, [setImage]);

  /**
   * Empty the composer once the post exists.
   *
   * This did not happen. A successful post called `clearDraft()`, which
   * discards the SAVED draft, and nothing called `clearFormState()`, which is
   * the one that owns `content` — so the text you had just posted stayed in the
   * box. Pressing post again then hit the server's duplicate guard ("You just
   * posted this"), which read as the button being broken rather than as having
   * already worked. `clearFormState` was reachable only from the offline path
   * and from `reset()`, neither of which a normal successful post touches.
   *
   * It belongs here rather than in usePostSubmission: this hook owns `content`,
   * and submission should not have to know how to empty someone else's state.
   */
  const handleSubmitted = useCallback(
    (event?: unknown) => {
      clearFormState();
      onSuccess?.(event as never);
    },
    [clearFormState, onSuccess]
  );

  const {
    isPosting,
    error,
    postSuccess,
    retryCount,
    canPost,
    handlePost,
    retry,
    clearError,
    resetSubmission,
  } = usePostSubmission({
    user,
    content,
    subjectType,
    subjectId,
    visibility,
    selectedProjects,
    parentEventId,
    image: image ?? undefined,
    images,
    onOptimisticUpdate,
    onSuccess: handleSubmitted,
    contentValid,
    enableRetry,
    clearDraft,
    onOfflineQueued: clearFormState,
  });

  const handleSetContent = useCallback(
    (newContent: string) => {
      setContent(newContent);
      if (error) {
        clearError();
      }
    },
    [error, clearError]
  );

  const reset = useCallback(() => {
    clearFormState();
    resetSubmission();
    clearDraft();
  }, [clearFormState, resetSubmission, clearDraft]);

  const toggleProjectSelection = useCallback((projectId: string) => {
    setSelectedProjects(prev =>
      prev.includes(projectId) ? prev.filter(id => id !== projectId) : [...prev, projectId]
    );
  }, []);

  return {
    draft,
    content,
    setContent: handleSetContent,
    visibility,
    setVisibility,
    selectedProjects,
    setSelectedProjects,
    image,
    setImage,
    images,
    addImage,
    removeImage,
    userProjects,
    loadingProjects,
    isPosting,
    error,
    postSuccess,
    retryCount,
    characterCount,
    isValid,
    canPost,
    handlePost,
    toggleProjectSelection,
    reset,
    clearError,
    retry,
  };
}
