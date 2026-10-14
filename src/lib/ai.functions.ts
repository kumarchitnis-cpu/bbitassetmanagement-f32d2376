import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "openai/gpt-6-astra";

const EXTRACTION_PROMPT = `Extract invoice details from this document. Return only valid JSON with this exact shape: {"invoice_number": string|null, "vendor": string|null, "purchase_order": string|null, "invoice_date": "YYYY-MM-DD"|null, "due_date": "YYYY-MM-DD"|null, "currency": string|null, "subtotal": number|null, "tax": number|null, "total": number|null, "line_items": [{"description": string|null, "hsn": string|null, "quantity": number|null, "unit_price": number|null, "total": number|null}], "bank_details": {"name": string|null, "account": string|null, "ifsc": string|null, "branch": string|null}, "asset_details": [{"manufacturer": string|null, "model": string|null, "serial_number": string|null}], "confidence": number, "review_reason": string|null}. Include all line items and asset details found; use empty arrays if none. Bank details must be null when not present. Confidence must be 0-100. Use review_reason for missing critical fields, unreadable values, or totals that do not reconcile. Never invent values.`;

async function callGateway(body: unknown, featureName: string): Promise<string> {
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) throw new Error(`${featureName} is not configured for this workspace.`);
  const response = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...(body as object), reasoning_effort: "low" }),
  });
  if (!response.ok) {
    const text = await response.text();
    console.error(`${featureName} provider request failed [${response.status}]: ${text}`);
    if (response.status === 429) {
      throw new Error(`${featureName} is temporarily unavailable because the AI service rate limit was reached.`);
    }
    throw new Error(`${featureName} service returned an error (${response.status}). Please try again later.`);
  }
  const result = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = result.choices?.[0]?.message?.content;
  if (!content) throw new Error(`${featureName} returned an empty response. Please try again.`);
  return content;
}

export const assistantChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { question: string }) => input)
  .handler(async ({ data, context }) => {
    const question = typeof data.question === "string" ? data.question.trim() : "";
    if (!question) throw new Error("Enter a question for the AI Assistant.");
    if (question.length > 2000) throw new Error("Questions must be 2,000 characters or fewer.");

    const { supabase } = context;
    const count = async (table: string, filter?: (q: never) => unknown) => {
      let query = (supabase.from as (t: string) => {
        select: (cols: string, opts: { count: "exact"; head: true }) => unknown;
      })(table).select("*", { count: "exact", head: true });
      if (filter) query = filter(query as never) as typeof query;
      const { count: c } = await (query as PromiseLike<{ count: number | null }>);
      return c ?? 0;
    };
    const statusCounts = async (table: string) => {
      const { data: rows } = await (supabase.from as (t: string) => {
        select: (cols: string) => PromiseLike<{ data: { status: string }[] | null }>;
      })(table).select("status");
      const counts: Record<string, number> = {};
      for (const row of rows ?? []) counts[row.status] = (counts[row.status] ?? 0) + 1;
      return Object.entries(counts).map(([status, n]) => ({ status, count: n }));
    };

    const in90 = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const [assetsByStatus, warranties, invoicesByStatus, openTickets, pendingPrs, pendingEars, pendingWriteOffs] =
      await Promise.all([
        statusCounts("it_assets"),
        (async () => {
          const { count: c } = await supabase
            .from("it_assets")
            .select("*", { count: "exact", head: true })
            .gte("warranty_end", today)
            .lte("warranty_end", in90)
            .neq("status", "RETIRED");
          return c ?? 0;
        })(),
        statusCounts("it_invoices"),
        count("it_tickets", (q) => (q as { neq: (c: string, v: string) => unknown }).neq("status", "RESOLVED")),
        count("it_purchase_requests", (q) => (q as { eq: (c: string, v: string) => unknown }).eq("status", "PENDING_APPROVAL")),
        count("it_employee_asset_requests", (q) => (q as { eq: (c: string, v: string) => unknown }).eq("status", "PENDING_APPROVAL")),
        count("it_write_off_requests", (q) => (q as { eq: (c: string, v: string) => unknown }).eq("status", "PENDING_APPROVAL")),
      ]);

    const workspaceSummary = {
      assets: assetsByStatus,
      warrantiesExpiringIn90Days: warranties,
      invoices: invoicesByStatus,
      openTickets,
      pendingPurchaseRequests: pendingPrs,
      pendingEmployeeAssetRequests: pendingEars,
      pendingWriteOffApprovals: pendingWriteOffs,
    };

    const answer = await callGateway(
      {
        model: MODEL,
        messages: [
          {
            role: "system",
            content:
              "You are the IT asset management assistant for the bigbasket IT operations workspace. Answer questions using only the aggregate workspace summary provided below — never invent specific records, people, or amounts. Be concise and operational. Workspace summary (JSON): " +
              JSON.stringify(workspaceSummary),
          },
          { role: "user", content: question },
        ],
      },
      "AI Assistant",
    );
    return { answer };
  });

export const extractInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { fileDataUrl: string; filename?: string; document_id?: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isAllowed } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    const { data: isFinance } = await supabase.rpc("has_role", { _user_id: userId, _role: "finance_officer" });
    if (!isAllowed && !isFinance) throw new Error("Forbidden: your role cannot perform this action.");

    const fileDataUrl = data.fileDataUrl;
    if (typeof fileDataUrl !== "string" || !/^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,/.test(fileDataUrl)) {
      throw new Error("Upload a PDF, PNG, JPG, or WebP invoice document.");
    }
    if (fileDataUrl.length > 15000000) throw new Error("The invoice document is too large to review.");

    const content = await callGateway(
      {
        model: MODEL,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: EXTRACTION_PROMPT },
              { type: "image_url", image_url: { url: fileDataUrl } },
            ],
          },
        ],
      },
      "AI invoice review",
    );

    let extraction: Record<string, unknown>;
    try {
      const cleaned = content.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      extraction = JSON.parse(cleaned);
    } catch {
      throw new Error("The AI service could not read this file. Save it as a PDF, PNG, JPG, or WebP and try again.");
    }

    if (data.document_id) {
      const { data: doc } = await supabase.from("app_documents").select("id, uploaded_by").eq("id", data.document_id).single();
      if (doc && (doc.uploaded_by === userId || isAllowed || isFinance)) {
        const confidence = Math.max(0, Math.min(100, Number(extraction['confidence']) || 0));
        const reviewReason = (extraction['review_reason'] as string) || null;
        await supabase
          .from("app_documents")
          .update({
            extraction_status: confidence >= 85 && !reviewReason ? "VALIDATED" : "NEEDS_REVIEW",
            extracted_fields: extraction as never,
            confidence,
            review_reason: reviewReason,
            updated_at: new Date().toISOString(),
          })
          .eq("id", data.document_id);
      }
    }
    return extraction as never;
  });
