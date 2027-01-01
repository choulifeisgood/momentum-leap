import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers, apiPost, apiPut } from "@/lib/api-route";
import { briefFor, loadSettings, saveSettings } from "@/lib/brief.server";
import { SOURCE_INFO, SOURCE_KEYS, sourceStateText, type ContextSettings } from "@/lib/context";

const Line = z.object({ text: z.string(), why: z.string(), draft: z.string().nullable(), cites: z.array(z.object({ label: z.string(), date: z.string().nullable(), link: z.string().nullable() })) });
const SettingsOut = z.object({
  sources: z.array(z.object({ key: z.string(), name: z.string(), reads: z.string(), on: z.boolean() })),
  autoRefresh: z.boolean(),
  lastCheckedAt: z.string().nullable(),
});
const settingsOut = (s: ContextSettings) => ({ sources: SOURCE_KEYS.map((k) => ({ key: k, name: SOURCE_INFO[k].name, reads: SOURCE_INFO[k].reads, on: s.sources[k] })), autoRefresh: s.autoRefresh, lastCheckedAt: s.lastCheckedAt });

export const Route = createFileRoute("/api/public/brief")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getBriefSources",
        summary: "Which of the signed-in person's own sources a brief may read. Reads nothing from those sources.",
        input: z.object({}),
        output: SettingsOut,
        handler: async ({ supabase, userId }) => settingsOut(await loadSettings(supabase, userId)),
      }),
      apiPut({
        name: "setBriefSources",
        summary: "Switches sources on or off for the signed-in person's brief, and refresh-on-open. Labels and chosen documents are kept.",
        input: z.object({ on: z.array(z.string().max(20)).max(10), autoRefresh: z.boolean() }),
        output: SettingsOut,
        handler: async ({ input, supabase, userId }) => {
          const current = await loadSettings(supabase, userId);
          const sources = Object.fromEntries(SOURCE_KEYS.map((k) => [k, input.on.includes(k)]));
          return settingsOut(await saveSettings(supabase, userId, { ...current, sources, autoRefresh: input.autoRefresh }));
        },
      }),
      apiPost({
        name: "briefMe",
        summary: "Builds the signed-in person's brief now from the sources they switched on. Read-only; nothing is stored or sent to a model.",
        input: z.object({ tz: z.string().min(1).max(80) }),
        output: z.object({
          checkedAt: z.string(),
          headline: z.string(),
          partial: z.boolean(),
          priorities: z.array(Line),
          conflicts: z.array(Line),
          commitments: z.array(Line),
          nextSteps: z.array(Line),
          sources: z.array(z.object({ name: z.string(), status: z.string(), count: z.number(), note: z.string() })),
        }),
        handler: async ({ input, supabase, userId }) => {
          const { brief } = await briefFor(supabase, userId, input.tz);
          const lines = (l: typeof brief.priorities) => l.map((x) => ({ text: x.text, why: x.why, draft: x.draft, cites: x.cites.map((c) => ({ label: c.label, date: c.date, link: c.link })) }));
          return {
            checkedAt: brief.checkedAt,
            headline: brief.headline,
            partial: brief.partial,
            priorities: lines(brief.priorities),
            conflicts: lines(brief.conflicts),
            commitments: lines(brief.commitments),
            nextSteps: lines(brief.nextSteps),
            sources: brief.sources.map((s) => ({ name: s.name, status: sourceStateText(s.state), count: s.count, note: s.note })),
          };
        },
      }),
    ),
  },
});
