<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- All model calls go through `src/lib/ai.server.ts`, which uses one fixed model; never add a second model or provider. Why: the owner allows only that model.
- Every model call passes an `aiAccess` gate (`src/lib/aiGate.ts`: key set, `REMOTE_AI_OPERATOR_VERIFIED=true`, and the person's `profiles.remote_ai_opt_in`), has a time limit, and logs only status and duration. Why: nothing is sent without operator eligibility and user opt-in, and logs never hold private text.
- Every AI feature has a deterministic fallback and labels its output as offline when the model is unavailable. Why: the app must work, and be honest, without the key.
- The model never writes goals or tasks: chat produces proposal cards saved only by `confirmProposal`, or a reviewed day-plan batch saved by `confirmDayPlan`, keyed by `source_key` so retries can't duplicate. Why: no silent writes.
- Scheduling rules live in `src/lib/schedule.ts` (pure, tested in `src/test`); server and UI both use them. Why: one source of truth for conflicts.
- Google Calendar is written only by an explicit user action, and the UI states when a block is not on Google. Calendar rules are pure in `src/lib/gcal.ts`; `src/lib/gcal.server.ts` is the only writer: each create, edit or cancel needs `confirmed: true`, is clash-checked, uses a request-derived event id (no duplicates), PATCHes only changed fields with `If-Match`, and emails guests only when `notify` is true. Why: never imply or make a write the person did not confirm, and never overwrite an event changed elsewhere.

- Founder guidance is plain-text instruction (`src/lib/guidance.ts`, pure and tested): built-in defaults plus founder notes, versioned per environment in `studio_guidance`, applied and rolled back only through the atomic database functions, read server-side by `activeGuidance()` and added to every chat request and to local coaching beside the selected method. It is never described as model training, and `GUIDANCE_RULE` keeps it below privacy, permissions, confirmations and fixed commitments. Why: the founder teaches in plain English without replacing methods or weakening safeguards.
- Primary navigation is Chat, Plan, Connections and Settings (`src/components/nav.ts`); other pages are reached from `/plan` and keep their routes. The Teach link shows only when the server says the account is an editor. Why: the owner wants one simple structure on web and phone.
- Founder Studio access uses protected `user_roles` and server checks; releases snapshot approved methods and unseen evaluation, and activation is an atomic database function. Why: customers cannot teach shared behavior and a failed rollback must leave the old release intact.
- Gmail is per-user through `src/lib/gmail.server.ts` with two separate opt-in permissions (`src/lib/gmailCompose.ts`): reading (typed search only, bounded list, text used only after review) and drafts-and-sending (`gmail.compose`). Every call names the one scope it needs; a send needs `confirmed: true`, rewrites the draft with the confirmed text first, and never comes from model, mail or document text. Never request modify, delete or label scopes. Why: no mailbox ingestion, no automatic sends, mail is data.
- The assistant bridge (`src/lib/mcp/`) exposes read-only tools that query as the OAuth caller via `supabaseForUser`; never add a write tool, a service-role read or a public tool. Why: other assistants must stay inside row isolation.
- Google Docs is per-user and read-only through `src/lib/gdocs.server.ts` (scopes in `src/lib/gdocs.ts`): Drive file details only to find Docs by a typed name, Docs to read the one chosen document, bounded, stored nowhere, and used only after the user reviews it. Why: no Drive ingestion, no writes, documents are data.
- Personal context is per-user and opt-in per source (`src/lib/context.ts`, pure and tested; `src/lib/brief.server.ts` reads). A brief is built only on the person's request or their refresh-on-open choice, reads only switched-on sources concurrently with a time limit, reports failed sources by name, is deterministic (no model call), and is never stored or logged; only choices and the last-checked time are kept. Imports are parsed in the browser (`src/lib/contextImport.ts`) and only selected conversations are saved with `confirmed: true`. `context_settings` and `context_imports` are own-rows-only and never read by Studio code. Why: no background scans, no bulk storage, no private content in founder training.
