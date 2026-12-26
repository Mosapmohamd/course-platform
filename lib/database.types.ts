export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      activities: {
        Row: {
          accepts_files: boolean;
          accepts_text: boolean;
          archived_at: string | null;
          created_at: string;
          id: string;
          instructions: string;
          kind: string;
          lesson_id: string;
          max_points: number;
          position: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          accepts_files?: boolean;
          accepts_text?: boolean;
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          instructions?: string;
          kind: string;
          lesson_id: string;
          max_points?: number;
          position?: number;
          title: string;
        };
        Update: {
          accepts_files?: boolean;
          accepts_text?: boolean;
          archived_at?: string | null;
          created_at?: string;
          id?: string;
          instructions?: string;
          kind?: string;
          lesson_id?: string;
          max_points?: number;
          position?: number;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activities_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance: {
        Row: {
          marked_at: string;
          session_id: string;
          source: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          marked_at?: string;
          session_id: string;
          source: string;
          status: string;
          user_id: string;
        };
        Update: {
          marked_at?: string;
          session_id?: string;
          source?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance_windows: {
        Row: {
          closes_at: string;
          code: string;
          id: string;
          opens_at: string;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          closes_at: string;
          code: string;
          id?: string;
          opens_at?: string;
          session_id: string;
        };
        Update: {
          closes_at?: string;
          code?: string;
          id?: string;
          opens_at?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_windows_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      cohorts: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          join_code: string;
          join_open: boolean;
          meet_url: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          join_code: string;
          join_open?: boolean;
          meet_url: string;
          name: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          join_code?: string;
          join_open?: boolean;
          meet_url?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cohorts_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      courses: {
        Row: {
          archived_at: string | null;
          created_at: string;
          description: string;
          id: string;
          owner_id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          description?: string;
          id?: string;
          owner_id: string;
          title: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          description?: string;
          id?: string;
          owner_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "courses_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      enrollments: {
        Row: {
          cohort_id: string;
          id: string;
          joined_at: string;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cohort_id: string;
          id?: string;
          joined_at?: string;
          status?: string;
          user_id: string;
        };
        Update: {
          cohort_id?: string;
          id?: string;
          joined_at?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enrollments_cohort_id_fkey";
            columns: ["cohort_id"];
            isOneToOne: false;
            referencedRelation: "cohorts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enrollments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      grades: {
        Row: {
          feedback: string;
          graded_at: string;
          points: number;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          feedback?: string;
          graded_at?: string;
          points: number;
          submission_id: string;
        };
        Update: {
          feedback?: string;
          graded_at?: string;
          points?: number;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "grades_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: true;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      lessons: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          position: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          position?: number;
          title: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          position?: number;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      materials: {
        Row: {
          created_at: string;
          file_name: string | null;
          id: string;
          kind: string;
          lesson_id: string;
          mime_type: string | null;
          position: number;
          storage_path: string | null;
          title: string;
          url: string | null;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          file_name?: string | null;
          id?: string;
          kind: string;
          lesson_id: string;
          mime_type?: string | null;
          position?: number;
          storage_path?: string | null;
          title: string;
          url?: string | null;
          visibility?: string;
        };
        Update: {
          created_at?: string;
          file_name?: string | null;
          id?: string;
          kind?: string;
          lesson_id?: string;
          mime_type?: string | null;
          position?: number;
          storage_path?: string | null;
          title?: string;
          url?: string | null;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "materials_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string;
          full_name: string;
          id: string;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          full_name: string;
          id: string;
          role?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          full_name?: string;
          id?: string;
          role?: string;
        };
        Relationships: [];
      };
      session_activities: {
        Row: {
          activity_id: string;
          closed_at: string | null;
          due_at: string | null;
          id: string;
          opened_at: string;
          session_id: string;
        };
        ComputedFields: never;
        Insert: {
          activity_id: string;
          closed_at?: string | null;
          due_at?: string | null;
          id?: string;
          opened_at?: string;
          session_id: string;
        };
        Update: {
          activity_id?: string;
          closed_at?: string | null;
          due_at?: string | null;
          id?: string;
          opened_at?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_activities_activity_id_fkey";
            columns: ["activity_id"];
            isOneToOne: false;
            referencedRelation: "activities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_activities_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      sessions: {
        Row: {
          cohort_id: string;
          created_at: string;
          ends_at: string;
          id: string;
          lesson_id: string;
          meet_url: string | null;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          cohort_id: string;
          created_at?: string;
          ends_at: string;
          id?: string;
          lesson_id: string;
          meet_url?: string | null;
          starts_at: string;
        };
        Update: {
          cohort_id?: string;
          created_at?: string;
          ends_at?: string;
          id?: string;
          lesson_id?: string;
          meet_url?: string | null;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sessions_cohort_id_fkey";
            columns: ["cohort_id"];
            isOneToOne: false;
            referencedRelation: "cohorts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessions_lesson_id_fkey";
            columns: ["lesson_id"];
            isOneToOne: false;
            referencedRelation: "lessons";
            referencedColumns: ["id"];
          },
        ];
      };
      submission_files: {
        Row: {
          id: string;
          name: string;
          size_bytes: number;
          storage_path: string;
          submission_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          name: string;
          size_bytes: number;
          storage_path: string;
          submission_id: string;
        };
        Update: {
          id?: string;
          name?: string;
          size_bytes?: number;
          storage_path?: string;
          submission_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "submission_files_submission_id_fkey";
            columns: ["submission_id"];
            isOneToOne: false;
            referencedRelation: "submissions";
            referencedColumns: ["id"];
          },
        ];
      };
      submissions: {
        Row: {
          body: string;
          id: string;
          is_late: boolean;
          session_activity_id: string;
          submitted_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          id?: string;
          is_late?: boolean;
          session_activity_id: string;
          submitted_at?: string;
          user_id: string;
        };
        Update: {
          body?: string;
          id?: string;
          is_late?: boolean;
          session_activity_id?: string;
          submitted_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "submissions_session_activity_id_fkey";
            columns: ["session_activity_id"];
            isOneToOne: false;
            referencedRelation: "session_activities";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "submissions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      join_cohort: { Args: { p_code: string }; Returns: string };
      mark_attendance: { Args: { p_code: string; p_session_id: string }; Returns: string };
      session_pulse: { Args: { p_session_id: string }; Returns: string };
      submit_work: {
        Args: { p_body: string; p_files: Json; p_session_activity_id: string };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
