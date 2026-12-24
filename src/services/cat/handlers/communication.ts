import { DATABASE_TABLES } from '@/config/database-tables';
import { isValidEntityType } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { TIMELINE_CONTENT_LIMITS } from '@/config/timeline';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { titleFromPost, writePost } from '@/services/timeline/post-writer';
import { loadPromotedCard } from '@/services/timeline/promoted-entity.server';
import { buildTimelineContexts } from '@/services/timeline/utils/timeline-contexts';
import type { ActionHandler } from './types';

const SEEN_BY = {
  public: 'for everyone',
  followers: 'for your followers',
  private: 'for you alone',
} as const;
const AUDIENCES = Object.keys(SEEN_BY) as (keyof typeof SEEN_BY)[];

export const communicationHandlers: Record<string, ActionHandler> = {
  post_to_timeline: async (supabase, userId, _actorId, params) => {
    // The same writer, limits and shape as the composer. `actorId` is the USER
    // id: despite its name, timeline_events.actor_id refers to the profile.
    const text = String(params.content ?? '').trim();
    if (!text) {
      return { success: false, error: 'The post is empty. Say what it should say.' };
    }
    if (text.length > TIMELINE_CONTENT_LIMITS.post) {
      return {
        success: false,
        error: `A post holds ${TIMELINE_CONTENT_LIMITS.post} characters and this has ${text.length}. Shorten it, or write it as an article.`,
      };
    }
    const visibility = AUDIENCES.find(a => a === (params.visibility ?? 'public'));
    if (!visibility) {
      return { success: false, error: 'visibility is public, followers or private.' };
    }

    const type = params.entity_type as string | undefined;
    const id = params.entity_id as string | undefined;
    const promotes = !!id && !!type && isValidEntityType(type);
    const page = promotes ? await loadPromotedCard(type, id) : null;
    if ((id || type) && !page) {
      return {
        success: false,
        error:
          'Nothing was posted. What it should promote has no public page, so nobody could open it. Publish it first, or post without it.',
      };
    }

    const result = await writePost(supabase, {
      eventType: 'status_update',
      actorId: userId,
      subjectType: promotes ? type : 'profile',
      subjectId: promotes ? id : userId,
      title: titleFromPost(text),
      description: text,
      visibility,
      metadata: {
        is_user_post: true,
        ...(page ? { linked_entity: { type, id, href: page.href } } : {}),
      },
      timelineContexts: buildTimelineContexts(
        'profile',
        userId,
        userId,
        promotes && type === 'project' ? [id] : [],
        visibility
      ),
    });
    if (!result.success || !result.event) {
      return { success: false, error: apiErrorMessage(result, 'Nothing was posted. Try again.') };
    }

    const snippet = text.length > 60 ? `${text.slice(0, 57)}…` : text;
    const what = page ? `Posted about ${page.title}` : 'Posted to your timeline';
    return {
      success: true,
      data: {
        id: result.event.id,
        url: ROUTES.POST(result.event.id),
        displayMessage: `${what}, ${SEEN_BY[visibility]}: "${snippet}"`,
      },
    };
  },

  send_message: async (supabase, userId, _actorId, params) => {
    // Resolve recipient: accept "@username" (preferred) or raw UUID (fallback)
    let recipientId = params.recipient_id as string | undefined;
    const recipientParam = (params.recipient as string | undefined) ?? recipientId;

    if (!recipientParam) {
      return { success: false, error: 'recipient is required' };
    }

    if (recipientParam.startsWith('@') || !recipientParam.match(/^[0-9a-f-]{36}$/i)) {
      // Looks like a username — resolve to user ID via profiles table
      const username = recipientParam.replace(/^@/, '');
      const { data: profile, error: profileError } = await supabase
        .from(DATABASE_TABLES.PROFILES)
        .select('id')
        .eq('username', username)
        .single();

      if (profileError || !profile) {
        return { success: false, error: `User @${username} not found` };
      }
      recipientId = profile.id as string;
    } else {
      recipientId = recipientParam;
    }

    // Find existing direct conversation via conversation_participants junction table
    // (conversations has no participant_1_id/participant_2_id columns — uses junction table)
    const { data: myParticipations } = await supabase
      .from(DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
      .select('conversation_id')
      .eq('user_id', userId)
      .eq('is_active', true);

    const myConvIds = (myParticipations || []).map(
      (r: { conversation_id: string }) => r.conversation_id
    );

    let conversationId: string | null = null;

    if (myConvIds.length > 0) {
      const { data: shared } = await supabase
        .from(DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
        .select('conversation_id')
        .eq('user_id', recipientId)
        .eq('is_active', true)
        .in('conversation_id', myConvIds)
        .limit(1)
        .maybeSingle();

      conversationId = (shared as { conversation_id: string } | null)?.conversation_id ?? null;
    }

    if (!conversationId) {
      // Create new direct conversation + both participant rows
      const { data: newConv, error: convError } = await supabase
        .from(DATABASE_TABLES.CONVERSATIONS)
        .insert({ created_by: userId, is_group: false })
        .select('id')
        .single();

      if (convError || !newConv) {
        return { success: false, error: convError?.message ?? 'Failed to create conversation' };
      }
      conversationId = (newConv as { id: string }).id;

      const { error: partError } = await supabase
        .from(DATABASE_TABLES.CONVERSATION_PARTICIPANTS)
        .insert([
          { conversation_id: conversationId, user_id: userId, role: 'member', is_active: true },
          {
            conversation_id: conversationId,
            user_id: recipientId,
            role: 'member',
            is_active: true,
          },
        ])
        .select();

      if (partError) {
        return { success: false, error: `Could not set up conversation: ${partError.message}` };
      }
    }

    // Send message
    const { data, error } = await supabase
      .from(DATABASE_TABLES.MESSAGES)
      .insert({
        conversation_id: conversationId,
        sender_id: userId,
        content: params.content,
        message_type: 'text',
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }
    const recipientDisplay = recipientParam?.startsWith('@')
      ? recipientParam
      : `@${recipientParam}`;
    return {
      success: true,
      data: {
        ...data,
        conversation_id: conversationId,
        displayMessage: `💬 Message sent to ${recipientDisplay}`,
      },
    };
  },

  reply_to_message: async (supabase, userId, _actorId, params) => {
    const { data, error } = await supabase
      .from(DATABASE_TABLES.MESSAGES)
      .insert({
        conversation_id: params.conversation_id,
        sender_id: userId,
        content: params.content,
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, data: { ...data, displayMessage: '💬 Reply sent' } };
  },
};
