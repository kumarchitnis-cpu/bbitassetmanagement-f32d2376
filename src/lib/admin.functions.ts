import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ROLES = ["admin", "it_asset_manager", "procurement_officer", "finance_officer", "approver", "employee", "auditor"] as const;

async function requireAdmin(supabase: unknown, userId: string) {
  const { data: isAdmin } = await (supabase as {
    rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: boolean | null }>;
  }).rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!isAdmin) throw new Error("Forbidden: your role cannot perform this action.");
}

export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { full_name: string; email: string; password: string; department: string; role: string }) => input)
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);

    const fullName = data.full_name.trim();
    const email = data.email.trim().toLowerCase();
    if (!fullName) throw new Error("Full name is required.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (data.password.length < 6) throw new Error("Password must be at least 6 characters.");
    if (!ROLES.includes(data.role as (typeof ROLES)[number])) throw new Error("Choose a valid workspace role.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) {
      if (error.message.toLowerCase().includes("already")) throw new Error("An account with this email already exists.");
      throw new Error(error.message);
    }
    const newUserId = created.user.id;
    await supabaseAdmin.from("user_roles").update({ role: data.role as never }).eq("user_id", newUserId);
    await supabaseAdmin
      .from("profiles")
      .update({ department: data.department.trim() || "General" })
      .eq("id", newUserId);

    await context.supabase.rpc("audit_log", {
      _action: "CREATE",
      _entity_type: "user",
      _entity_id: newUserId,
      _outcome: "SUCCESS",
      _reason: null,
      _metadata: { role: data.role },
    });

    const { data: profile } = await supabaseAdmin.from("profiles").select("*").eq("id", newUserId).single();
    return {
      id: newUserId,
      email,
      full_name: profile?.full_name ?? fullName,
      role: data.role,
      department: profile?.department ?? data.department,
      active: true,
      created_at: profile?.created_at ?? new Date().toISOString(),
    };
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { user_id: string }) => input)
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    if (data.user_id === context.userId) throw new Error("You cannot delete your own account.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roleRow } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.user_id).single();
    const { data: profile } = await supabaseAdmin.from("profiles").select("active").eq("id", data.user_id).single();
    if (!profile) throw new Error("User not found.");
    if (roleRow?.role === "admin" && profile.active) {
      const { data: otherAdmins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, profiles!inner(active)")
        .eq("role", "admin")
        .neq("user_id", data.user_id);
      const activeOthers = (otherAdmins ?? []).filter(
        (r) => (r.profiles as unknown as { active: boolean })?.active,
      );
      if (activeOthers.length === 0) throw new Error("The workspace must retain at least one active administrator.");
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.user_id);
    if (error) throw new Error(error.message);
    await context.supabase.rpc("audit_log", {
      _action: "DELETE",
      _entity_type: "profile",
      _entity_id: data.user_id,
      _outcome: "SUCCESS",
      _reason: null,
    });
    return { ok: true };
  });
