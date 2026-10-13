import { supabase } from "@/integrations/supabase/client";
import { assistantChat, extractInvoice } from "@/lib/ai.functions";
import { adminCreateUser, adminDeleteUser } from "@/lib/admin.functions";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type AppUser = {
  id: string;
  email: string;
  full_name: string;
  role: string;
  department: string;
  active: boolean;
};

export type AppDocument = {
  id: string;
  storage_path: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  sha256: string;
  document_type: string;
  extraction_status: string;
  extracted_fields: Record<string, unknown>;
  confidence: number | null;
  review_reason: string | null;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
};

let unauthorizedHandler: (() => void) | null = null;

export function setOnUnauthorized(handler: () => void) {
  unauthorizedHandler = handler;
}

function fail(error: { message?: string; code?: string } | null, status = 400): never {
  const message = error?.message || "Request failed.";
  if (message.includes("Forbidden")) throw new ApiError(403, message);
  if (error?.code === "23505" || message.includes("duplicate") || message.includes("already")) {
    throw new ApiError(409, message);
  }
  throw new ApiError(status, message);
}

async function currentUser(): Promise<AppUser> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    unauthorizedHandler?.();
    throw new ApiError(401, "Your session expired. Please sign in again.");
  }
  const [{ data: profile }, { data: roleRow }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("user_roles").select("role").eq("user_id", user.id).single(),
  ]);
  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    unauthorizedHandler?.();
    throw new ApiError(401, "This account is inactive or no longer exists.");
  }
  return {
    id: user.id,
    email: profile.email,
    full_name: profile.full_name,
    role: roleRow?.role ?? "employee",
    department: profile.department,
    active: profile.active,
  };
}

async function namesFor(ids: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data } = await supabase.from("profiles").select("id, full_name").in("id", unique);
  return Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name]));
}

function audit(action: string, entityType: string, entityId: string | null, reason: string | null = null) {
  void supabase.rpc("audit_log", {
    _action: action,
    _entity_type: entityType,
    _entity_id: entityId,
    _outcome: "SUCCESS",
    _reason: reason,
  });
}

type DocRow = {
  id: string;
  original_name: string;
  uploaded_by: string;
  [key: string]: unknown;
};

function serializeDocument(row: DocRow) {
  return { ...row, extracted_fields: (row.extracted_fields as Record<string, unknown>) ?? {} };
}

async function handleGet(path: string): Promise<unknown> {
  if (path === "/api/assets") {
    const { data, error } = await supabase.from("it_assets").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    return data;
  }
  const assetEventsMatch = path.match(/^\/api\/assets\/([^/]+)\/events$/);
  if (assetEventsMatch) {
    const { data, error } = await supabase
      .from("it_asset_events")
      .select("*")
      .eq("asset_id", assetEventsMatch[1])
      .order("created_at", { ascending: false });
    if (error) fail(error);
    const names = await namesFor((data ?? []).map((e) => e.actor_id));
    return (data ?? []).map((e) => ({ ...e, actor_name: names[e.actor_id] ?? "Workspace user" }));
  }
  if (path === "/api/invoices") {
    const user = await currentUser();
    const { data, error } = await supabase.from("it_invoices").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    const docIds = (data ?? []).map((i) => i.document_id).filter(Boolean) as string[];
    const docs: Record<string, { original_name: string; uploaded_by: string }> = {};
    if (docIds.length > 0) {
      const { data: docRows } = await supabase.from("app_documents").select("id, original_name, uploaded_by").in("id", docIds);
      for (const d of docRows ?? []) docs[d.id] = d;
    }
    const privileged = ["admin", "finance_officer", "auditor"].includes(user.role);
    const canSeeBank = ["admin", "finance_officer"].includes(user.role);
    return (data ?? []).map((row) => {
      const doc = row.document_id ? docs[row.document_id] : undefined;
      const canReadDocument = !!doc && (doc.uploaded_by === user.id || privileged);
      const extracted = (row.extracted_fields as Record<string, unknown>) ?? {};
      return {
        ...row,
        extracted_fields: canSeeBank ? extracted : { ...extracted, bank_details: null },
        file_visible: !!row.document_id && canReadDocument,
        file_name: canReadDocument ? doc?.original_name ?? null : null,
      };
    });
  }
  if (path === "/api/tickets") {
    const { data, error } = await supabase.from("it_tickets").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/purchase-requests") {
    const { data, error } = await supabase.from("it_purchase_requests").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/workflows/employee-requests") {
    const { data, error } = await supabase
      .from("it_employee_asset_requests")
      .select("*, requester:profiles!it_employee_asset_requests_requester_id_fkey(full_name, department)")
      .order("created_at", { ascending: false });
    if (error) fail(error);
    const names = await namesFor((data ?? []).map((r) => r.reviewer_id).filter(Boolean) as string[]);
    return (data ?? []).map((r) => {
      const requester = r.requester as { full_name: string; department: string } | null;
      return {
        ...r,
        requester: undefined,
        requester_name: requester?.full_name ?? "Workspace user",
        department: requester?.department ?? "General",
        reviewer_name: r.reviewer_id ? names[r.reviewer_id] ?? null : null,
      };
    });
  }
  if (path === "/api/workflows/write-offs") {
    const { data, error } = await supabase
      .from("it_write_off_requests")
      .select(
        "*, asset:it_assets!it_write_off_requests_asset_id_fkey(asset_tag, manufacturer, model, status), requester:profiles!it_write_off_requests_requester_id_fkey(full_name)",
      )
      .order("created_at", { ascending: false });
    if (error) fail(error);
    const names = await namesFor((data ?? []).map((r) => r.reviewer_id).filter(Boolean) as string[]);
    return (data ?? []).map((r) => {
      const asset = r.asset as { asset_tag: string; manufacturer: string; model: string; status: string } | null;
      const requester = r.requester as { full_name: string } | null;
      return {
        ...r,
        asset: undefined,
        requester: undefined,
        asset_tag: asset?.asset_tag ?? "",
        manufacturer: asset?.manufacturer ?? "",
        model: asset?.model ?? "",
        asset_status: asset?.status ?? "",
        requester_name: requester?.full_name ?? "Workspace user",
        reviewer_name: r.reviewer_id ? names[r.reviewer_id] ?? null : null,
      };
    });
  }
  if (path === "/api/receipts") {
    const { data, error } = await supabase.from("it_goods_receipts").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/notifications") {
    const user = await currentUser();
    const { data, error } = await supabase
      .from("app_notifications")
      .select("*")
      .eq("recipient_id", user.id)
      .order("created_at", { ascending: false });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/dashboard/activity") {
    const { data, error } = await supabase.rpc("dashboard_activity");
    if (error) fail(error);
    return data;
  }
  if (path === "/api/profiles" || path === "/api/users") {
    const [{ data: profiles, error }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (error) fail(error);
    const roleMap = Object.fromEntries((roles ?? []).map((r) => [r.user_id, r.role]));
    return (profiles ?? []).map((p) => ({
      id: p.id,
      email: p.email,
      full_name: p.full_name,
      role: roleMap[p.id] ?? "employee",
      department: p.department,
      active: p.active,
      created_at: p.created_at,
    }));
  }
  if (path === "/api/audit") {
    const { data, error } = await supabase.from("app_audit_log").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) fail(error);
    const names = await namesFor((data ?? []).map((r) => r.actor_id).filter(Boolean) as string[]);
    return (data ?? []).map((r) => ({ ...r, actor_name: r.actor_id ? names[r.actor_id] ?? null : null }));
  }
  if (path === "/api/maintenance") {
    const { data, error } = await supabase.from("it_maintenance_records").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/asset-events") {
    const { data, error } = await supabase.from("it_asset_events").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) fail(error);
    const names = await namesFor((data ?? []).map((e) => e.actor_id));
    return (data ?? []).map((e) => ({ ...e, actor_name: names[e.actor_id] ?? "Workspace user" }));
  }
  if (path === "/api/documents") {
    const { data, error } = await supabase.from("app_documents").select("*").order("created_at", { ascending: false });
    if (error) fail(error);
    return (data ?? []).map(serializeDocument);
  }
  if (path === "/api/assistant/status") {
    return { configured: true, model: "openai/gpt-6-astra" };
  }
  if (path === "/api/auth/me") {
    return currentUser();
  }
  throw new ApiError(404, `Unknown endpoint: ${path}`);
}

async function handlePost(path: string, body: unknown): Promise<unknown> {
  const payload = (body ?? {}) as Record<string, any>;
  if (path === "/api/assets") {
    const { data, error } = await supabase.rpc("register_asset", { _asset: payload });
    if (error) fail(error);
    return data;
  }
  const assetEventMatch = path.match(/^\/api\/assets\/([^/]+)\/events$/);
  if (assetEventMatch) {
    const { data, error } = await supabase.rpc("record_asset_event", {
      _asset_id: assetEventMatch[1],
      _event_type: String(payload['event_type'] ?? ""),
      _payload: payload,
    });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/invoices") {
    const user = await currentUser();
    const { data, error } = await supabase
      .from("it_invoices")
      .insert({
        invoice_number: String(payload['invoice_number'] ?? "").trim(),
        vendor: String(payload['vendor'] ?? "").trim(),
        purchase_order: String(payload['purchase_order'] ?? "").trim(),
        total: Number(payload['total']) || 0,
        currency_code: String(payload['currency_code'] ?? "INR"),
        status: String(payload['status'] ?? "PENDING"),
        confidence: Math.max(0, Math.min(100, Number(payload['confidence']) || 0)),
        issue: (payload['issue'] as string) || null,
        invoice_date: String(payload['invoice_date'] ?? new Date().toISOString().slice(0, 10)),
        extracted_fields: (payload['extracted_fields'] as Record<string, unknown>) ?? {},
        document_id: (payload['document_id'] as string) || null,
      })
      .select()
      .single();
    if (error) fail(error);
    audit("CREATE", "invoice", data.id);
    return {
      ...data,
      file_visible: !!data.document_id,
      file_name: null,
      extracted_fields: data.extracted_fields ?? {},
    };
  }
  if (path === "/api/invoices/process") {
    const extraction = await extractInvoice({
      data: {
        fileDataUrl: String(payload['fileDataUrl'] ?? payload['imageDataUrl'] ?? ""),
        filename: payload['filename'] as string | undefined,
        document_id: payload['document_id'] as string | undefined,
      },
    });
    return { extraction };
  }
  if (path === "/api/tickets") {
    const { data, error } = await supabase.rpc("create_ticket", {
      _title: String(payload['title'] ?? ""),
      _category: String(payload['category'] ?? "Other"),
      _priority: String(payload['priority'] ?? "MEDIUM"),
      _assignee: String(payload['assignee'] ?? "Service Desk"),
      _requester: (payload['requester'] as string) ?? null,
      _due_label: String(payload['due_label'] ?? "Due in 3 days"),
    });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/purchase-requests") {
    const { data, error } = await supabase.rpc("create_purchase_request", {
      _title: String(payload['title'] ?? ""),
      _department: String(payload['department'] ?? ""),
      _amount: Number(payload['amount']) || 0,
      _needed_by: String(payload['needed_by'] ?? ""),
      _requester: (payload['requester'] as string) ?? null,
    });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/receipts") {
    const { data, error } = await supabase.rpc("create_receipt", {
      _purchase_order: String(payload['purchase_order'] ?? ""),
      _vendor: String(payload['vendor'] ?? ""),
      _received_date: String(payload['received_date'] ?? new Date().toISOString().slice(0, 10)),
      _ordered: Number(payload['ordered_quantity']) || 0,
      _accepted: Number(payload['accepted_quantity']) || 0,
      _rejected: Number(payload['rejected_quantity']) || 0,
      _discrepancy_note: (payload['discrepancy_note'] as string) ?? null,
    });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/workflows/employee-requests") {
    const { data, error } = await supabase.rpc("create_employee_request", {
      _category: String(payload['category'] ?? ""),
      _justification: String(payload['justification'] ?? ""),
      _needed_by: String(payload['needed_by'] ?? ""),
    });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/workflows/write-offs") {
    const { data, error } = await supabase.rpc("create_write_off", {
      _asset_id: String(payload['asset_id'] ?? ""),
      _reason: String(payload['reason'] ?? ""),
    });
    if (error) fail(error);
    return data;
  }
  if (path === "/api/maintenance") {
    const user = await currentUser();
    const { data, error } = await supabase
      .from("it_maintenance_records")
      .insert({
        asset_id: String(payload['asset_id'] ?? ""),
        issue: String(payload['issue'] ?? ""),
        provider: String(payload['provider'] ?? "In-house"),
        priority: String(payload['priority'] ?? "MEDIUM"),
        status: String(payload['status'] ?? "OPEN"),
        cost: Number(payload['cost']) || 0,
        downtime_hours: Number(payload['downtime_hours']) || 0,
        notes: (payload['notes'] as string) || null,
        created_by: user.id,
      })
      .select()
      .single();
    if (error) fail(error);
    audit("CREATE", "maintenance_record", data.id);
    return data;
  }
  if (path === "/api/users") {
    return adminCreateUser({
      data: {
        full_name: String(payload['full_name'] ?? ""),
        email: String(payload['email'] ?? ""),
        password: String(payload['password'] ?? ""),
        department: String(payload['department'] ?? "General"),
        role: String(payload['role'] ?? "employee"),
      },
    });
  }
  if (path === "/api/assistant/chat") {
    const answer = await assistantChat({ data: { question: String(payload['question'] ?? "") } });
    return answer;
  }
  throw new ApiError(404, `Unknown endpoint: ${path}`);
}

async function handlePut(path: string, body: unknown): Promise<unknown> {
  const payload = (body ?? {}) as Record<string, any>;
  const assetMatch = path.match(/^\/api\/assets\/([^/]+)$/);
  if (assetMatch) {
    const writable = [
      "asset_tag", "category", "manufacturer", "model", "serial_number", "status", "condition",
      "custodian", "location", "department", "purchase_cost", "warranty_start", "warranty_end", "purchase_order",
    ];
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const field of writable) if (field in payload) updates[field] = payload[field] === "" ? null : payload[field];
    const { data, error } = await supabase.from("it_assets").update(updates).eq("id", assetMatch[1]).select().single();
    if (error) fail(error, 404);
    audit("UPDATE", "asset", assetMatch[1]);
    return data;
  }
  const invoiceMatch = path.match(/^\/api\/invoices\/([^/]+)$/);
  if (invoiceMatch) {
    const writable = [
      "invoice_number", "vendor", "purchase_order", "total", "status", "confidence",
      "issue", "invoice_date", "currency_code", "extracted_fields",
    ];
    const updates: Record<string, unknown> = {};
    for (const field of writable) if (field in payload) updates[field] = payload[field];
    if ("confidence" in updates) updates.confidence = Math.max(0, Math.min(100, Number(updates.confidence) || 0));
    if (updates.status === "PROCESSED") updates.approved_at = new Date().toISOString();
    const { data, error } = await supabase.from("it_invoices").update(updates).eq("id", invoiceMatch[1]).select().single();
    if (error) fail(error, 404);
    audit("UPDATE", "invoice", invoiceMatch[1]);
    return data;
  }
  const ticketMatch = path.match(/^\/api\/tickets\/([^/]+)$/);
  if (ticketMatch) {
    const writable = ["title", "category", "priority", "status", "assignee", "requester", "due_label"];
    const updates: Record<string, unknown> = {};
    for (const field of writable) if (field in payload) updates[field] = payload[field];
    const { data, error } = await supabase.from("it_tickets").update(updates).eq("id", ticketMatch[1]).select().single();
    if (error) fail(error, 404);
    audit("UPDATE", "ticket", ticketMatch[1]);
    return data;
  }
  const prMatch = path.match(/^\/api\/purchase-requests\/([^/]+)$/);
  if (prMatch) {
    const writable = ["title", "requester", "department", "amount", "status", "needed_by"];
    const updates: Record<string, unknown> = {};
    for (const field of writable) if (field in payload) updates[field] = payload[field];
    const { data, error } = await supabase.from("it_purchase_requests").update(updates).eq("id", prMatch[1]).select().single();
    if (error) fail(error, 404);
    audit("UPDATE", "purchase_request", prMatch[1]);
    return data;
  }
  const receiptMatch = path.match(/^\/api\/receipts\/([^/]+)$/);
  if (receiptMatch) {
    const writable = ["purchase_order", "vendor", "received_date", "ordered_quantity", "accepted_quantity", "rejected_quantity", "status", "discrepancy_note"];
    const updates: Record<string, unknown> = {};
    for (const field of writable) if (field in payload) updates[field] = payload[field];
    const { data, error } = await supabase.from("it_goods_receipts").update(updates).eq("id", receiptMatch[1]).select().single();
    if (error) fail(error, 404);
    audit("UPDATE", "goods_receipt", receiptMatch[1]);
    return data;
  }
  const maintMatch = path.match(/^\/api\/maintenance\/([^/]+)$/);
  if (maintMatch) {
    const writable = ["asset_id", "issue", "provider", "status", "priority", "cost", "downtime_hours", "notes", "completed_at"];
    const updates: Record<string, unknown> = {};
    for (const field of writable) if (field in payload) updates[field] = payload[field];
    const { data, error } = await supabase.from("it_maintenance_records").update(updates).eq("id", maintMatch[1]).select().single();
    if (error) fail(error, 404);
    audit("UPDATE", "maintenance_record", maintMatch[1]);
    return data;
  }
  const earMatch = path.match(/^\/api\/workflows\/employee-requests\/([^/]+)\/review$/);
  if (earMatch) {
    const { data, error } = await supabase.rpc("review_employee_request", {
      _id: earMatch[1],
      _decision: String(payload['status'] ?? ""),
      _note: (payload['review_note'] as string) ?? null,
    });
    if (error) fail(error);
    return data;
  }
  const woMatch = path.match(/^\/api\/workflows\/write-offs\/([^/]+)\/review$/);
  if (woMatch) {
    const { data, error } = await supabase.rpc("review_write_off", {
      _id: woMatch[1],
      _decision: String(payload['status'] ?? ""),
      _note: (payload['review_note'] as string) ?? null,
    });
    if (error) fail(error);
    return data;
  }
  const notifMatch = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (notifMatch) {
    const { data, error } = await supabase
      .from("app_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", notifMatch[1])
      .select()
      .single();
    if (error) fail(error, 404);
    return data;
  }
  const profileMatch = path.match(/^\/api\/profiles\/([^/]+)$/);
  if (profileMatch) {
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ("full_name" in payload && String(payload['full_name'] ?? "").trim()) updates.full_name = String(payload['full_name']).trim();
    if ("department" in payload && String(payload['department'] ?? "").trim()) updates.department = String(payload['department']).trim();
    const { error } = await supabase.from("profiles").update(updates).eq("id", profileMatch[1]);
    if (error) fail(error, 404);
    audit("UPDATE", "profile", profileMatch[1]);
    return currentUser();
  }
  const docMatch = path.match(/^\/api\/documents\/([^/]+)$/);
  if (docMatch) {
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ("extraction_status" in payload) updates.extraction_status = payload['extraction_status'];
    if ("extracted_fields" in payload) updates.extracted_fields = payload['extracted_fields'] ?? {};
    if ("confidence" in payload) updates.confidence = Number(payload['confidence']);
    if ("review_reason" in payload) updates.review_reason = payload['review_reason'] || null;
    const { data, error } = await supabase.from("app_documents").update(updates).eq("id", docMatch[1]).select().single();
    if (error) fail(error, 404);
    return serializeDocument(data);
  }
  throw new ApiError(404, `Unknown endpoint: ${path}`);
}

async function handlePatch(path: string, body: unknown): Promise<unknown> {
  const payload = (body ?? {}) as Record<string, any>;
  const userMatch = path.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch) {
    const { error } = await supabase.rpc("admin_update_user", {
      _user_id: userMatch[1],
      _role: (payload['role'] as never) ?? null,
      _active: typeof payload['active'] === "boolean" ? payload['active'] : null,
    });
    if (error) fail(error);
    const { data: profile } = await supabase.from("profiles").select("*").eq("id", userMatch[1]).single();
    const { data: roleRow } = await supabase.from("user_roles").select("role").eq("user_id", userMatch[1]).single();
    return {
      id: userMatch[1],
      email: profile?.email ?? "",
      full_name: profile?.full_name ?? "",
      role: roleRow?.role ?? "employee",
      department: profile?.department ?? "General",
      active: profile?.active ?? true,
      created_at: profile?.created_at ?? "",
    };
  }
  throw new ApiError(404, `Unknown endpoint: ${path}`);
}

async function handleDelete(path: string): Promise<unknown> {
  const assetMatch = path.match(/^\/api\/assets\/([^/]+)$/);
  if (assetMatch) {
    const { error } = await supabase.from("it_assets").delete().eq("id", assetMatch[1]);
    if (error) fail(error, 404);
    audit("DELETE", "asset", assetMatch[1]);
    return null;
  }
  const invoiceMatch = path.match(/^\/api\/invoices\/([^/]+)$/);
  if (invoiceMatch) {
    const { error } = await supabase.from("it_invoices").delete().eq("id", invoiceMatch[1]);
    if (error) fail(error, 404);
    audit("DELETE", "invoice", invoiceMatch[1]);
    return null;
  }
  const ticketMatch = path.match(/^\/api\/tickets\/([^/]+)$/);
  if (ticketMatch) {
    const { error } = await supabase.from("it_tickets").delete().eq("id", ticketMatch[1]);
    if (error) fail(error, 404);
    audit("DELETE", "ticket", ticketMatch[1]);
    return null;
  }
  const prMatch = path.match(/^\/api\/purchase-requests\/([^/]+)$/);
  if (prMatch) {
    const { error } = await supabase.from("it_purchase_requests").delete().eq("id", prMatch[1]);
    if (error) fail(error, 404);
    audit("DELETE", "purchase_request", prMatch[1]);
    return null;
  }
  const docMatch = path.match(/^\/api\/documents\/([^/]+)$/);
  if (docMatch) {
    const { data: doc } = await supabase.from("app_documents").select("storage_path").eq("id", docMatch[1]).single();
    if (doc) await supabase.storage.from("documents_bucket").remove([doc.storage_path]);
    const { error } = await supabase.from("app_documents").delete().eq("id", docMatch[1]);
    if (error) fail(error, 404);
    audit("DELETE", "document", docMatch[1]);
    return null;
  }
  const profileMatch = path.match(/^\/api\/profiles\/([^/]+)$/);
  if (profileMatch) {
    await adminDeleteUser({ data: { user_id: profileMatch[1] } });
    return null;
  }
  throw new ApiError(404, `Unknown endpoint: ${path}`);
}

async function handleUpload(path: string, file: File, extra: Record<string, string>): Promise<unknown> {
  if (path !== "/api/documents") throw new ApiError(404, `Unknown endpoint: ${path}`);
  const allowed = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
  if (!allowed.includes(file.type)) throw new ApiError(400, "Unsupported file type. Upload PDF, PNG, JPG, or WebP.");
  if (file.size > 10485760) throw new ApiError(413, "The uploaded file exceeds the 10 MB limit.");
  const user = await currentUser();
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const sha256 = [...new Uint8Array(hashBuffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
  const storagePath = `${user.id}/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage.from("documents_bucket").upload(storagePath, file, { contentType: file.type });
  if (uploadError) fail(uploadError);
  const { data, error } = await supabase
    .from("app_documents")
    .insert({
      storage_path: storagePath,
      original_name: file.name,
      mime_type: file.type,
      file_size: file.size,
      sha256,
      document_type: extra.document_type || "OTHER",
      uploaded_by: user.id,
    })
    .select()
    .single();
  if (error) fail(error);
  audit("UPLOAD", "document", data.id);
  return serializeDocument(data);
}

async function handleDownload(path: string): Promise<Blob> {
  const docMatch = path.match(/^\/api\/documents\/([^/]+)\/file$/);
  if (!docMatch) throw new ApiError(404, `Unknown endpoint: ${path}`);
  const { data: doc, error } = await supabase.from("app_documents").select("storage_path").eq("id", docMatch[1]).single();
  if (error || !doc) fail(error, 404);
  const { data, error: downloadError } = await supabase.storage.from("documents_bucket").download(doc.storage_path);
  if (downloadError || !data) fail(downloadError, 404);
  return data;
}

export const api = {
  get<T>(path: string) {
    return handleGet(path) as Promise<T>;
  },
  post<T>(path: string, body?: unknown) {
    return handlePost(path, body) as Promise<T>;
  },
  put<T>(path: string, body: unknown) {
    return handlePut(path, body) as Promise<T>;
  },
  patch<T>(path: string, body: unknown) {
    return handlePatch(path, body) as Promise<T>;
  },
  download(path: string) {
    return handleDownload(path);
  },
  del<T>(path: string) {
    return handleDelete(path) as Promise<T>;
  },
  upload<T>(path: string, file: File, extra: Record<string, string> = {}) {
    return handleUpload(path, file, extra) as Promise<T>;
  },
};

export const auth = {
  async signIn(email: string, password: string): Promise<AppUser> {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new ApiError(401, error.message);
    const user = await currentUser();
    audit("SIGNIN", "session", null);
    return user;
  },
  async signUp(email: string, password: string, fullName: string): Promise<AppUser> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error) throw new ApiError(400, error.message);
    if (!data.session) {
      throw new ApiError(200, "Account created. Check your email to confirm your address, then sign in.");
    }
    return currentUser();
  },
  me(): Promise<AppUser> {
    return currentUser();
  },
  async signOut() {
    await supabase.auth.signOut();
  },
};
