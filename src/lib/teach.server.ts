// Server-only. Saving a founder note, shared by the website and the phone app.
// Membership is decided by the database from the signed-in session; row rules check it again.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Sb = SupabaseClient<Database>;
export type TeachNoteData = { id?: string | undefined; body: string; example: string; source: string };

export async function isStudioEditor(sb: Sb): Promise<boolean> {
  const { data, error } = await sb.rpc("is_studio_editor");
  return !error && data === true;
}

/** Saved as a draft for editors only. Nothing reaches chat until Apply update. */
export async function saveTeachNoteImpl(sb: Sb, userId: string, data: TeachNoteData): Promise<{ id: string }> {
  if (!(await isStudioEditor(sb))) throw new Error("Only the founder or an authorised editor can teach Silicon AI.");
  const row = { body: data.body, example: data.example, source: data.source, status: "draft" };
  if (data.id) {
    const { data: upd, error } = await sb.from("studio_guidance_notes").update({ ...row, updated_at: new Date().toISOString() }).eq("id", data.id).select("id").maybeSingle();
    if (error || !upd) throw new Error("Could not save the note.");
    return { id: upd.id };
  }
  const { data: ins, error } = await sb.from("studio_guidance_notes").insert({ ...row, created_by: userId }).select("id").single();
  if (error || !ins) throw new Error("Could not save the note.");
  return { id: ins.id };
}
