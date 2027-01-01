export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      agent_actions: {
        Row: {
          created_at: string
          id: string
          payload: Json | null
          reversed_at: string | null
          summary: string | null
          tool: string
          undo_payload: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          payload?: Json | null
          reversed_at?: string | null
          summary?: string | null
          tool: string
          undo_payload?: Json | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: Json | null
          reversed_at?: string | null
          summary?: string | null
          tool?: string
          undo_payload?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      app_user_connections: {
        Row: {
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          id: string
          scopes: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          id?: string
          scopes?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          id?: string
          scopes?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      checkins: {
        Row: {
          available_capacity: number | null
          created_at: string
          date: string
          energy: number | null
          id: string
          main_commitment: string | null
          obstacle: string | null
          raw_voice: string | null
          sleep_hours: number | null
          sleep_quality: number | null
          stress: number | null
          unexpected_event: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          available_capacity?: number | null
          created_at?: string
          date?: string
          energy?: number | null
          id?: string
          main_commitment?: string | null
          obstacle?: string | null
          raw_voice?: string | null
          sleep_hours?: number | null
          sleep_quality?: number | null
          stress?: number | null
          unexpected_event?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          available_capacity?: number | null
          created_at?: string
          date?: string
          energy?: number | null
          id?: string
          main_commitment?: string | null
          obstacle?: string | null
          raw_voice?: string | null
          sleep_hours?: number | null
          sleep_quality?: number | null
          stress?: number | null
          unexpected_event?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      context_imports: {
        Row: {
          body: string
          created_at: string
          id: string
          message_count: number
          occurred_at: string | null
          source: string
          source_key: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          message_count?: number
          occurred_at?: string | null
          source: string
          source_key: string
          title: string
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          message_count?: number
          occurred_at?: string | null
          source?: string
          source_key?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      context_settings: {
        Row: {
          auto_refresh: boolean
          created_at: string
          docs: NonNullable<Json>
          gmail_days: number
          gmail_labels: string[]
          last_checked_at: string | null
          sources: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_refresh?: boolean
          created_at?: string
          docs?: NonNullable<Json>
          gmail_days?: number
          gmail_labels?: string[]
          last_checked_at?: string | null
          sources?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_refresh?: boolean
          created_at?: string
          docs?: NonNullable<Json>
          gmail_days?: number
          gmail_labels?: string[]
          last_checked_at?: string | null
          sources?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      conversation_messages: {
        Row: {
          citations: NonNullable<Json>
          content: string
          conversation_id: string
          created_at: string
          id: string
          meta: Json | null
          mode: string | null
          proposals: NonNullable<Json>
          revision_count: number
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          citations?: NonNullable<Json>
          content?: string
          conversation_id: string
          created_at?: string
          id?: string
          meta?: Json | null
          mode?: string | null
          proposals?: NonNullable<Json>
          revision_count?: number
          role: string
          user_id?: string
        }
        Update: {
          citations?: NonNullable<Json>
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          meta?: Json | null
          mode?: string | null
          proposals?: NonNullable<Json>
          revision_count?: number
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          id: string
          last_message_at: string
          pinned: boolean
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      feedback: {
        Row: {
          bug_report: string | null
          confusing: string | null
          created_at: string
          id: string
          rating: number | null
          return_reason: string | null
          useful: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bug_report?: string | null
          confusing?: string | null
          created_at?: string
          id?: string
          rating?: number | null
          return_reason?: string | null
          useful?: string | null
          user_id: string
        }
        Update: {
          bug_report?: string | null
          confusing?: string | null
          created_at?: string
          id?: string
          rating?: number | null
          return_reason?: string | null
          useful?: string | null
          user_id?: string
        }
        Relationships: []
      }
      intentions: {
        Row: {
          backup_plan: string | null
          created_at: string
          deleted_at: string | null
          id: string
          if_context: string
          obstacle: string | null
          task_id: string | null
          then_action: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backup_plan?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          if_context: string
          obstacle?: string | null
          task_id?: string | null
          then_action: string
          updated_at?: string
          user_id: string
        }
        Update: {
          backup_plan?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          if_context?: string
          obstacle?: string | null
          task_id?: string | null
          then_action?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intentions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          category: string | null
          description: string | null
          id: string
          name: string
          unlocked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          description?: string | null
          id?: string
          name: string
          unlocked_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          description?: string | null
          id?: string
          name?: string
          unlocked_at?: string
          user_id?: string
        }
        Relationships: []
      }
      outcomes: {
        Row: {
          completed_at: string | null
          constraints: string | null
          created_at: string
          deadline: string | null
          deleted_at: string | null
          id: string
          non_goals: string | null
          priority: string
          source_key: string | null
          status: string
          strategic_area_id: string | null
          success_metric: string | null
          title: string
          updated_at: string
          user_id: string
          why_it_matters: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          constraints?: string | null
          created_at?: string
          deadline?: string | null
          deleted_at?: string | null
          id?: string
          non_goals?: string | null
          priority?: string
          source_key?: string | null
          status?: string
          strategic_area_id?: string | null
          success_metric?: string | null
          title: string
          updated_at?: string
          user_id: string
          why_it_matters?: string | null
        }
        Update: {
          completed_at?: string | null
          constraints?: string | null
          created_at?: string
          deadline?: string | null
          deleted_at?: string | null
          id?: string
          non_goals?: string | null
          priority?: string
          source_key?: string | null
          status?: string
          strategic_area_id?: string | null
          success_metric?: string | null
          title?: string
          updated_at?: string
          user_id?: string
          why_it_matters?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outcomes_strategic_area_id_fkey"
            columns: ["strategic_area_id"]
            isOneToOne: false
            referencedRelation: "strategic_areas"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_entries: {
        Row: {
          content: string
          created_at: string
          id: string
          search: unknown
          source: string | null
          tags: string[]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          search?: unknown
          source?: string | null
          tags?: string[]
          title: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          search?: unknown
          source?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          assistant_access_paused: boolean
          created_at: string
          display_name: string | null
          health_priorities: string[] | null
          id: string
          nudge_dismissed_on: string | null
          nudge_snoozed_until: string | null
          nudges_enabled: boolean
          onboarded_at: string | null
          preferred_focus_windows: Json | null
          profession: string | null
          quiet_hours_end: string
          quiet_hours_start: string
          remote_ai_opt_in: boolean
          role: string | null
          timezone: string | null
          tone: string | null
          top_objectives: string | null
          updated_at: string
          user_id: string
          work_style: string | null
          working_hours: Json | null
        }
        ComputedFields: never
        Insert: {
          assistant_access_paused?: boolean
          created_at?: string
          display_name?: string | null
          health_priorities?: string[] | null
          id?: string
          nudge_dismissed_on?: string | null
          nudge_snoozed_until?: string | null
          nudges_enabled?: boolean
          onboarded_at?: string | null
          preferred_focus_windows?: Json | null
          profession?: string | null
          quiet_hours_end?: string
          quiet_hours_start?: string
          remote_ai_opt_in?: boolean
          role?: string | null
          timezone?: string | null
          tone?: string | null
          top_objectives?: string | null
          updated_at?: string
          user_id: string
          work_style?: string | null
          working_hours?: Json | null
        }
        Update: {
          assistant_access_paused?: boolean
          created_at?: string
          display_name?: string | null
          health_priorities?: string[] | null
          id?: string
          nudge_dismissed_on?: string | null
          nudge_snoozed_until?: string | null
          nudges_enabled?: boolean
          onboarded_at?: string | null
          preferred_focus_windows?: Json | null
          profession?: string | null
          quiet_hours_end?: string
          quiet_hours_start?: string
          remote_ai_opt_in?: boolean
          role?: string | null
          timezone?: string | null
          tone?: string | null
          top_objectives?: string | null
          updated_at?: string
          user_id?: string
          work_style?: string | null
          working_hours?: Json | null
        }
        Relationships: []
      }
      recovery_plans: {
        Row: {
          created_at: string
          defer_list: string | null
          deleted_at: string | null
          id: string
          must_save: string | null
          plan_text: string | null
          remaining_capacity: string | null
          smallest_action: string | null
          trigger: string | null
          updated_at: string
          user_id: string
          what_changed: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          defer_list?: string | null
          deleted_at?: string | null
          id?: string
          must_save?: string | null
          plan_text?: string | null
          remaining_capacity?: string | null
          smallest_action?: string | null
          trigger?: string | null
          updated_at?: string
          user_id: string
          what_changed?: string | null
        }
        Update: {
          created_at?: string
          defer_list?: string | null
          deleted_at?: string | null
          id?: string
          must_save?: string | null
          plan_text?: string | null
          remaining_capacity?: string | null
          smallest_action?: string | null
          trigger?: string | null
          updated_at?: string
          user_id?: string
          what_changed?: string | null
        }
        Relationships: []
      }
      strategic_areas: {
        Row: {
          color: string | null
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      studio_cases: {
        Row: {
          created_at: string
          created_by: string
          expected_lesson_id: string | null
          id: string
          scenario: string
          source: string
          split: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          expected_lesson_id?: string | null
          id?: string
          scenario: string
          source?: string
          split?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expected_lesson_id?: string | null
          id?: string
          scenario?: string
          source?: string
          split?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_cases_expected_lesson_id_fkey"
            columns: ["expected_lesson_id"]
            isOneToOne: false
            referencedRelation: "studio_lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_guidance: {
        Row: {
          activated_at: string | null
          created_at: string
          created_by: string
          environment: string
          id: string
          is_active: boolean
          note: string
          snapshot: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          created_at?: string
          created_by: string
          environment: string
          id?: string
          is_active?: boolean
          note?: string
          snapshot: NonNullable<Json>
          version: number
        }
        Update: {
          activated_at?: string | null
          created_at?: string
          created_by?: string
          environment?: string
          id?: string
          is_active?: boolean
          note?: string
          snapshot?: NonNullable<Json>
          version?: number
        }
        Relationships: []
      }
      studio_guidance_notes: {
        Row: {
          body: string
          created_at: string
          created_by: string
          example: string
          id: string
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by: string
          example?: string
          id?: string
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          example?: string
          id?: string
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      studio_lessons: {
        Row: {
          abstain_when: string
          action: string
          applies_when: string
          ask_or_defer: string
          counterexample: string
          created_at: string
          created_by: string
          domain: string
          id: string
          ideal_answer: string
          principle: string
          source: string
          status: string
          tags: string[]
          title: string
          updated_at: string
          why: string
        }
        ComputedFields: never
        Insert: {
          abstain_when?: string
          action?: string
          applies_when?: string
          ask_or_defer?: string
          counterexample?: string
          created_at?: string
          created_by?: string
          domain?: string
          id?: string
          ideal_answer?: string
          principle?: string
          source?: string
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          why?: string
        }
        Update: {
          abstain_when?: string
          action?: string
          applies_when?: string
          ask_or_defer?: string
          counterexample?: string
          created_at?: string
          created_by?: string
          domain?: string
          id?: string
          ideal_answer?: string
          principle?: string
          source?: string
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          why?: string
        }
        Relationships: []
      }
      studio_release_events: {
        Row: {
          action: string
          actor: string
          created_at: string
          id: string
          release_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string
          created_at?: string
          id?: string
          release_id: string
        }
        Update: {
          action?: string
          actor?: string
          created_at?: string
          id?: string
          release_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_release_events_release_id_fkey"
            columns: ["release_id"]
            isOneToOne: false
            referencedRelation: "studio_releases"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_releases: {
        Row: {
          activated_at: string | null
          created_at: string
          created_by: string
          environment: string
          id: string
          is_active: boolean
          metrics: NonNullable<Json>
          note: string
          snapshot: NonNullable<Json>
          system_type: string
          version: number
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          created_at?: string
          created_by?: string
          environment?: string
          id?: string
          is_active?: boolean
          metrics?: NonNullable<Json>
          note?: string
          snapshot: NonNullable<Json>
          system_type: string
          version: number
        }
        Update: {
          activated_at?: string | null
          created_at?: string
          created_by?: string
          environment?: string
          id?: string
          is_active?: boolean
          metrics?: NonNullable<Json>
          note?: string
          snapshot?: NonNullable<Json>
          system_type?: string
          version?: number
        }
        Relationships: []
      }
      tasks: {
        Row: {
          actual_minutes: number | null
          completed_at: string | null
          created_at: string
          deleted_at: string | null
          energy_required: string | null
          estimated_minutes: number | null
          google_event_id: string | null
          id: string
          outcome_id: string | null
          planned_time: string | null
          reschedule_count: number
          scheduled_end: string | null
          scheduled_start: string | null
          source_key: string | null
          started_at: string | null
          status: string
          task_date: string | null
          task_type: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actual_minutes?: number | null
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          energy_required?: string | null
          estimated_minutes?: number | null
          google_event_id?: string | null
          id?: string
          outcome_id?: string | null
          planned_time?: string | null
          reschedule_count?: number
          scheduled_end?: string | null
          scheduled_start?: string | null
          source_key?: string | null
          started_at?: string | null
          status?: string
          task_date?: string | null
          task_type?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          actual_minutes?: number | null
          completed_at?: string | null
          created_at?: string
          deleted_at?: string | null
          energy_required?: string | null
          estimated_minutes?: number | null
          google_event_id?: string | null
          id?: string
          outcome_id?: string | null
          planned_time?: string | null
          reschedule_count?: number
          scheduled_end?: string | null
          scheduled_start?: string | null
          source_key?: string | null
          started_at?: string | null
          status?: string
          task_date?: string | null
          task_type?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "outcomes"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_studio_guidance: {
        Args: { guidance_id: string; turn_on: boolean }
        Returns: undefined
      }
      activate_studio_release: {
        Args: { event_action: string; release_id: string; turn_on: boolean }
        Returns: undefined
      }
      apply_studio_guidance: {
        Args: {
          change_note: string
          env: string
          guidance: Json
          note_ids: string[]
        }
        Returns: number
      }
      approved_methods: { Args: { env: string }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_studio_editor: { Args: Record<PropertyKey, never>; Returns: boolean }
      match_playbook: {
        Args: { max_results?: number; q: string }
        Returns: {
          content: string
          id: string
          rank: number
          source: string
          tags: string[]
          title: string
        }[]
      }
    }
    Enums: {
      app_role: "founder" | "editor"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["founder", "editor"],
    },
  },
} as const
