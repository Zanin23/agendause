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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      billing_notification_settings: {
        Row: {
          created_at: string
          enabled: boolean
          times: string[]
          updated_at: string
          user_id: string
          weekdays: number[]
          workspace_id: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          times?: string[]
          updated_at?: string
          user_id: string
          weekdays?: number[]
          workspace_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          times?: string[]
          updated_at?: string
          user_id?: string
          weekdays?: number[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_notification_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_request_updates: {
        Row: {
          content: string
          created_at: string
          id: string
          request_id: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          request_id: string
          user_id: string
          workspace_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          request_id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_request_updates_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "billing_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_request_updates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_requests: {
        Row: {
          carried_over_from_id: string | null
          carried_over_to: string | null
          client: string
          created_at: string
          delivered_at: string | null
          description: string | null
          id: string
          number: string
          status: string
          title: string
          updated_at: string
          user_id: string
          week_start: string
          workspace_id: string
        }
        Insert: {
          carried_over_from_id?: string | null
          carried_over_to?: string | null
          client: string
          created_at?: string
          delivered_at?: string | null
          description?: string | null
          id?: string
          number: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
          week_start?: string
          workspace_id: string
        }
        Update: {
          carried_over_from_id?: string | null
          carried_over_to?: string | null
          client?: string
          created_at?: string
          delivered_at?: string | null
          description?: string | null
          id?: string
          number?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          week_start?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_requests_carried_over_from_id_fkey"
            columns: ["carried_over_from_id"]
            isOneToOne: false
            referencedRelation: "billing_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_requests_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      company_notes: {
        Row: {
          company: string | null
          content: string
          created_at: string
          id: string
          note_date: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          company?: string | null
          content: string
          created_at?: string
          id?: string
          note_date: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          company?: string | null
          content?: string
          created_at?: string
          id?: string
          note_date?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_notes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos: {
        Row: {
          atualizado_em: string
          dados: Json
          id: string
          ordem: number
        }
        Insert: {
          atualizado_em?: string
          dados?: Json
          id: string
          ordem?: number
        }
        Update: {
          atualizado_em?: string
          dados?: Json
          id?: string
          ordem?: number
        }
        Relationships: []
      }
      guest_acceptances: {
        Row: {
          accepted_at: string
          email: string | null
          full_name: string
          id: string
          signature: string | null
          training_id: string
          workspace_id: string
        }
        Insert: {
          accepted_at?: string
          email?: string | null
          full_name: string
          id?: string
          signature?: string | null
          training_id: string
          workspace_id: string
        }
        Update: {
          accepted_at?: string
          email?: string | null
          full_name?: string
          id?: string
          signature?: string | null
          training_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_acceptances_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_acceptances_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      handoff_terms: {
        Row: {
          client_accepted_at: string | null
          client_accepted_ip: string | null
          client_accepted_name: string | null
          client_name: string
          client_signature: string | null
          created_at: string
          created_by: string | null
          id: string
          modules: Json
          notes: string | null
          public_token: string | null
          schedule_id: string
          support_accepted_at: string | null
          support_accepted_by: string | null
          support_accepted_name: string | null
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          client_accepted_at?: string | null
          client_accepted_ip?: string | null
          client_accepted_name?: string | null
          client_name: string
          client_signature?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          modules?: Json
          notes?: string | null
          public_token?: string | null
          schedule_id: string
          support_accepted_at?: string | null
          support_accepted_by?: string | null
          support_accepted_name?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          client_accepted_at?: string | null
          client_accepted_ip?: string | null
          client_accepted_name?: string | null
          client_name?: string
          client_signature?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          modules?: Json
          notes?: string | null
          public_token?: string | null
          schedule_id?: string
          support_accepted_at?: string | null
          support_accepted_by?: string | null
          support_accepted_name?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "handoff_terms_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: true
            referencedRelation: "implementation_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "handoff_terms_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      implementation_schedules: {
        Row: {
          kind: string
          subject: string | null
          title: string | null
          accepted_at: string | null
          accepted_by: string | null
          accepted_ip: string | null
          cadence: Database["public"]["Enums"]["schedule_cadence"]
          client_email: string | null
          client_name: string
          client_observation: string | null
          created_at: string
          id: string
          is_default: boolean
          delay_reason: string | null
          modality: Database["public"]["Enums"]["schedule_modality"]
          observations: string | null
          owner_id: string
          pause_reason: string | null
          paused_at: string | null
          public_token: string | null
          start_date: string
          status: string
          updated_at: string
          use_team: string[]
          workspace_id: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          accepted_ip?: string | null
          cadence?: Database["public"]["Enums"]["schedule_cadence"]
          kind?: string
          subject?: string | null
          title?: string | null
          client_email?: string | null
          client_name: string
          client_observation?: string | null
          created_at?: string
          id?: string
          modality?: Database["public"]["Enums"]["schedule_modality"]
          observations?: string | null
          owner_id: string
          is_default?: boolean
          delay_reason?: string | null
          pause_reason?: string | null
          paused_at?: string | null
          public_token?: string | null
          start_date: string
          status?: string
          updated_at?: string
          use_team?: string[]
          workspace_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          accepted_ip?: string | null
          cadence?: Database["public"]["Enums"]["schedule_cadence"]
          kind?: string
          subject?: string | null
          title?: string | null
          client_email?: string | null
          client_name?: string
          client_observation?: string | null
          created_at?: string
          id?: string
          modality?: Database["public"]["Enums"]["schedule_modality"]
          observations?: string | null
          owner_id?: string
          is_default?: boolean
          delay_reason?: string | null
          pause_reason?: string | null
          paused_at?: string | null
          public_token?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          use_team?: string[]
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "implementation_schedules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      implementation_templates: {
        Row: {
          content: Json
          created_at: string
          description: string | null
          id: string
          is_default: boolean
          is_global: boolean
          name: string
          owner_id: string | null
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          content: Json
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          is_global?: boolean
          name: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          content?: Json
          created_at?: string
          description?: string | null
          id?: string
          is_default?: boolean
          is_global?: boolean
          name?: string
          owner_id?: string | null
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "implementation_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      note_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          note_id: string
          size_bytes: number | null
          storage_path: string
          user_id: string
          workspace_id: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          note_id: string
          size_bytes?: number | null
          storage_path: string
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          note_id?: string
          size_bytes?: number | null
          storage_path?: string
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "note_attachments_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "company_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      process_surveys: {
        Row: {
          created_at: string
          created_by: string | null
          decided_modules: string[]
          id: string
          intro: string | null
          public_token: string | null
          respondent_email: string | null
          respondent_name: string | null
          schedule_id: string
          status: string
          submitted_at: string | null
          title: string
          updated_at: string
          workspace_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_modules?: string[]
          id?: string
          intro?: string | null
          public_token?: string | null
          respondent_email?: string | null
          respondent_name?: string | null
          schedule_id: string
          status?: string
          submitted_at?: string | null
          title?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_modules?: string[]
          id?: string
          intro?: string | null
          public_token?: string | null
          respondent_email?: string | null
          respondent_name?: string | null
          schedule_id?: string
          status?: string
          submitted_at?: string | null
          title?: string
          updated_at?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "process_surveys_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "implementation_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "process_surveys_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active_workspace_id: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
        }
        Insert: {
          active_workspace_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
        }
        Update: {
          active_workspace_id?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_active_workspace_id_fkey"
            columns: ["active_workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      schedule_comments: {
        Row: {
          author_id: string | null
          author_name: string | null
          body: string
          created_at: string
          id: string
          item_id: string
          workspace_id: string
        }
        Insert: {
          author_id?: string | null
          author_name?: string | null
          body: string
          created_at?: string
          id?: string
          item_id: string
          workspace_id: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          body?: string
          created_at?: string
          id?: string
          item_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_comments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "schedule_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_comments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_items: {
        Row: {
          assignee: string | null
          created_at: string
          delay_reason: string | null
          description: string | null
          done_date: string | null
          id: string
          notes: string | null
          phase_id: string
          planned_date: string | null
          position: number
          status: Database["public"]["Enums"]["schedule_item_status"]
          title: string
          training_id: string | null
          updated_at: string
          workspace_id: string
          validated_at: string | null
          validated_by: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          signature_dismissed_at: string | null
        }
        Insert: {
          assignee?: string | null
          created_at?: string
          delay_reason?: string | null
          description?: string | null
          done_date?: string | null
          id?: string
          notes?: string | null
          phase_id: string
          planned_date?: string | null
          position?: number
          status?: Database["public"]["Enums"]["schedule_item_status"]
          title: string
          training_id?: string | null
          updated_at?: string
          workspace_id: string
          validated_at?: string | null
          validated_by?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          signature_dismissed_at?: string | null
        }
        Update: {
          assignee?: string | null
          created_at?: string
          delay_reason?: string | null
          description?: string | null
          done_date?: string | null
          id?: string
          notes?: string | null
          phase_id?: string
          planned_date?: string | null
          position?: number
          status?: Database["public"]["Enums"]["schedule_item_status"]
          title?: string
          training_id?: string | null
          updated_at?: string
          workspace_id?: string
          validated_at?: string | null
          validated_by?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          signature_dismissed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_items_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "schedule_phases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_items_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_signature_links: {
        Row: {
          id: string
          schedule_id: string
          workspace_id: string | null
          token: string
          target_kind: string
          target_ids: string[]
          note: string | null
          created_by: string | null
          created_by_name: string | null
          created_at: string
          expires_at: string | null
          revoked_at: string | null
          signed_at: string | null
          signer_name: string | null
          signer_email: string | null
          signature: string | null
          signature_id: string | null
          ip: string | null
        }
        Insert: {
          id?: string
          schedule_id: string
          workspace_id?: string | null
          token?: string
          target_kind: string
          target_ids?: string[]
          note?: string | null
          created_by?: string | null
          created_by_name?: string | null
          created_at?: string
          expires_at?: string | null
          revoked_at?: string | null
          signed_at?: string | null
          signer_name?: string | null
          signer_email?: string | null
          signature?: string | null
          signature_id?: string | null
          ip?: string | null
        }
        Update: {
          id?: string
          schedule_id?: string
          workspace_id?: string | null
          token?: string
          target_kind?: string
          target_ids?: string[]
          note?: string | null
          created_by?: string | null
          created_by_name?: string | null
          created_at?: string
          expires_at?: string | null
          revoked_at?: string | null
          signed_at?: string | null
          signer_name?: string | null
          signer_email?: string | null
          signature?: string | null
          signature_id?: string | null
          ip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_signature_links_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "implementation_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_signatures: {
        Row: {
          id: string
          schedule_id: string
          workspace_id: string | null
          kind: string
          ref_id: string | null
          signer_name: string
          signer_email: string | null
          signature: string
          signed_at: string
          ip: string | null
          link_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          schedule_id: string
          workspace_id?: string | null
          kind: string
          ref_id?: string | null
          signer_name: string
          signer_email?: string | null
          signature: string
          signed_at?: string
          ip?: string | null
          link_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          schedule_id?: string
          workspace_id?: string | null
          kind?: string
          ref_id?: string | null
          signer_name?: string
          signer_email?: string | null
          signature?: string
          signed_at?: string
          ip?: string | null
          link_id?: string | null
          created_at?: string
        }
        Relationships: []
      },
      schedule_phases: {
        Row: {
          created_at: string
          description: string | null
          id: string
          position: number
          schedule_id: string
          title: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          position?: number
          schedule_id: string
          title: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          position?: number
          schedule_id?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_phases_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "implementation_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_phases_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_modules: {
        Row: {
          created_at: string
          delay_reason: string | null
          description: string | null
          id: string
          actual_end_date: string | null
          planned_end_date: string | null
          planned_start_date: string | null
          position: number
          schedule_id: string
          title: string
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          signature_dismissed_at: string | null
        }
        Insert: {
          created_at?: string
          delay_reason?: string | null
          description?: string | null
          id?: string
          actual_end_date?: string | null
          planned_end_date?: string | null
          planned_start_date?: string | null
          position?: number
          schedule_id: string
          title: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          signature_dismissed_at?: string | null
        }
        Update: {
          created_at?: string
          delay_reason?: string | null
          description?: string | null
          id?: string
          actual_end_date?: string | null
          planned_end_date?: string | null
          planned_start_date?: string | null
          position?: number
          schedule_id?: string
          title?: string
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          signature_dismissed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_modules_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "implementation_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_module_phases: {
        Row: {
          module_id: string
          phase_id: string
          position: number
        }
        Insert: {
          module_id: string
          phase_id: string
          position?: number
        }
        Update: {
          module_id?: string
          phase_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "schedule_module_phases_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "schedule_modules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_module_phases_phase_id_fkey"
            columns: ["phase_id"]
            isOneToOne: false
            referencedRelation: "schedule_phases"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_answers: {
        Row: {
          id: string
          question_id: string
          survey_id: string
          updated_at: string
          value: string | null
          value_json: Json | null
        }
        Insert: {
          id?: string
          question_id: string
          survey_id: string
          updated_at?: string
          value?: string | null
          value_json?: Json | null
        }
        Update: {
          id?: string
          question_id?: string
          survey_id?: string
          updated_at?: string
          value?: string | null
          value_json?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "survey_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_answers_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "process_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_files: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          mime_type: string | null
          question_id: string | null
          survey_id: string
          uploaded_by_name: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          question_id?: string | null
          survey_id: string
          uploaded_by_name?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          question_id?: string | null
          survey_id?: string
          uploaded_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_files_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "survey_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_files_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "process_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_modules: {
        Row: {
          code: string
          name: string
          optional: boolean
          position: number
          section: string
          terms: string[]
          updated_at: string
        }
        Insert: {
          code: string
          name: string
          optional?: boolean
          position?: number
          section: string
          terms?: string[]
          updated_at?: string
        }
        Update: {
          code?: string
          name?: string
          optional?: boolean
          position?: number
          section?: string
          terms?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      survey_template_questions: {
        Row: {
          help_text: string | null
          id: string
          label: string
          module_code: string
          options: Json
          position: number
          required: boolean
          type: string
          updated_at: string
        }
        Insert: {
          help_text?: string | null
          id?: string
          label: string
          module_code: string
          options?: Json
          position?: number
          required?: boolean
          type?: string
          updated_at?: string
        }
        Update: {
          help_text?: string | null
          id?: string
          label?: string
          module_code?: string
          options?: Json
          position?: number
          required?: boolean
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_template_questions_module_code_fkey"
            columns: ["module_code"]
            isOneToOne: false
            referencedRelation: "survey_modules"
            referencedColumns: ["code"]
          },
        ]
      }
      survey_questions: {
        Row: {
          created_at: string
          help_text: string | null
          id: string
          label: string
          options: Json
          position: number
          required: boolean
          section: string | null
          survey_id: string
          type: string
        }
        Insert: {
          created_at?: string
          help_text?: string | null
          id?: string
          label: string
          options?: Json
          position?: number
          required?: boolean
          section?: string | null
          survey_id: string
          type?: string
        }
        Update: {
          created_at?: string
          help_text?: string | null
          id?: string
          label?: string
          options?: Json
          position?: number
          required?: boolean
          section?: string | null
          survey_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_questions_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "process_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      standalone_terms: {
        Row: {
          accepted_at: string | null
          accepted_name: string | null
          client_name: string
          content: string
          created_at: string
          id: string
          title: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_name?: string | null
          client_name: string
          content: string
          created_at?: string
          id?: string
          title: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_name?: string | null
          client_name?: string
          content?: string
          created_at?: string
          id?: string
          title?: string
          token?: string
        }
        Relationships: []
      }
      training_cancellation_terms: {
        Row: {
          cancellation_reason: string
          cancelled_at: string
          client_name: string | null
          created_at: string
          created_by: string | null
          document_status: string
          document_version: number
          duration_minutes: number
          id: string
          location: string | null
          public_token: string
          schedule_id: string | null
          schedule_item_planned_date: string | null
          schedule_item_title: string | null
          schedule_name: string | null
          schedule_start_date: string | null
          scheduled_at: string
          signature: string | null
          signed_at: string | null
          signer_email: string | null
          signer_name: string | null
          signer_role: string | null
          training_id: string
          training_title: string
          updated_at: string
          visit_type: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        Insert: {
          cancellation_reason: string
          cancelled_at: string
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          document_status?: string
          document_version?: number
          duration_minutes: number
          id?: string
          location?: string | null
          public_token?: string
          schedule_id?: string | null
          schedule_item_planned_date?: string | null
          schedule_item_title?: string | null
          schedule_name?: string | null
          schedule_start_date?: string | null
          scheduled_at: string
          signature?: string | null
          signed_at?: string | null
          signer_email?: string | null
          signer_name?: string | null
          signer_role?: string | null
          training_id: string
          training_title: string
          updated_at?: string
          visit_type: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          cancellation_reason?: string
          cancelled_at?: string
          client_name?: string | null
          created_at?: string
          created_by?: string | null
          document_status?: string
          document_version?: number
          duration_minutes?: number
          id?: string
          location?: string | null
          public_token?: string
          schedule_id?: string | null
          schedule_item_planned_date?: string | null
          schedule_item_title?: string | null
          schedule_name?: string | null
          schedule_start_date?: string | null
          scheduled_at?: string
          signature?: string | null
          signed_at?: string | null
          signer_email?: string | null
          signer_name?: string | null
          signer_role?: string | null
          training_id?: string
          training_title?: string
          updated_at?: string
          visit_type?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_cancellation_terms_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_cancellation_terms_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      training_acceptances: {
        Row: {
          accepted_at: string
          id: string
          training_id: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          accepted_at?: string
          id?: string
          training_id: string
          user_id: string
          workspace_id: string
        }
        Update: {
          accepted_at?: string
          id?: string
          training_id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_acceptances_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_acceptances_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      training_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          size_bytes: number | null
          storage_path: string
          training_id: string
          uploaded_by: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path: string
          training_id: string
          uploaded_by?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string
          training_id?: string
          uploaded_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_attachments_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_attachments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      training_reschedules: {
        Row: {
          changed_by: string | null
          changed_by_name: string | null
          created_at: string
          id: string
          new_duration_minutes: number
          new_scheduled_at: string
          previous_duration_minutes: number
          previous_scheduled_at: string
          reason: string
          training_id: string
          workspace_id: string
        }
        Insert: {
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          id?: string
          new_duration_minutes: number
          new_scheduled_at: string
          previous_duration_minutes: number
          previous_scheduled_at: string
          reason: string
          training_id: string
          workspace_id: string
        }
        Update: {
          changed_by?: string | null
          changed_by_name?: string | null
          created_at?: string
          id?: string
          new_duration_minutes?: number
          new_scheduled_at?: string
          previous_duration_minutes?: number
          previous_scheduled_at?: string
          reason?: string
          training_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_reschedules_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_reschedules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      training_responsibles: {
        Row: {
          created_at: string
          id: string
          responsible_user_id: string | null
          training_id: string
          workspace_id: string
          workspace_responsible_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          responsible_user_id?: string | null
          training_id: string
          workspace_id: string
          workspace_responsible_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          responsible_user_id?: string | null
          training_id?: string
          workspace_id?: string
          workspace_responsible_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_responsibles_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_responsibles_workspace_responsible_id_fkey"
            columns: ["workspace_responsible_id"]
            isOneToOne: false
            referencedRelation: "workspace_responsibles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_responsibles_training_id_fkey"
            columns: ["training_id"]
            isOneToOne: false
            referencedRelation: "trainings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_responsibles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      trainings: {
        Row: {
          approval_status: string
          cancellation_reason: string | null
          cancelled_at: string | null
          client: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string
          description: string | null
          duration_minutes: number
          id: string
          internal_notes: string | null
          location: string | null
          requested_at: string | null
          requested_by: string | null
          requires_acceptance: boolean
          responsible_user_id: string | null
          scheduled_at: string
          status: string
          title: string
          updated_at: string
          visit_type: string
          workspace_id: string
        }
        Insert: {
          approval_status?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          client?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          duration_minutes?: number
          id?: string
          internal_notes?: string | null
          location?: string | null
          requested_at?: string | null
          requested_by?: string | null
          requires_acceptance?: boolean
          responsible_user_id?: string | null
          scheduled_at: string
          status?: string
          title: string
          updated_at?: string
          visit_type?: string
          workspace_id: string
        }
        Update: {
          approval_status?: string
          cancellation_reason?: string | null
          cancelled_at?: string | null
          client?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          internal_notes?: string | null
          location?: string | null
          requested_at?: string | null
          requested_by?: string | null
          requires_acceptance?: boolean
          responsible_user_id?: string | null
          scheduled_at?: string
          status?: string
          title?: string
          updated_at?: string
          visit_type?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainings_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          schedule_permissions: Json | null
          screen_permissions: Json | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          schedule_permissions?: Json | null
          screen_permissions?: Json | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          schedule_permissions?: Json | null
          screen_permissions?: Json | null
          user_id?: string
        }
        Relationships: []
      }
      workspace_responsibles: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          display_name: string
          id: string
          profile_id: string | null
          workspace_id: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          display_name: string
          id?: string
          profile_id?: string | null
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          display_name?: string
          id?: string
          profile_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_responsibles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_responsibles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_responsibles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          role: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
    }
    Views: {
      vw_relatorio_implantacoes: {
        Row: {
          agenda_progresso: number | null
          agenda_status: string | null
          atualizado_agenda: string | null
          atualizado_relatorio: string | null
          cadencia: string | null
          cronograma: Json | null
          equipe: string[] | null
          id: string | null
          inicio: string | null
          itens_abertos: number | null
          itens_atrasados: number | null
          itens_concluidos: number | null
          itens_total: number | null
          modalidade: string | null
          motivo_pausa: string | null
          nome: string | null
          nome_agenda: string | null
          ordem: number | null
          origem: string | null
          pausado: boolean | null
          progresso_relatorio: number | null
          proxima_visita_data: string | null
          proxima_visita_hora: string | null
          proxima_visita_titulo: string | null
          relatorio: Json | null
          schedule_id: string | null
          status_relatorio: string | null
          status_text: string | null
          tipo: string | null
          visitas_agendadas: number | null
          visitas_canceladas: number | null
          visitas_realizadas: number | null
          visitas_total: number | null
          workspace_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_create_user: {
        Args: {
          _email: string
          _password: string
          _full_name?: string
          _role?: Database["public"]["Enums"]["app_role"]
          _screen_permissions?: Json
          _schedule_permissions?: Json
        }
        Returns: Json
      }
      admin_set_admin: {
        Args: { _user_id: string; _admin: boolean }
        Returns: Json
      }
      admin_set_password: {
        Args: { _user_id: string; _password: string }
        Returns: Json
      }
      admin_set_permissions: {
        Args: { _user_id: string; _screen_permissions?: Json; _schedule_permissions?: Json }
        Returns: Json
      }
      accept_handoff_as_support: {
        Args: { _handoff_id: string; _name: string }
        Returns: boolean
      }
      accept_handoff_by_token: {
        Args: {
          _ip: string
          _name: string
          _signature?: string
          _token: string
        }
        Returns: boolean
      }
      accept_schedule_by_token: {
        Args: { _ip: string; _name: string; _token: string }
        Returns: boolean
      }
      complete_schedule_for_handoff: {
        Args: { _schedule_id: string }
        Returns: boolean
      }
      cancel_training_with_term: {
        Args: { _reason: string; _training_id: string }
        Returns: string
      }
      create_training_cancellation_term: {
        Args: { _training_id: string }
        Returns: string
      }
      current_workspace: { Args: never; Returns: string }
      list_workspace_training_responsibles: {
        Args: Record<PropertyKey, never>
        Returns: {
          archived: boolean
          email: string | null
          full_name: string | null
          user_id: string
        }[]
      }
      list_workspace_responsibles: {
        Args: Record<PropertyKey, never>
        Returns: {
          archived: boolean
          created_at: string
          display_name: string
          email: string | null
          id: string
          profile_id: string | null
        }[]
      }
      list_workspace_responsible_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string | null
          full_name: string | null
          user_id: string
        }[]
      }
      create_workspace_responsible: {
        Args: {
          _display_name?: string | null
          _profile_id?: string | null
        }
        Returns: string
      }
      rename_workspace_responsible: {
        Args: {
          _display_name: string
          _id: string
        }
        Returns: undefined
      }
      set_workspace_responsible_archived: {
        Args: {
          _archived: boolean
          _id: string
        }
        Returns: undefined
      }
      responsible_is_factory_name: {
        Args: { _full_name: string }
        Returns: boolean
      }
      create_training_with_responsibles: {
        Args: {
          _client: string | null
          _description: string | null
          _duration_minutes: number
          _internal_notes: string | null
          _location: string | null
          _requires_acceptance: boolean
          _responsible_user_ids: string[]
          _scheduled_at: string
          _title: string
          _visit_type: string
        }
        Returns: string
      }
      set_training_responsibles: {
        Args: {
          _responsible_user_ids: string[]
          _training_id: string
        }
        Returns: undefined
      }
      get_cancellation_term_by_token: {
        Args: { _token: string }
        Returns: Json
      }
      get_handoff_by_token: { Args: { _token: string }; Returns: Json }
      get_public_training: {
        Args: { _id: string }
        Returns: {
          client: string
          description: string
          duration_minutes: number
          id: string
          location: string
          requires_acceptance: boolean
          scheduled_at: string
          title: string
        }[]
      }
      get_public_training_attachments: {
        Args: { _training_id: string }
        Returns: {
          file_name: string
          id: string
          mime_type: string
          size_bytes: number
        }[]
      }
      get_schedule_by_token: { Args: { _token: string }; Returns: Json }
      dismiss_schedule_signature_pending: { Args: { _schedule_id: string }; Returns: Json }
      create_schedule_signature_link: {
        Args: { _schedule_id: string; _target_kind: string; _target_ids: string[]; _note?: string | null }
        Returns: Json
      }
      get_signature_link_by_token: { Args: { _token: string }; Returns: Json }
      sign_signature_link: {
        Args: { _token: string; _name: string; _email: string; _signature: string; _ip: string }
        Returns: Json
      }
      sign_schedule_receipt: {
        Args: { _token: string; _name: string; _email: string; _signature: string; _ip: string }
        Returns: boolean
      }
      sign_schedule_item: {
        Args: { _token: string; _item_id: string; _name: string; _email: string; _signature: string; _ip: string }
        Returns: boolean
      }
      sign_schedule_module: {
        Args: { _token: string; _module_id: string; _name: string; _email: string; _signature: string; _ip: string }
        Returns: boolean
      }
      sign_cancellation: {
        Args: { _token: string; _target: string; _ref_id: string; _name: string; _email: string; _signature: string; _ip: string }
        Returns: boolean
      }
      get_survey_by_token: { Args: { _token: string }; Returns: Json }
      get_training_user_acceptances: {
        Args: { _training_id: string }
        Returns: {
          accepted_at: string
          email: string
          full_name: string
          id: string
          user_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_schedule_permission: {
        Args: { _action?: string; _schedule_id: string; _user_id: string }
        Returns: boolean
      }
      has_screen_permission: {
        Args: { _action?: string; _screen: string; _user_id: string }
        Returns: boolean
      }
      is_workspace_member: { Args: { _workspace_id: string }; Returns: boolean }
      register_survey_file: {
        Args: {
          _file_name: string
          _file_path: string
          _file_size: number
          _mime_type: string
          _question_id: string
          _token: string
          _uploaded_by_name: string
        }
        Returns: string
      }
      rel_sincronizar_agenda: {
        Args: { p_forcar_status?: boolean; p_workspace?: string }
        Returns: Json
      }
      request_schedule_visit: {
        Args: {
          _date: string
          _item_id: string
          _name: string
          _time: string
          _token: string
        }
        Returns: string
      }
      save_survey_answers: {
        Args: {
          _answers: Json
          _finalize?: boolean
          _respondent_email: string
          _respondent_name: string
          _token: string
        }
        Returns: Json
      }
      sign_cancellation_term: {
        Args: {
          _email: string
          _name: string
          _role: string
          _signature: string
          _token: string
        }
        Returns: Json
      }
      get_standalone_term: {
        Args: { _token: string }
        Returns: {
          accepted_at: string
          accepted_name: string
          client_name: string
          content: string
          title: string
        }[]
      }
      accept_standalone_term: {
        Args: { _name: string; _token: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "member"
      schedule_cadence: "semanal" | "quinzenal" | "mensal" | "customizada"
      schedule_item_status:
        | "pending"
        | "in_progress"
        | "done"
        | "blocked"
        | "rescheduled"
        | "not_applicable"
        | "overdue"
        | "validated"
      schedule_modality: "presencial" | "remoto" | "hibrido"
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
      app_role: ["admin", "member"],
      schedule_cadence: ["semanal", "quinzenal", "mensal", "customizada"],
      schedule_item_status: [
        "pending",
        "in_progress",
        "done",
        "blocked",
        "rescheduled",
        "not_applicable",
        "overdue",
        "validated",
      ],
      schedule_modality: ["presencial", "remoto", "hibrido"],
    },
  },
} as const
