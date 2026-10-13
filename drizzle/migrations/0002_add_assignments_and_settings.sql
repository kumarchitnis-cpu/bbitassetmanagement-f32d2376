CREATE TABLE public.it_employee_asset_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_name TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  asset_model TEXT NOT NULL DEFAULT '',
  serial_number TEXT NOT NULL,
  doj TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT '',
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX it_employee_asset_assignments_employee_idx ON public.it_employee_asset_assignments (employee_id, employee_name);

GRANT SELECT ON public.it_employee_asset_assignments TO authenticated;
GRANT ALL ON public.it_employee_asset_assignments TO service_role;

ALTER TABLE public.it_employee_asset_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "assignments_select" ON public.it_employee_asset_assignments FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'it_asset_manager')
    OR lower(employee_name) = lower((SELECT full_name FROM public.profiles WHERE id = auth.uid()))
  );

CREATE TABLE public.workspace_settings (
  id TEXT PRIMARY KEY CHECK (id = 'workspace'),
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.workspace_settings TO authenticated;
GRANT ALL ON public.workspace_settings TO service_role;

ALTER TABLE public.workspace_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace_settings_select" ON public.workspace_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "workspace_settings_update_admin" ON public.workspace_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO public.workspace_settings (id, settings) VALUES ('workspace', '{
  "companyName": "bigbasket",
  "companyEmail": "",
  "companyPhone": "",
  "companyAddress": "",
  "currency": "INR",
  "timezone": "Asia/Kolkata",
  "logoUrl": "",
  "primaryColor": "#1f5874",
  "accentColor": "#e7ae56",
  "googleClientId": "",
  "approvalLevels": 2,
  "defaultApproverRole": "approver",
  "autoApproveLimit": 0,
  "notificationsEmail": false,
  "notificationsInApp": true,
  "notifyInvoices": true,
  "notifyApprovals": true,
  "notifySlaBreaches": true,
  "apEscalationEnabled": true,
  "apEscalationAfterHours": 48,
  "apEscalationRepeatHours": 24,
  "apEscalationEmail": "",
  "slaLowResponseHours": 24,
  "slaLowResolutionHours": 120,
  "slaMediumResponseHours": 8,
  "slaMediumResolutionHours": 48,
  "slaHighResponseHours": 4,
  "slaHighResolutionHours": 24,
  "slaUrgentResponseHours": 1,
  "slaUrgentResolutionHours": 8
}'::jsonb);

CREATE OR REPLACE FUNCTION public.asset_assignment_upsert(
  p_assignment_id UUID,
  p_employee_name TEXT, p_employee_id TEXT, p_designation TEXT, p_department TEXT,
  p_serial_number TEXT, p_doj TEXT, p_remarks TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_asset RECORD;
  v_existing RECORD;
  v_duplicate RECORD;
  v_id UUID;
BEGIN
  IF v_user IS NULL OR NOT (public.has_role(v_user, 'admin') OR public.has_role(v_user, 'it_asset_manager')) THEN
    RAISE EXCEPTION 'Not authorized to manage employee asset assignments.';
  END IF;
  IF length(trim(p_employee_name)) = 0 OR length(trim(p_employee_id)) = 0 OR length(trim(p_serial_number)) = 0 THEN
    RAISE EXCEPTION 'Employee Name, Employee ID, and Serial Number are required.';
  END IF;
  IF length(p_employee_name) > 120 OR length(p_employee_id) > 60 OR length(p_designation) > 120
     OR length(p_department) > 120 OR length(p_serial_number) > 100 OR length(p_remarks) > 1000 THEN
    RAISE EXCEPTION 'One or more fields exceed the maximum length.';
  END IF;
  IF p_doj <> '' AND (p_doj !~ '^\d{4}-\d{2}-\d{2}$' OR p_doj::date::text <> p_doj) THEN
    RAISE EXCEPTION 'Enter a valid date of joining.';
  END IF;

  SELECT id, model, status INTO v_asset FROM public.it_assets WHERE serial_number = trim(p_serial_number);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a serial number from the available assets.';
  END IF;

  IF p_assignment_id IS NOT NULL THEN
    SELECT id, serial_number INTO v_existing FROM public.it_employee_asset_assignments WHERE id = p_assignment_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Employee asset assignment not found.';
    END IF;
  END IF;

  IF v_asset.status <> 'AVAILABLE' AND (v_existing IS NULL OR v_existing.serial_number <> trim(p_serial_number)) THEN
    RAISE EXCEPTION 'Only available assets can be assigned.';
  END IF;

  SELECT id INTO v_duplicate FROM public.it_employee_asset_assignments
  WHERE serial_number = trim(p_serial_number) AND id <> COALESCE(p_assignment_id, '00000000-0000-0000-0000-000000000000'::uuid);

  IF FOUND THEN
    IF p_assignment_id IS NOT NULL THEN
      RAISE EXCEPTION 'This serial number is already assigned to another employee.';
    END IF;
    v_id := v_duplicate.id;
    UPDATE public.it_employee_asset_assignments SET
      employee_name = trim(p_employee_name), employee_id = trim(p_employee_id),
      designation = trim(p_designation), department = trim(p_department),
      asset_model = v_asset.model, serial_number = trim(p_serial_number),
      doj = p_doj, remarks = p_remarks, updated_at = now()
    WHERE id = v_id;
    INSERT INTO public.app_audit_log (actor_id, action, entity_type, entity_id, outcome, reason)
    VALUES (v_user, 'UPDATE', 'employee_asset_assignment', v_id::text, 'SUCCESS', 'Reassigned available asset');
    RETURN v_id;
  END IF;

  IF p_assignment_id IS NOT NULL THEN
    v_id := p_assignment_id;
    UPDATE public.it_employee_asset_assignments SET
      employee_name = trim(p_employee_name), employee_id = trim(p_employee_id),
      designation = trim(p_designation), department = trim(p_department),
      asset_model = v_asset.model, serial_number = trim(p_serial_number),
      doj = p_doj, remarks = p_remarks, updated_at = now()
    WHERE id = v_id;
    INSERT INTO public.app_audit_log (actor_id, action, entity_type, entity_id, outcome)
    VALUES (v_user, 'UPDATE', 'employee_asset_assignment', v_id::text, 'SUCCESS');
    RETURN v_id;
  END IF;

  INSERT INTO public.it_employee_asset_assignments
    (employee_name, employee_id, designation, department, asset_model, serial_number, doj, remarks, created_by)
  VALUES
    (trim(p_employee_name), trim(p_employee_id), trim(p_designation), trim(p_department),
     v_asset.model, trim(p_serial_number), p_doj, p_remarks, v_user)
  RETURNING id INTO v_id;
  INSERT INTO public.app_audit_log (actor_id, action, entity_type, entity_id, outcome)
  VALUES (v_user, 'CREATE', 'employee_asset_assignment', v_id::text, 'SUCCESS');
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.asset_assignment_upsert(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.asset_assignment_upsert(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.employee_request_review(p_request_id UUID, p_status TEXT, p_note TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_req RECORD;
BEGIN
  IF v_user IS NULL OR NOT (public.has_role(v_user, 'admin') OR public.has_role(v_user, 'it_asset_manager')) THEN
    RAISE EXCEPTION 'Not authorized to review asset requests.';
  END IF;
  IF p_status NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Review status must be APPROVED or REJECTED.';
  END IF;
  SELECT * INTO v_req FROM public.it_employee_asset_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee asset request not found.';
  END IF;
  IF v_req.status <> 'PENDING_APPROVAL' THEN
    RAISE EXCEPTION 'This request has already been reviewed.';
  END IF;
  UPDATE public.it_employee_asset_requests
  SET status = p_status, reviewer_id = v_user, review_note = nullif(trim(coalesce(p_note, '')), ''),
      reviewed_at = now(), updated_at = now()
  WHERE id = p_request_id AND status = 'PENDING_APPROVAL';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This request has already been reviewed.';
  END IF;
  INSERT INTO public.app_notifications (recipient_id, event_type, title, body, entity_type, entity_id, dedupe_key)
  VALUES (v_req.requester_id, 'EMPLOYEE_ASSET_REQUEST_REVIEWED', 'Asset request ' || lower(p_status),
          'Your request ' || v_req.request_number || ' was ' || lower(p_status) || '.' || coalesce(' ' || nullif(trim(p_note), ''), ''),
          'employee_asset_request', p_request_id::text, 'employee-asset-reviewed:' || p_request_id::text)
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING;
  INSERT INTO public.app_audit_log (actor_id, action, entity_type, entity_id, outcome, reason, metadata)
  VALUES (v_user, 'REVIEW', 'employee_asset_request', p_request_id::text, 'SUCCESS', nullif(trim(coalesce(p_note, '')), ''), jsonb_build_object('status', p_status));
END;
$$;

CREATE OR REPLACE FUNCTION public.write_off_review(p_request_id UUID, p_status TEXT, p_note TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_req RECORD;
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
    VALUES (v_req.asset_id, 'WRITE_OFF', v_req.asset_status, 'RETIRED', 'Write-off approved: ' || v_req.reason, v_user);
  END IF;
  INSERT INTO public.app_notifications (recipient_id, event_type, title, body, entity_type, entity_id, dedupe_key)
  VALUES (v_req.requester_id, 'WRITE_OFF_REVIEWED', 'Write-off ' || lower(p_status),
          'Your write-off request for ' || v_req.asset_tag || ' was ' || lower(p_status) || '.' || coalesce(' ' || nullif(trim(p_note), ''), ''),
          'write_off_request', p_request_id::text, 'write-off-reviewed:' || p_request_id::text)
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING;
  INSERT INTO public.app_audit_log (actor_id, action, entity_type, entity_id, outcome, reason, metadata)
  VALUES (v_user, 'REVIEW', 'write_off_request', p_request_id::text, 'SUCCESS', nullif(trim(coalesce(p_note, '')), ''), jsonb_build_object('status', p_status));
END;
$$;