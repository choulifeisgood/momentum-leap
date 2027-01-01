import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { briefFor, clearContext, listImports, loadSettings, readImport, removeImport, saveImports, saveSettings } from "@/lib/brief.server";
import { mailLabels } from "@/lib/gmail.server";

const Settings = z.object({
  sources: z.record(z.string().max(20), z.boolean()),
  gmailLabels: z.array(z.string().max(80)).max(5),
  gmailDays: z.number().int().min(1).max(30),
  docs: z.array(z.object({ id: z.string().max(100), title: z.string().max(200) })).max(3),
  autoRefresh: z.boolean(),
});

export const getContextSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadSettings(context.supabase, context.userId));

export const saveContextSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Settings.parse(d))
  .handler(async ({ data, context }) => saveSettings(context.supabase, context.userId, data));

// Runs only when the person asks (or has switched on refresh-on-open and opens chat). There is no background scan.
export const briefMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tz: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data, context }) => briefFor(context.supabase, context.userId, data.tz));

export const listGmailLabels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => mailLabels(context.userId));

export const listContextImports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ q: z.string().max(120), offset: z.number().int().min(0).max(10_000) }).parse(d))
  .handler(async ({ data, context }) => listImports(context.supabase, context.userId, data.q, data.offset));

export const readContextImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => readImport(context.supabase, context.userId, data.id));

export const saveContextImports = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        confirmed: z.literal(true),
        items: z
          .array(z.object({ source: z.enum(["chatgpt", "claude", "whatsapp", "messenger"]), key: z.string().min(1).max(200), title: z.string().min(1).max(200), occurredAt: z.string().datetime().nullable(), messageCount: z.number().int().min(0).max(1_000_000), body: z.string().min(1).max(24_000) }))
          .min(1)
          .max(25),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => saveImports(context.supabase, context.userId, data.items));

export const removeContextImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => removeImport(context.supabase, context.userId, data.id));

export const clearPersonalContext = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ what: z.enum(["imports", "all"]), confirmed: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => clearContext(context.supabase, context.userId, data.what));
