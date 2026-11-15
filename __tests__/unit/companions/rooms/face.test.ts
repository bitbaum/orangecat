import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { discPath, parseFaceUrl } from '@/config/companion-avatars';
import { pictureUrlFor } from '@/lib/companions/picture';
import { updateRoomSchema } from '@/lib/api/companion-rooms';

/**
 * A group chat's own face: one of our discs by token, a picture in our own
 * storage, or null for its members' faces again. Never any other URL.
 */
describe('a group chat’s own face', () => {
  const face = { disc: 'v-abc123' };

  it('takes a disc, null, a name, or a name and a face', () => {
    expect(updateRoomSchema.safeParse({ face }).success).toBe(true);
    expect(updateRoomSchema.safeParse({ face: null }).success).toBe(true);
    expect(updateRoomSchema.safeParse({ title: 'Site crew' }).success).toBe(true);
    expect(updateRoomSchema.safeParse({ title: 'Site crew', face }).success).toBe(true);
  });

  it('refuses a malformed disc, a picture from elsewhere, and a change of nothing', () => {
    expect(updateRoomSchema.safeParse({ face: { disc: 'Not A Token!' } }).success).toBe(false);
    expect(updateRoomSchema.safeParse({ face: 'https://example.com/a.png' }).success).toBe(false);
    expect(updateRoomSchema.safeParse({ face: { url: 'https://example.com/a.png' } }).success).toBe(
      false
    );
    expect(updateRoomSchema.safeParse({}).success).toBe(false);
    expect(updateRoomSchema.safeParse({ title: ' ' }).success).toBe(false);
  });

  it('is stored as a face the list can draw without a request', () => {
    expect(parseFaceUrl(pictureUrlFor(face))).toEqual(face);
    expect(pictureUrlFor(face)).toBe(discPath(face.disc));
  });

  it('adds the column without touching a room that has none', () => {
    const sql = readFileSync(
      'supabase/migrations/20261113170000_a_group_chat_can_have_its_own_face.sql',
      'utf8'
    );
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS avatar_url TEXT/);
    expect(sql).not.toMatch(/NOT NULL|DROP /);
  });
});
