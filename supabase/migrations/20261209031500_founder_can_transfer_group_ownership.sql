-- A group founder can hand over founder ownership to another member in one
-- atomic step. Previously leaveGroup told founders "Transfer ownership or
-- delete the group", with no mechanism to transfer ownership.
--
-- Rollback: DROP FUNCTION public.transfer_group_founder(uuid, uuid).

CREATE OR REPLACE FUNCTION public.transfer_group_founder(
  p_group_id uuid,
  p_new_founder_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_caller_role text;
  v_target_role text;
BEGIN
  IF v_caller IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'not_signed_in',
      'error', 'Authentication required'
    );
  END IF;

  IF p_new_founder_id IS NULL OR p_new_founder_id = v_caller THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'invalid',
      'error', 'Choose another member to become the new founder'
    );
  END IF;

  SELECT role INTO v_caller_role
    FROM public.group_members
   WHERE group_id = p_group_id
     AND user_id = v_caller
     FOR UPDATE;

  IF NOT FOUND OR v_caller_role IS DISTINCT FROM 'founder' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'forbidden',
      'error', 'Only the current founder can transfer ownership'
    );
  END IF;

  SELECT role INTO v_target_role
    FROM public.group_members
   WHERE group_id = p_group_id
     AND user_id = p_new_founder_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'not_found',
      'error', 'That person is not a member of this group'
    );
  END IF;

  UPDATE public.group_members
     SET role = 'admin'
   WHERE group_id = p_group_id
     AND user_id = v_caller;

  UPDATE public.group_members
     SET role = 'founder'
   WHERE group_id = p_group_id
     AND user_id = p_new_founder_id;

  UPDATE public.groups
     SET created_by = p_new_founder_id
   WHERE id = p_group_id;

  INSERT INTO public.group_activities (group_id, user_id, activity_type, metadata)
  VALUES (
    p_group_id,
    v_caller,
    'transferred_ownership',
    jsonb_build_object('new_founder_id', p_new_founder_id)
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_group_founder(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_group_founder(uuid, uuid) TO authenticated;
