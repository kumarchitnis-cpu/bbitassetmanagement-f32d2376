import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ME_DEFAULT_API_BASE_URL = "https://endpointcentral.manageengine.in";
const ME_DEFAULT_OAUTH_URL = "https://accounts.zoho.in/oauth/v2/token";
const MANAGEENGINE_SCOPES = [
  "DesktopCentralCloud.SOM.READ",
  "DesktopCentralCloud.Inventory.READ",
  "DesktopCentralCloud.Admin.READ",
];
const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.send"];

async function requireAdmin(supabase: { rpc: (fn: string) => Promise<{ data: unknown; error: unknown }> }) {
  const { data } = await supabase.rpc("my_role");
  if (data !== "admin") throw new Error("Only workspace administrators can manage integrations.");
}

function manageEngineStatus() {
  const configured = Boolean(
    process.env["MANAGEENGINE_CLIENT_ID"] &&
      process.env["MANAGEENGINE_CLIENT_SECRET"] &&
      process.env["MANAGEENGINE_REFRESH_TOKEN"],
  );
  return {
    configured,
    apiBaseUrl: process.env["MANAGEENGINE_API_BASE_URL"] || ME_DEFAULT_API_BASE_URL,
    oauthUrl: process.env["MANAGEENGINE_OAUTH_URL"] || ME_DEFAULT_OAUTH_URL,
    requiredScopes: MANAGEENGINE_SCOPES,
    assetWarrantyWriteBackAvailable: false,
  };
}

function gmailStatus() {
  const senderEmail = (process.env["GMAIL_SENDER_EMAIL"] || "").trim();
  const missing = ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "GMAIL_SENDER_EMAIL"].filter(
    (key) => !(process.env[key] || "").trim(),
  );
  if (senderEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail) && !missing.includes("GMAIL_SENDER_EMAIL")) {
    missing.push("GMAIL_SENDER_EMAIL (must be a valid email address)");
  }
  return { configured: missing.length === 0, senderEmail, missing, requiredScopes: GMAIL_SCOPES };
}

export const getManageEngineStatusFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase);
    return manageEngineStatus();
  });

export const getGmailStatusFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase);
    return gmailStatus();
  });

async function manageEngineAccessToken(): Promise<string> {
  const status = manageEngineStatus();
  if (!status.configured) {
    throw new Error("ManageEngine is not configured. Add the OAuth credentials in the workspace secrets.");
  }
  const response = await fetch(status.oauthUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env["MANAGEENGINE_CLIENT_ID"]!,
      client_secret: process.env["MANAGEENGINE_CLIENT_SECRET"]!,
      refresh_token: process.env["MANAGEENGINE_REFRESH_TOKEN"]!,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`ManageEngine authorization failed (${response.status}): ${text}`);
  }
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("ManageEngine did not return an access token.");
  return data.access_token;
}

export const testManageEngineConnectionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase);
    const token = await manageEngineAccessToken();
    const status = manageEngineStatus();
    const checked: string[] = [];
    const response = await fetch(`${status.apiBaseUrl}/api/v1/som`, {
      headers: { Authorization: `Zoho-oauthtoken ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    checked.push(`som: ${response.status}`);
    if (!response.ok && response.status !== 404) {
      const text = await response.text();
      throw new Error(`ManageEngine connection test failed (${response.status}): ${text}`);
    }
    return { connected: true, checked };
  });

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function encodeHeader(value: string): string {
  const bytes = new TextEncoder().encode(value.replace(/[\r\n]+/g, " "));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

async function gmailAccessToken(): Promise<{ token: string; senderEmail: string }> {
  const status = gmailStatus();
  if (!status.configured) {
    throw new Error(`Gmail is not configured. Set ${status.missing.join(", ")} in the workspace secrets.`);
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env["GMAIL_CLIENT_ID"]!,
      client_secret: process.env["GMAIL_CLIENT_SECRET"]!,
      refresh_token: process.env["GMAIL_REFRESH_TOKEN"]!,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google did not return a Gmail access token (${response.status}): ${text}`);
  }
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Google did not return a Gmail access token. Check the refresh token and OAuth client.");
  return { token: data.access_token, senderEmail: status.senderEmail };
}

export const sendGmailTestFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase);
    const { token, senderEmail } = await gmailAccessToken();
    const recipient = senderEmail;
    const rawMessage = [
      `From: ${senderEmail}`,
      `To: ${recipient}`,
      `Subject: ${encodeHeader("bigbasket IT Operations — Gmail integration test")}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      "This is a test message from the bigbasket IT Operations workspace. Gmail sending is configured correctly.",
    ].join("\r\n");
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: base64UrlEncode(rawMessage) }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Gmail API rejected the message (${response.status}): ${text}`);
    }
    return { sent: true, recipient };
  });
