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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      academy_learning_receipts: {
        Row: {
          operation_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          operation_id: string
          user_id: string
        }
        Update: {
          operation_id?: string
          user_id?: string
        }
        Relationships: []
      }
      academy_learning_records: {
        Row: {
          data: Json | null
          kind: string
          record_id: string
          revision: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: Json | null
          kind: string
          record_id: string
          revision?: number
          user_id: string
        }
        Update: {
          data?: Json | null
          kind?: string
          record_id?: string
          revision?: number
          user_id?: string
        }
        Relationships: []
      }
      ai_credit_control: {
        Row: {
          daily_requests: number
          enabled: boolean
          id: boolean
        }
        ComputedFields: never
        Insert: {
          daily_requests?: number
          enabled?: boolean
          id?: boolean
        }
        Update: {
          daily_requests?: number
          enabled?: boolean
          id?: boolean
        }
        Relationships: []
      }
      ai_credit_ledger: {
        Row: {
          amount: number
          created_at: string
          event: string
          id: number
          request_id: string | null
          source: string
          topup_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          event: string
          id?: never
          request_id?: string | null
          source: string
          topup_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          event?: string
          id?: never
          request_id?: string | null
          source?: string
          topup_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_credit_requests: {
        Row: {
          created_at: string
          day: string
          operation: string
          request_id: string
          settled_at: string | null
          source: string
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day?: string
          operation: string
          request_id: string
          settled_at?: string | null
          source: string
          state?: string
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string
          operation?: string
          request_id?: string
          settled_at?: string | null
          source?: string
          state?: string
          user_id?: string
        }
        Relationships: []
      }
      announcements: {
        Row: {
          active: boolean
          body: string
          created_at: string
          created_by: string | null
          id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          title: string
        }
        Update: {
          active?: boolean
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          title?: string
        }
        Relationships: []
      }
      class_chat_reads: {
        Row: {
          classroom_id: string
          last_read_at: string
          thread: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          classroom_id: string
          last_read_at?: string
          thread: string
          user_id: string
        }
        Update: {
          classroom_id?: string
          last_read_at?: string
          thread?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_chat_reads_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      class_exam_ai_control: {
        Row: {
          id: boolean
          paused: boolean
          reason: string | null
          status_code: number | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          paused?: boolean
          reason?: string | null
          status_code?: number | null
        }
        Update: {
          id?: boolean
          paused?: boolean
          reason?: string | null
          status_code?: number | null
        }
        Relationships: []
      }
      class_exam_ai_drafts: {
        Row: {
          attempt_id: string
          error: string | null
          lease_until: string | null
          result: Json | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          error?: string | null
          lease_until?: string | null
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempt_id?: string
          error?: string | null
          lease_until?: string | null
          result?: Json | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_exam_ai_drafts_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "class_exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      class_exam_attempts: {
        Row: {
          assignment_id: string
          graded_at: string | null
          id: string
          image_paths: string[]
          result: Json | null
          score: number | null
          started_at: string
          student_id: string
          submitted_at: string | null
          teacher_feedback: string
          total_marks: number | null
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          graded_at?: string | null
          id?: string
          image_paths?: string[]
          result?: Json | null
          score?: number | null
          started_at?: string
          student_id: string
          submitted_at?: string | null
          teacher_feedback?: string
          total_marks?: number | null
        }
        Update: {
          assignment_id?: string
          graded_at?: string | null
          id?: string
          image_paths?: string[]
          result?: Json | null
          score?: number | null
          started_at?: string
          student_id?: string
          submitted_at?: string | null
          teacher_feedback?: string
          total_marks?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "class_exam_attempts_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "classroom_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      class_exam_marking_guides: {
        Row: {
          assignment_id: string
          files: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          files?: NonNullable<Json>
        }
        Update: {
          assignment_id?: string
          files?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "class_exam_marking_guides_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: true
            referencedRelation: "classroom_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      class_messages: {
        Row: {
          body: string
          classroom_id: string
          created_at: string
          id: string
          peer_id: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          classroom_id: string
          created_at?: string
          id?: string
          peer_id?: string | null
          sender_id?: string
        }
        Update: {
          body?: string
          classroom_id?: string
          created_at?: string
          id?: string
          peer_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_messages_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      class_posts: {
        Row: {
          author_id: string
          body: string
          classroom_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          classroom_id: string
          created_at?: string
          id?: string
        }
        Update: {
          author_id?: string
          body?: string
          classroom_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_posts_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      classroom_assignments: {
        Row: {
          classroom_id: string
          created_at: string
          created_by: string
          due_at: string | null
          duration_minutes: number
          id: string
          instructions: string
          kind: string
          paper_data: Json | null
          title: string
          unit: number
        }
        ComputedFields: never
        Insert: {
          classroom_id: string
          created_at?: string
          created_by?: string
          due_at?: string | null
          duration_minutes?: number
          id?: string
          instructions?: string
          kind?: string
          paper_data?: Json | null
          title: string
          unit?: number
        }
        Update: {
          classroom_id?: string
          created_at?: string
          created_by?: string
          due_at?: string | null
          duration_minutes?: number
          id?: string
          instructions?: string
          kind?: string
          paper_data?: Json | null
          title?: string
          unit?: number
        }
        Relationships: [
          {
            foreignKeyName: "classroom_assignments_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      classroom_audio: {
        Row: {
          attempts: number
          bytes: number | null
          created_at: string
          generation_token: string | null
          hash: string
          last_error: string | null
          lease_until: string | null
          lesson_id: string
          state: string
          storage_path: string
          version: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bytes?: number | null
          created_at?: string
          generation_token?: string | null
          hash: string
          last_error?: string | null
          lease_until?: string | null
          lesson_id: string
          state?: string
          storage_path: string
          version: string
        }
        Update: {
          attempts?: number
          bytes?: number | null
          created_at?: string
          generation_token?: string | null
          hash?: string
          last_error?: string | null
          lease_until?: string | null
          lesson_id?: string
          state?: string
          storage_path?: string
          version?: string
        }
        Relationships: []
      }
      classroom_live_settings: {
        Row: {
          id: boolean
          live_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          live_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          live_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      classroom_members: {
        Row: {
          classroom_id: string
          display_name: string
          joined_at: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          classroom_id: string
          display_name?: string
          joined_at?: string
          student_id: string
        }
        Update: {
          classroom_id?: string
          display_name?: string
          joined_at?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "classroom_members_classroom_id_fkey"
            columns: ["classroom_id"]
            isOneToOne: false
            referencedRelation: "classrooms"
            referencedColumns: ["id"]
          },
        ]
      }
      classroom_progress: {
        Row: {
          audio_offset: number
          completed: number[]
          cursor: number
          lesson_id: string
          revision: number
          updated_at: string
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          audio_offset?: number
          completed?: number[]
          cursor?: number
          lesson_id: string
          revision?: number
          updated_at?: string
          user_id: string
          version: string
        }
        Update: {
          audio_offset?: number
          completed?: number[]
          cursor?: number
          lesson_id?: string
          revision?: number
          updated_at?: string
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      classroom_publications: {
        Row: {
          audio_versions: string[] | null
          content_hash: string
          lesson_id: string
          narration: Json | null
          reviewed_at: string
          reviewed_by: string
          version: string
        }
        ComputedFields: never
        Insert: {
          audio_versions?: string[] | null
          content_hash: string
          lesson_id: string
          narration?: Json | null
          reviewed_at?: string
          reviewed_by: string
          version: string
        }
        Update: {
          audio_versions?: string[] | null
          content_hash?: string
          lesson_id?: string
          narration?: Json | null
          reviewed_at?: string
          reviewed_by?: string
          version?: string
        }
        Relationships: []
      }
      classroom_script_drafts: {
        Row: {
          lesson_id: string
          narration: NonNullable<Json>
          prepared_revision: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewed_narration: Json | null
          reviewed_revision: string | null
          revision: string
          saved_at: string
          saved_by: string
        }
        ComputedFields: never
        Insert: {
          lesson_id: string
          narration: NonNullable<Json>
          prepared_revision?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_narration?: Json | null
          reviewed_revision?: string | null
          revision?: string
          saved_at?: string
          saved_by: string
        }
        Update: {
          lesson_id?: string
          narration?: NonNullable<Json>
          prepared_revision?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewed_narration?: Json | null
          reviewed_revision?: string | null
          revision?: string
          saved_at?: string
          saved_by?: string
        }
        Relationships: []
      }
      classrooms: {
        Row: {
          code: string
          created_at: string
          id: string
          name: string
          subject: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          name: string
          subject?: string
          teacher_id: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          name?: string
          subject?: string
          teacher_id?: string
        }
        Relationships: []
      }
      daily_class_completions: {
        Row: {
          completed_on: string
          created_at: string
          grade: number
          plan_version: string
          session_index: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_on?: string
          created_at?: string
          grade: number
          plan_version: string
          session_index: number
          user_id: string
        }
        Update: {
          completed_on?: string
          created_at?: string
          grade?: number
          plan_version?: string
          session_index?: number
          user_id?: string
        }
        Relationships: []
      }
      exam_generations: {
        Row: {
          created_at: string
          id: string
          paper: NonNullable<Json>
          unit: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          paper: NonNullable<Json>
          unit: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          paper?: NonNullable<Json>
          unit?: number
          user_id?: string
        }
        Relationships: []
      }
      exam_submissions: {
        Row: {
          created_at: string
          id: string
          image_paths: string[]
          page_count: number
          paper_title: string | null
          result: Json | null
          score: number | null
          total_marks: number | null
          unit: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          image_paths?: string[]
          page_count?: number
          paper_title?: string | null
          result?: Json | null
          score?: number | null
          total_marks?: number | null
          unit?: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          image_paths?: string[]
          page_count?: number
          paper_title?: string | null
          result?: Json | null
          score?: number | null
          total_marks?: number | null
          unit?: number
          user_id?: string
        }
        Relationships: []
      }
      exam_uploads: {
        Row: {
          created_at: string
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      grade11_grammar_audio: {
        Row: {
          attempts: number
          bytes: number
          content_type: string
          created_at: string
          hash: string
          hit_count: number
          last_error: string | null
          lease_until: string | null
          status: string
          storage_path: string | null
          unit: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bytes?: number
          content_type?: string
          created_at?: string
          hash: string
          hit_count?: number
          last_error?: string | null
          lease_until?: string | null
          status?: string
          storage_path?: string | null
          unit: number
          updated_at?: string
        }
        Update: {
          attempts?: number
          bytes?: number
          content_type?: string
          created_at?: string
          hash?: string
          hit_count?: number
          last_error?: string | null
          lease_until?: string | null
          status?: string
          storage_path?: string | null
          unit?: number
          updated_at?: string
        }
        Relationships: []
      }
      grade11_grammar_audio_stats: {
        Row: {
          day: string
          errors: number
          generated: number
          hits: number
          misses: number
        }
        ComputedFields: never
        Insert: {
          day?: string
          errors?: number
          generated?: number
          hits?: number
          misses?: number
        }
        Update: {
          day?: string
          errors?: number
          generated?: number
          hits?: number
          misses?: number
        }
        Relationships: []
      }
      grade11_speaking_requests: {
        Row: {
          claim: string
          created_at: string
          lease_until: string
          operation: string
          request_id: string
          session_id: string
          state: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          claim: string
          created_at?: string
          lease_until?: string
          operation: string
          request_id: string
          session_id: string
          state?: string
          user_id: string
        }
        Update: {
          claim?: string
          created_at?: string
          lease_until?: string
          operation?: string
          request_id?: string
          session_id?: string
          state?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grade11_speaking_requests_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "grade11_speaking_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      grade11_speaking_sessions: {
        Row: {
          created_at: string
          ended_at: string | null
          exercise: string | null
          expires_at: string | null
          feedback: Json | null
          history: NonNullable<Json>
          id: string
          latest_reply: Json | null
          practice_day: string
          revision: number
          started_at: string | null
          state: string
          unit: number
          user_id: string
          grade11_speaking_payload: Json | null
        }
        ComputedFields: "grade11_speaking_payload"
        Insert: {
          created_at?: string
          ended_at?: string | null
          exercise?: string | null
          expires_at?: string | null
          feedback?: Json | null
          history?: NonNullable<Json>
          id?: string
          latest_reply?: Json | null
          practice_day?: string
          revision?: number
          started_at?: string | null
          state?: string
          unit: number
          user_id: string
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          exercise?: string | null
          expires_at?: string | null
          feedback?: Json | null
          history?: NonNullable<Json>
          id?: string
          latest_reply?: Json | null
          practice_day?: string
          revision?: number
          started_at?: string | null
          state?: string
          unit?: number
          user_id?: string
        }
        Relationships: []
      }
      grade12_classroom_board_support: {
        Row: {
          clip_id: string
          narration_hash: string
          reviewed_at: string
          reviewed_by: string
          section: string
          support: NonNullable<Json>
          unit: number
        }
        ComputedFields: never
        Insert: {
          clip_id: string
          narration_hash: string
          reviewed_at?: string
          reviewed_by: string
          section: string
          support: NonNullable<Json>
          unit: number
        }
        Update: {
          clip_id?: string
          narration_hash?: string
          reviewed_at?: string
          reviewed_by?: string
          section?: string
          support?: NonNullable<Json>
          unit?: number
        }
        Relationships: [
          {
            foreignKeyName: "grade12_classroom_board_support_clip_id_fkey"
            columns: ["clip_id"]
            isOneToOne: false
            referencedRelation: "lesson_mp3_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      grade12_mistakes: {
        Row: {
          entry: NonNullable<Json>
          item_key: string
          updated_at: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          entry: NonNullable<Json>
          item_key: string
          updated_at: number
          user_id: string
        }
        Update: {
          entry?: NonNullable<Json>
          item_key?: string
          updated_at?: number
          user_id?: string
        }
        Relationships: []
      }
      grade12_study_jobs: {
        Row: {
          created_at: string
          plan: NonNullable<Json>
          study_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          plan: NonNullable<Json>
          study_date: string
          user_id: string
        }
        Update: {
          created_at?: string
          plan?: NonNullable<Json>
          study_date?: string
          user_id?: string
        }
        Relationships: []
      }
      grade12_study_settings: {
        Row: {
          enabled: boolean
          exam_date: string | null
          minutes: number
          reminder: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          exam_date?: string | null
          minutes?: number
          reminder?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          exam_date?: string | null
          minutes?: number
          reminder?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      grade12_telegram_codes: {
        Row: {
          digest: string
          expires_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          digest: string
          expires_at: string
          user_id: string
        }
        Update: {
          digest?: string
          expires_at?: string
          user_id?: string
        }
        Relationships: []
      }
      grade12_telegram_deliveries: {
        Row: {
          created_at: string
          kind: string
          period: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          period: string
          user_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          period?: string
          user_id?: string
        }
        Relationships: []
      }
      grade12_telegram_links: {
        Row: {
          chat_id: number
          linked_at: string
          reminders_enabled: boolean
          user_id: string
          weekly_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          linked_at?: string
          reminders_enabled?: boolean
          user_id: string
          weekly_enabled?: boolean
        }
        Update: {
          chat_id?: number
          linked_at?: string
          reminders_enabled?: boolean
          user_id?: string
          weekly_enabled?: boolean
        }
        Relationships: []
      }
      grade12_telegram_updates: {
        Row: {
          received_at: string
          update_id: number
        }
        ComputedFields: never
        Insert: {
          received_at?: string
          update_id: number
        }
        Update: {
          received_at?: string
          update_id?: number
        }
        Relationships: []
      }
      grammar_generated_questions: {
        Row: {
          batch: number
          created_at: string
          id: string
          questions: NonNullable<Json>
          section_id: string
          unit: number
        }
        ComputedFields: never
        Insert: {
          batch: number
          created_at?: string
          id?: string
          questions?: NonNullable<Json>
          section_id: string
          unit: number
        }
        Update: {
          batch?: number
          created_at?: string
          id?: string
          questions?: NonNullable<Json>
          section_id?: string
          unit?: number
        }
        Relationships: []
      }
      jarvis_tasks: {
        Row: {
          background_remaining: number
          background_until: string | null
          created_at: string
          events: NonNullable<Json>
          id: string
          items: NonNullable<Json>
          kind: string
          lease_token: string | null
          lease_until: string | null
          owner_id: string
          skill: string
          state: string
          unit: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          background_remaining?: number
          background_until?: string | null
          created_at?: string
          events?: NonNullable<Json>
          id?: string
          items?: NonNullable<Json>
          kind?: string
          lease_token?: string | null
          lease_until?: string | null
          owner_id: string
          skill: string
          state?: string
          unit: number
          updated_at?: string
        }
        Update: {
          background_remaining?: number
          background_until?: string | null
          created_at?: string
          events?: NonNullable<Json>
          id?: string
          items?: NonNullable<Json>
          kind?: string
          lease_token?: string | null
          lease_until?: string | null
          owner_id?: string
          skill?: string
          state?: string
          unit?: number
          updated_at?: string
        }
        Relationships: []
      }
      lesson_mp3_catalog: {
        Row: {
          approved_version: string | null
          authored_script: string | null
          created_at: string
          grade: number
          id: string
          lesson_id: string
          removed_from_lesson: boolean
          script_draft: string | null
          script_hash: string
          script_version: string
          section: string
          segment_id: string
          segment_order: number
          split_source: boolean
          unit: number
        }
        ComputedFields: never
        Insert: {
          approved_version?: string | null
          authored_script?: string | null
          created_at?: string
          grade: number
          id: string
          lesson_id: string
          removed_from_lesson?: boolean
          script_draft?: string | null
          script_hash: string
          script_version: string
          section: string
          segment_id: string
          segment_order: number
          split_source?: boolean
          unit: number
        }
        Update: {
          approved_version?: string | null
          authored_script?: string | null
          created_at?: string
          grade?: number
          id?: string
          lesson_id?: string
          removed_from_lesson?: boolean
          script_draft?: string | null
          script_hash?: string
          script_version?: string
          section?: string
          segment_id?: string
          segment_order?: number
          split_source?: boolean
          unit?: number
        }
        Relationships: [
          {
            foreignKeyName: "lesson_mp3_approved_fk"
            columns: ["approved_version"]
            isOneToOne: false
            referencedRelation: "lesson_mp3_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_mp3_control: {
        Row: {
          blocked_until: string | null
          id: number
          lease_until: string | null
          local_grade: number | null
          local_unit: number | null
          next_request_at: string | null
          provider_next: NonNullable<Json>
          vox_cloud_next: string | null
          vox_cloud_settings: NonNullable<Json>
          vox_fixed_waiting_until: string | null
          vox_tutor_streak: number
        }
        ComputedFields: never
        Insert: {
          blocked_until?: string | null
          id: number
          lease_until?: string | null
          local_grade?: number | null
          local_unit?: number | null
          next_request_at?: string | null
          provider_next?: NonNullable<Json>
          vox_cloud_next?: string | null
          vox_cloud_settings?: NonNullable<Json>
          vox_fixed_waiting_until?: string | null
          vox_tutor_streak?: number
        }
        Update: {
          blocked_until?: string | null
          id?: number
          lease_until?: string | null
          local_grade?: number | null
          local_unit?: number | null
          next_request_at?: string | null
          provider_next?: NonNullable<Json>
          vox_cloud_next?: string | null
          vox_cloud_settings?: NonNullable<Json>
          vox_fixed_waiting_until?: string | null
          vox_tutor_streak?: number
        }
        Relationships: []
      }
      lesson_mp3_events: {
        Row: {
          created_at: string
          detail: string | null
          http_status: number | null
          id: string
          input_tokens_estimate: number | null
          kind: string
          model: string | null
          provider: string | null
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          http_status?: number | null
          id?: string
          input_tokens_estimate?: number | null
          kind: string
          model?: string | null
          provider?: string | null
          version_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          http_status?: number | null
          id?: string
          input_tokens_estimate?: number | null
          kind?: string
          model?: string | null
          provider?: string | null
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lesson_mp3_events_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "lesson_mp3_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_mp3_jobs: {
        Row: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }
        ComputedFields: never
        Insert: {
          allow_generation?: boolean
          asset_token?: string | null
          attempts?: number
          clip_id: string
          created_at?: string
          engine?: string
          id?: string
          lease_until?: string | null
          progress?: number
          regenerate?: boolean
          state?: string
          token?: string | null
          updated_at?: string
          version_id: string
          vox_cloud_settings?: Json | null
        }
        Update: {
          allow_generation?: boolean
          asset_token?: string | null
          attempts?: number
          clip_id?: string
          created_at?: string
          engine?: string
          id?: string
          lease_until?: string | null
          progress?: number
          regenerate?: boolean
          state?: string
          token?: string | null
          updated_at?: string
          version_id?: string
          vox_cloud_settings?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "lesson_mp3_jobs_clip_id_fkey"
            columns: ["clip_id"]
            isOneToOne: false
            referencedRelation: "lesson_mp3_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_mp3_jobs_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: true
            referencedRelation: "lesson_mp3_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_mp3_versions: {
        Row: {
          audio_deleted_at: string | null
          bytes: number
          clip_id: string
          created_at: string
          created_by: string | null
          duration: number | null
          format: string
          id: string
          last_error: string | null
          model: string | null
          provider: string | null
          raw_bytes: number
          raw_path: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          script_hash: string
          script_text: string | null
          script_version: string
          status: string
          storage_path: string | null
          updated_at: string
          voice: string
        }
        ComputedFields: never
        Insert: {
          audio_deleted_at?: string | null
          bytes?: number
          clip_id: string
          created_at?: string
          created_by?: string | null
          duration?: number | null
          format?: string
          id?: string
          last_error?: string | null
          model?: string | null
          provider?: string | null
          raw_bytes?: number
          raw_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          script_hash: string
          script_text?: string | null
          script_version: string
          status?: string
          storage_path?: string | null
          updated_at?: string
          voice?: string
        }
        Update: {
          audio_deleted_at?: string | null
          bytes?: number
          clip_id?: string
          created_at?: string
          created_by?: string | null
          duration?: number | null
          format?: string
          id?: string
          last_error?: string | null
          model?: string | null
          provider?: string | null
          raw_bytes?: number
          raw_path?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          script_hash?: string
          script_text?: string | null
          script_version?: string
          status?: string
          storage_path?: string | null
          updated_at?: string
          voice?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_mp3_versions_clip_id_fkey"
            columns: ["clip_id"]
            isOneToOne: false
            referencedRelation: "lesson_mp3_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_section_completions: {
        Row: {
          completed_at: string
          grade: number
          skill: string
          unit: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          grade: number
          skill: string
          unit: number
          user_id?: string
        }
        Update: {
          completed_at?: string
          grade?: number
          skill?: string
          unit?: number
          user_id?: string
        }
        Relationships: []
      }
      mock_exam_verified_submissions: {
        Row: {
          paper_id: string
          submitted_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          paper_id: string
          submitted_at?: string
          user_id: string
        }
        Update: {
          paper_id?: string
          submitted_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mock_exam_verified_submissions_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: true
            referencedRelation: "exam_generations"
            referencedColumns: ["id"]
          },
        ]
      }
      native_chalk_cache: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          cache_key: string
          lease_token: string | null
          lease_until: string | null
          payload: Json | null
          state: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          cache_key: string
          lease_token?: string | null
          lease_until?: string | null
          payload?: Json | null
          state: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          cache_key?: string
          lease_token?: string | null
          lease_until?: string | null
          payload?: Json | null
          state?: string
        }
        Relationships: []
      }
      past_paper_drafts: {
        Row: {
          created_at: string
          created_by: string
          exam_year: number
          grade: number
          id: string
          paper_code: string
          paper_type: string
          payload: NonNullable<Json>
          published_at: string | null
          region: string
          reviewed_at: string | null
          reviewed_by: string | null
          revision: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          exam_year: number
          grade: number
          id?: string
          paper_code: string
          paper_type: string
          payload: NonNullable<Json>
          published_at?: string | null
          region: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          exam_year?: number
          grade?: number
          id?: string
          paper_code?: string
          paper_type?: string
          payload?: NonNullable<Json>
          published_at?: string | null
          region?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
        }
        Relationships: []
      }
      payment_settings: {
        Row: {
          account_name: string | null
          contact: string | null
          exam_packages: NonNullable<Json>
          id: number
          kpay: string | null
          packages: NonNullable<Json>
          updated_at: string
          wavepay: string | null
        }
        ComputedFields: never
        Insert: {
          account_name?: string | null
          contact?: string | null
          exam_packages?: NonNullable<Json>
          id: number
          kpay?: string | null
          packages?: NonNullable<Json>
          updated_at?: string
          wavepay?: string | null
        }
        Update: {
          account_name?: string | null
          contact?: string | null
          exam_packages?: NonNullable<Json>
          id?: number
          kpay?: string | null
          packages?: NonNullable<Json>
          updated_at?: string
          wavepay?: string | null
        }
        Relationships: []
      }
      practice_attempts: {
        Row: {
          answer: string
          correct: boolean
          id: string
          question_key: string
          skill: string
          unit: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string
          correct?: boolean
          id?: string
          question_key: string
          skill: string
          unit: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          answer?: string
          correct?: boolean
          id?: string
          question_key?: string
          skill?: string
          unit?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          last_seen_at: string
          status: string
          suspended_until: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          last_seen_at?: string
          status?: string
          suspended_until?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          last_seen_at?: string
          status?: string
          suspended_until?: string | null
        }
        Relationships: []
      }
      speaking_sessions: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          turns: number
          unit: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          turns?: number
          unit: number
          user_id?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          turns?: number
          unit?: number
          user_id?: string
        }
        Relationships: []
      }
      study_enrollments: {
        Row: {
          created_at: string
          grade: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade: number
          user_id: string
        }
        Update: {
          created_at?: string
          grade?: number
          user_id?: string
        }
        Relationships: []
      }
      support_messages: {
        Row: {
          body: string
          created_at: string
          from_admin: boolean
          id: string
          read_by_admin: boolean
          read_by_user: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          from_admin?: boolean
          id?: string
          read_by_admin?: boolean
          read_by_user?: boolean
          user_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          from_admin?: boolean
          id?: string
          read_by_admin?: boolean
          read_by_user?: boolean
          user_id?: string
        }
        Relationships: []
      }
      teacher_requests: {
        Row: {
          created_at: string
          id: string
          note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          school: string
          status: string
          subject: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          school?: string
          status?: string
          subject?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          school?: string
          status?: string
          subject?: string
          user_id?: string
        }
        Relationships: []
      }
      today_exam_bank: {
        Row: {
          config_key: string
          created_at: string
          fingerprint: string
          id: string
          paper: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          config_key: string
          created_at?: string
          fingerprint: string
          id?: string
          paper: NonNullable<Json>
        }
        Update: {
          config_key?: string
          created_at?: string
          fingerprint?: string
          id?: string
          paper?: NonNullable<Json>
        }
        Relationships: []
      }
      today_exam_bank_leases: {
        Row: {
          config_key: string
          expires_at: string
          owner: string
        }
        ComputedFields: never
        Insert: {
          config_key: string
          expires_at: string
          owner: string
        }
        Update: {
          config_key?: string
          expires_at?: string
          owner?: string
        }
        Relationships: []
      }
      topup_requests: {
        Row: {
          created_at: string
          credits: number
          id: string
          kind: string
          method: string
          price: number
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          txn_ref: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits: number
          id?: string
          kind?: string
          method: string
          price: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          txn_ref: string
          user_id?: string
        }
        Update: {
          created_at?: string
          credits?: number
          id?: string
          kind?: string
          method?: string
          price?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          txn_ref?: string
          user_id?: string
        }
        Relationships: []
      }
      tutor_chats: {
        Row: {
          created_at: string
          id: string
          messages: NonNullable<Json>
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          messages?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          messages?: NonNullable<Json>
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      tutor_usage: {
        Row: {
          day: string
          used: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          used?: number
          user_id: string
        }
        Update: {
          day?: string
          used?: number
          user_id?: string
        }
        Relationships: []
      }
      tutor_vox_events: {
        Row: {
          created_at: string
          elapsed_ms: number | null
          id: number
          kind: string
          owner_id: string
          reply_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          elapsed_ms?: number | null
          id?: never
          kind: string
          owner_id: string
          reply_id: string
        }
        Update: {
          created_at?: string
          elapsed_ms?: number | null
          id?: never
          kind?: string
          owner_id?: string
          reply_id?: string
        }
        Relationships: []
      }
      tutor_vox_jobs: {
        Row: {
          created_at: string
          deadline: string
          id: string
          owner_id: string
          reply_id: string
          retry_after: string | null
          state: string
          token: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deadline?: string
          id: string
          owner_id: string
          reply_id: string
          retry_after?: string | null
          state?: string
          token?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deadline?: string
          id?: string
          owner_id?: string
          reply_id?: string
          retry_after?: string | null
          state?: string
          token?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      tutor_wallets: {
        Row: {
          bonus_left: number
          exam_bonus_left: number
          scholarship: string
          scholarship_note: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bonus_left?: number
          exam_bonus_left?: number
          scholarship?: string
          scholarship_note?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          bonus_left?: number
          exam_bonus_left?: number
          scholarship?: string
          scholarship_note?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      unit_homework: {
        Row: {
          answers: NonNullable<Json>
          assigned_at: string
          course_version: string
          feedback: Json | null
          grade: number
          submitted_at: string | null
          unit: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          assigned_at?: string
          course_version: string
          feedback?: Json | null
          grade: number
          submitted_at?: string | null
          unit: number
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          assigned_at?: string
          course_version?: string
          feedback?: Json | null
          grade?: number
          submitted_at?: string | null
          unit?: number
          user_id?: string
        }
        Relationships: []
      }
      unit_section_learning: {
        Row: {
          answers: NonNullable<Json>
          completed_at: string | null
          content_hash: string
          course_version: string
          grade: number
          lesson_version: string
          practised: boolean
          skill: string
          unit: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          completed_at?: string | null
          content_hash: string
          course_version: string
          grade: number
          lesson_version: string
          practised?: boolean
          skill: string
          unit: number
          updated_at?: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          completed_at?: string | null
          content_hash?: string
          course_version?: string
          grade?: number
          lesson_version?: string
          practised?: boolean
          skill?: string
          unit?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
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
      academy_array_key: { Args: { value: Json }; Returns: string }
      academy_exam_questions: { Args: { value: Json }; Returns: Json }
      academy_learning_account: { Args: { p_user: string }; Returns: boolean }
      academy_learning_pull: {
        Args: { p_cursor?: number; p_user: string }
        Returns: {
          data: Json
          deleted: boolean
          kind: string
          record_id: string
          revision: number
        }[]
      }
      academy_learning_push: {
        Args: { p_operations: Json; p_user: string }
        Returns: Json
      }
      academy_project_learning: {
        Args: { p_data: Json; p_id: string; p_kind: string; p_user: string }
        Returns: undefined
      }
      academy_sync_classroom: {
        Args: {
          p_completed: number[]
          p_cursor: number
          p_lesson: string
          p_offset: number
          p_operation: string
          p_revision: number
          p_steps: number
          p_user: string
          p_version: string
        }
        Returns: Json
      }
      admin_account_summaries: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_exam_credit: {
        Args: { _add: number; _user: string }
        Returns: undefined
      }
      admin_review_teacher: {
        Args: { _approve: boolean; _id: string }
        Returns: undefined
      }
      admin_review_topup: {
        Args: { _approve: boolean; _id: string }
        Returns: undefined
      }
      admin_tutor_update: {
        Args: { _add_bonus: number; _scholarship: string; _user: string }
        Returns: undefined
      }
      claim_class_exam_ai: {
        Args: { _attempt: string; _force?: boolean }
        Returns: boolean
      }
      claim_classroom_audio: {
        Args: {
          p_hash: string
          p_lesson: string
          p_path: string
          p_version: string
        }
        Returns: boolean
      }
      claim_classroom_audio_lease: {
        Args: {
          p_hash: string
          p_lesson: string
          p_path: string
          p_token: string
          p_version: string
        }
        Returns: boolean
      }
      claim_grade12_telegram_code: {
        Args: { p_chat: number; p_digest: string }
        Returns: boolean
      }
      claim_today_exam_bank: {
        Args: { p_key: string; p_owner: string }
        Returns: boolean
      }
      class_chat: {
        Args: { _cid: string; _peer: string }
        Returns: {
          body: string
          created_at: string
          id: string
          is_teacher: boolean
          sender_id: string
          sender_name: string
        }[]
      }
      class_chat_mark_read: {
        Args: { _cid: string; _thread: string }
        Returns: undefined
      }
      class_chat_send: {
        Args: { _body: string; _cid: string; _peer: string }
        Returns: string
      }
      class_chat_unread: {
        Args: { _cid: string }
        Returns: {
          thread: string
          unread: number
        }[]
      }
      class_exam_grade: {
        Args: {
          _attempt: string
          _feedback: string
          _result: Json
          _score: number
          _total: number
        }
        Returns: undefined
      }
      class_exam_open: { Args: { _aid: string }; Returns: Json }
      class_exam_roster: {
        Args: { _aid: string }
        Returns: {
          attempt_id: string
          display_name: string
          graded_at: string
          image_paths: string[]
          result: Json
          score: number
          started_at: string
          student_id: string
          submitted_at: string
          teacher_feedback: string
          total_marks: number
        }[]
      }
      class_exam_submit: {
        Args: { _aid: string; _paths: string[] }
        Returns: undefined
      }
      class_feed: {
        Args: { _cid: string }
        Returns: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          is_teacher: boolean
        }[]
      }
      classroom_roster: {
        Args: { _cid: string }
        Returns: {
          avatar_url: string
          email: string
          full_name: string
          joined_at: string
          student_id: string
        }[]
      }
      classroom_roster_named: {
        Args: { _cid: string }
        Returns: {
          display_name: string
          email: string
          full_name: string
          joined_at: string
          student_id: string
        }[]
      }
      classroom_teaching_audio: {
        Args: {
          p_clips: Json
          p_hash: string
          p_lesson: string
          p_publish: boolean
          p_revision: string
          p_version: string
        }
        Returns: Json
      }
      consume_tutor_message: { Args: Record<PropertyKey, never>; Returns: Json }
      create_classroom: {
        Args: { _name: string; _subject: string }
        Returns: {
          code: string
          created_at: string
          id: string
          name: string
          subject: string
          teacher_id: string
        }
        SetofOptions: {
          from: "*"
          to: "classrooms"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      exam_quota: { Args: Record<PropertyKey, never>; Returns: Json }
      finish_daily_class: {
        Args: {
          p_end: number
          p_grade: number
          p_lesson: string
          p_lesson_version: string
          p_session: number
          p_start: number
          p_user: string
          p_version: string
        }
        Returns: Json
      }
      grade11_audio_claim: {
        Args: { p_hash: string; p_unit: number }
        Returns: string
      }
      grade11_audio_stat: {
        Args: { p_hash?: string; p_kind: string }
        Returns: undefined
      }
      grade11_speaking_complete: {
        Args: {
          p_claim: string
          p_history: Json
          p_reply: Json
          p_request: string
          p_success: boolean
        }
        Returns: Json
      }
      grade11_speaking_end: { Args: { p_session: string }; Returns: Json }
      grade11_speaking_payload: {
        Args: {
          s: Omit<
            Database["public"]["Tables"]["grade11_speaking_sessions"]["Row"],
            Database["public"]["Tables"]["grade11_speaking_sessions"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      grade11_speaking_prepare: {
        Args: {
          p_claim: string
          p_exercise: string
          p_operation: string
          p_request: string
          p_revision: number
          p_session: string
          p_unit: number
        }
        Returns: Json
      }
      grade11_speaking_status: { Args: { p_unit: number }; Returns: Json }
      grade11_speaking_validate: {
        Args: { p_session: string; p_unit: number }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_active_ai_account: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_class_member: { Args: { _cid: string }; Returns: boolean }
      is_class_teacher: { Args: { _cid: string }; Returns: boolean }
      is_main_admin: { Args: { _user_id: string }; Returns: boolean }
      jarvis_worker_admin_allowed: {
        Args: { p_owner: string }
        Returns: boolean
      }
      join_classroom: { Args: { _code: string }; Returns: string }
      join_classroom_named: {
        Args: { _code: string; _name: string }
        Returns: string
      }
      lesson_mp3_add_teaching_clip: {
        Args: {
          p_grade: number
          p_script: string
          p_section: string
          p_unit: number
        }
        Returns: string
      }
      lesson_mp3_approve_selection: {
        Args: { p_user: string; p_versions: string[] }
        Returns: undefined
      }
      lesson_mp3_backoff: {
        Args: {
          p_job: string
          p_provider: string
          p_seconds: number
          p_token: string
        }
        Returns: boolean
      }
      lesson_mp3_checkpoint: {
        Args: { p_job: string; p_patch: Json; p_token: string }
        Returns: boolean
      }
      lesson_mp3_claim: {
        Args: Record<PropertyKey, never>
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_claim_cloud: {
        Args: { p_clips: string[] }
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_claim_selection: {
        Args: { p_clips: string[] }
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_delete_audio: {
        Args: { p_user: string; p_version: string }
        Returns: Json
      }
      lesson_mp3_dequeue_section: {
        Args: {
          p_clip?: string
          p_grade: number
          p_section: string
          p_unit: number
        }
        Returns: number
      }
      lesson_mp3_enqueue: {
        Args: { p_clip: string; p_regenerate?: boolean; p_user: string }
        Returns: string
      }
      lesson_mp3_enqueue_draft: {
        Args: { p_clip: string; p_script: string; p_user: string }
        Returns: string
      }
      lesson_mp3_import: {
        Args: {
          p_bytes?: number
          p_clip: string
          p_compiled_script: string
          p_duration?: number
          p_hash: string
          p_reviewed_script?: string
          p_user?: string
          p_version?: string
        }
        Returns: Json
      }
      lesson_mp3_insert_teaching_clip: {
        Args: {
          p_anchor: string
          p_grade: number
          p_script: string
          p_section: string
          p_side: string
          p_unit: number
        }
        Returns: string
      }
      lesson_mp3_link_backup: { Args: { p_version: string }; Returns: boolean }
      lesson_mp3_local_claim: {
        Args: Record<PropertyKey, never>
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_local_claim_scoped: {
        Args: Record<PropertyKey, never>
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_local_enqueue: {
        Args: {
          p_clip: string
          p_regenerate: boolean
          p_script?: string
          p_user: string
        }
        Returns: string
      }
      lesson_mp3_local_expire: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      lesson_mp3_local_requeue: {
        Args: { p_generate: boolean; p_version: string }
        Returns: boolean
      }
      lesson_mp3_local_step: {
        Args: {
          p_job: string
          p_patch?: Json
          p_progress?: number
          p_stage: string
          p_token: string
        }
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_regenerate: {
        Args: { p_clip: string; p_engine: string; p_user: string }
        Returns: string
      }
      lesson_mp3_reserve: {
        Args: {
          p_daily: number
          p_interval: number
          p_job: string
          p_model: string
          p_provider: string
          p_token: string
          p_tokens: number
          p_tpm: number
        }
        Returns: Json
      }
      lesson_mp3_review: {
        Args: { p_action: string; p_user: string; p_version: string }
        Returns: undefined
      }
      lesson_mp3_split_teaching_clip: {
        Args: { p_clip: string; p_first: string; p_second: string }
        Returns: string
      }
      lesson_mp3_split_teaching_clip_parts: {
        Args: { p_clip: string; p_parts: string[] }
        Returns: string
      }
      lesson_mp3_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      lesson_mp3_vox_cloud_claim: {
        Args: { p_clips?: string[] }
        Returns: {
          allow_generation: boolean
          asset_token: string | null
          attempts: number
          clip_id: string
          created_at: string
          engine: string
          id: string
          lease_until: string | null
          progress: number
          regenerate: boolean
          state: string
          token: string | null
          updated_at: string
          version_id: string
          vox_cloud_settings: Json | null
        }[]
        SetofOptions: {
          from: "*"
          to: "lesson_mp3_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lesson_mp3_vox_cloud_enqueue: {
        Args: { p_clip: string; p_regenerate: boolean; p_user: string }
        Returns: string
      }
      lesson_mp3_vox_cloud_requeue: {
        Args: { p_generate: boolean; p_version: string }
        Returns: boolean
      }
      lesson_mp3_vox_cloud_reserve: {
        Args: { p_daily: number; p_job: string; p_token: string }
        Returns: boolean
      }
      lesson_mp3_vox_cloud_step: {
        Args: { p_job: string; p_patch: Json; p_token: string }
        Returns: boolean
      }
      merge_grade12_mistake: { Args: { p_entry: Json }; Returns: undefined }
      mm_today: { Args: Record<PropertyKey, never>; Returns: string }
      mock_exam_papers: {
        Args: {
          p_after?: string
          p_config?: string
          p_id?: string
          p_limit?: number
          p_since?: string
          p_unit?: number
        }
        Returns: Json[]
      }
      my_access: { Args: Record<PropertyKey, never>; Returns: Json }
      my_classes: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          id: string
          joined_at: string
          name: string
          subject: string
          teacher_name: string
        }[]
      }
      my_name: { Args: Record<PropertyKey, never>; Returns: string }
      native_chalk_claim: {
        Args: { p_key: string; p_token: string }
        Returns: boolean
      }
      native_chalk_publish: {
        Args: { p_admin: string; p_key: string; p_voice_keys: string[] }
        Returns: boolean
      }
      record_exam_generation: {
        Args: { _paper: Json; _unit: number }
        Returns: Json
      }
      request_scholarship: { Args: { _note: string }; Returns: undefined }
      request_teacher_role: {
        Args: { _note: string; _school: string; _subject: string }
        Returns: undefined
      }
      reserve_ai_credit: {
        Args: { p_operation: string; p_request: string; p_user: string }
        Returns: Json
      }
      save_classroom_progress: {
        Args: {
          p_completed: number[]
          p_cursor: number
          p_lesson: string
          p_offset: number
          p_revision: number
          p_steps: number
          p_user: string
          p_version: string
        }
        Returns: Json
      }
      save_grade12_unit1_section: {
        Args: {
          p_answers: Json
          p_finish: boolean
          p_hash: string
          p_lesson_version: string
          p_practised: boolean
          p_skill: string
          p_steps: number
          p_user: string
        }
        Returns: Json
      }
      save_unit_section: {
        Args: {
          p_answers: Json
          p_finish: boolean
          p_hash: string
          p_lesson_version: string
          p_practised: boolean
          p_skill: string
          p_user: string
        }
        Returns: Json
      }
      set_member_name: {
        Args: { _cid: string; _name: string; _sid: string }
        Returns: undefined
      }
      set_my_name: { Args: { _name: string }; Returns: undefined }
      settle_ai_credit: {
        Args: { p_request: string; p_success: boolean; p_user: string }
        Returns: undefined
      }
      speaking_turn: { Args: { p_session: string }; Returns: Json }
      speaking_unit_status: { Args: { p_unit: number }; Returns: Json }
      start_speaking_session: { Args: { p_unit: number }; Returns: Json }
      strip_answers: { Args: { j: Json }; Returns: Json }
      tutor_quota: { Args: Record<PropertyKey, never>; Returns: Json }
      tutor_vox_admin: {
        Args: { p_cancel?: boolean; p_settings?: Json }
        Returns: Json
      }
      tutor_vox_claim: {
        Args: {
          p_id: string
          p_owner: string
          p_reply: string
          p_resume: boolean
        }
        Returns: Json
      }
      tutor_vox_finish: {
        Args: {
          p_backoff: number
          p_elapsed: number
          p_id: string
          p_safe_retry: boolean
          p_success: boolean
          p_token: string
        }
        Returns: boolean
      }
      tutor_vox_reserve: {
        Args: {
          p_daily: number
          p_id: string
          p_retry: boolean
          p_token: string
          p_user_daily: number
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "student" | "teacher"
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
      app_role: ["admin", "student", "teacher"],
    },
  },
} as const
