CREATE OR REPLACE FUNCTION public.write_off_review(p_request_id UUID, p_status TEXT, p_note TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_req RECORD;
  v_asset RECORD;
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user, 'admin') THEN
    RAISE EXCEPTION 'Not authorized to review write-off requests.';
  END IF;
  IF p_status NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Review status must be APPROVED or REJECTED.';
  END IF;
  SELECT * INTO v_req FROM public.it_write_off_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Write-off request not found.';
  END IF;
  IF v_req.status <> 'PENDING_APPROVAL' THEN
    RAISE EXCEPTION 'This write-off request has already been reviewed.';
  END IF;
  SELECT id, asset_tag, status INTO v_asset FROM public.it_assets WHERE id = v_req.asset_id;
  UPDATE public.it_write_off_requests
  SET status = p_status, reviewer_id = v_user, review_note = nullif(trim(coalesce(p_note, '')), ''),
      reviewed_at = now(), updated_at = now()
  WHERE id = p_request_id AND status = 'PENDING_APPROVAL';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This write-off request has already been reviewed.';
  END IF;
  IF p_status = 'APPROVED' THEN
    UPDATE public.it_assets SET status = 'RETIRED', updated_at = now() WHERE id = v_req.asset_id;
    INSERT INTO public.it_asset_events (asset_id, event_type, from_status, to_status, notes, actor_id)
    VALUES (v_req.asset_id, 'WRITE_OFF', v_asset.status, 'RETIRED', 'Write-off approved: ' || v_req.reason, v_user);
  END IF;
  INSERT INTO public.app_notifications (recipient_id, event_type, title, body, entity_type, entity_id, dedupe_key)
  VALUES (v_req.requester_id, 'WRITE_OFF_REVIEWED', 'Write-off ' || lower(p_status),
          'Your write-off request for ' || coalesce(v_asset.asset_tag, 'asset') || ' was ' || lower(p_status) || '.' || coalesce(' ' || nullif(trim(p_note), ''), ''),
          'write_off_request', p_request_id::text, 'write-off-reviewed:' || p_request_id::text)
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING;
  INSERT INTO public.app_audit_log (actor_id, action, entity_type, entity_id, outcome, reason, metadata)
  VALUES (v_user, 'REVIEW', 'write_off_request', p_request_id::text, 'SUCCESS', nullif(trim(coalesce(p_note, '')), ''), jsonb_build_object('status', p_status));
END;
$$;