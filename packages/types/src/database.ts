export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      attendance_corrections: {
        Row: {
          attendance_date: string;
          created_at: string;
          id: string;
          new_note: string | null;
          new_overtime_hours: number;
          new_status: string;
          old_note: string | null;
          old_overtime_hours: number;
          old_status: string;
          org_id: string;
          proposed_by: string;
          reason: string;
          review_reason: string | null;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          site_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          attendance_date: string;
          created_at?: string;
          id?: string;
          new_note?: string | null;
          new_overtime_hours?: number;
          new_status: string;
          old_note?: string | null;
          old_overtime_hours: number;
          old_status: string;
          org_id: string;
          proposed_by?: string;
          reason: string;
          review_reason?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id: string;
          worker_id: string;
        };
        Update: {
          attendance_date?: string;
          created_at?: string;
          id?: string;
          new_note?: string | null;
          new_overtime_hours?: number;
          new_status?: string;
          old_note?: string | null;
          old_overtime_hours?: number;
          old_status?: string;
          org_id?: string;
          proposed_by?: string;
          reason?: string;
          review_reason?: string | null;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_corrections_entry_fk";
            columns: ["site_id", "attendance_date", "worker_id"];
            isOneToOne: false;
            referencedRelation: "approved_attendance_days";
            referencedColumns: ["site_id", "work_date", "worker_id"];
          },
          {
            foreignKeyName: "attendance_corrections_entry_fk";
            columns: ["site_id", "attendance_date", "worker_id"];
            isOneToOne: false;
            referencedRelation: "attendance_entries";
            referencedColumns: ["site_id", "attendance_date", "worker_id"];
          },
          {
            foreignKeyName: "attendance_corrections_entry_fk";
            columns: ["site_id", "attendance_date", "worker_id"];
            isOneToOne: false;
            referencedRelation: "attendance_month_entries";
            referencedColumns: ["site_id", "work_date", "worker_id"];
          },
          {
            foreignKeyName: "attendance_corrections_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_corrections_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_corrections_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_corrections_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      attendance_days: {
        Row: {
          attendance_date: string;
          created_at: string;
          id: string;
          org_id: string;
          recorded_by: string;
          review_reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          site_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attendance_date: string;
          created_at?: string;
          id?: string;
          org_id: string;
          recorded_by?: string;
          review_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id: string;
          status?: string;
        };
        Update: {
          attendance_date?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          recorded_by?: string;
          review_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      attendance_entries: {
        Row: {
          attendance_date: string;
          created_at: string;
          id: string;
          note: string | null;
          org_id: string;
          overtime_hours: number;
          recorded_by: string;
          site_id: string;
          status: string;
          updated_at: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          attendance_date: string;
          created_at?: string;
          id?: string;
          note?: string | null;
          org_id: string;
          overtime_hours?: number;
          recorded_by?: string;
          site_id: string;
          status: string;
          updated_at?: string;
          worker_id: string;
        };
        Update: {
          attendance_date?: string;
          created_at?: string;
          id?: string;
          note?: string | null;
          org_id?: string;
          overtime_hours?: number;
          recorded_by?: string;
          site_id?: string;
          status?: string;
          updated_at?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_entries_day_fk";
            columns: ["org_id", "site_id", "attendance_date"];
            isOneToOne: false;
            referencedRelation: "attendance_days";
            referencedColumns: ["org_id", "site_id", "attendance_date"];
          },
          {
            foreignKeyName: "attendance_entries_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_entries_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      audit_log: {
        Row: {
          actor_id: string | null;
          id: number;
          new_data: Json | null;
          occurred_at: string;
          old_data: Json | null;
          operation: string;
          org_id: string | null;
          row_id: string;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          id?: never;
          new_data?: Json | null;
          occurred_at?: string;
          old_data?: Json | null;
          operation: string;
          org_id?: string | null;
          row_id: string;
          table_name: string;
        };
        Update: {
          actor_id?: string | null;
          id?: never;
          new_data?: Json | null;
          occurred_at?: string;
          old_data?: Json | null;
          operation?: string;
          org_id?: string | null;
          row_id?: string;
          table_name?: string;
        };
        Relationships: [];
      };
      cash_entries: {
        Row: {
          amount_paise: number;
          category: string;
          created_at: string;
          entry_date: string;
          head: string | null;
          id: string;
          note: string | null;
          org_id: string;
          quantity: number | null;
          rate_paise: number | null;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          category: string;
          created_at?: string;
          entry_date: string;
          head?: string | null;
          id?: string;
          note?: string | null;
          org_id: string;
          quantity?: number | null;
          rate_paise?: number | null;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
          source?: string;
        };
        Update: {
          amount_paise?: number;
          category?: string;
          created_at?: string;
          entry_date?: string;
          head?: string | null;
          id?: string;
          note?: string | null;
          org_id?: string;
          quantity?: number | null;
          rate_paise?: number | null;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_entries_reverses_fk";
            columns: [
              "reverses_id",
              "site_id",
              "entry_date",
              "category",
              "amount_paise",
            ];
            isOneToOne: false;
            referencedRelation: "cash_entries";
            referencedColumns: [
              "id",
              "site_id",
              "entry_date",
              "category",
              "amount_paise",
            ];
          },
          {
            foreignKeyName: "cash_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "cash_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "cash_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "cash_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      daily_report_revisions: {
        Row: {
          blockers: string | null;
          edited_at: string;
          edited_by: string;
          headcount: number | null;
          id: string;
          next_day_plan: string | null;
          org_id: string;
          reason: string;
          report_id: string;
          revision_no: number;
          safety_incident: boolean;
          sent_back_at: string | null;
          sent_back_by: string | null;
          sent_back_reason: string | null;
          serious_blocker: boolean;
          site_id: string;
          work_done: string | null;
          work_quantities: Json | null;
        };
        ComputedFields: never;
        Insert: {
          blockers?: string | null;
          edited_at?: string;
          edited_by?: string;
          headcount?: number | null;
          id?: string;
          next_day_plan?: string | null;
          org_id: string;
          reason: string;
          report_id: string;
          revision_no: number;
          safety_incident: boolean;
          sent_back_at?: string | null;
          sent_back_by?: string | null;
          sent_back_reason?: string | null;
          serious_blocker: boolean;
          site_id: string;
          work_done?: string | null;
          work_quantities?: Json | null;
        };
        Update: {
          blockers?: string | null;
          edited_at?: string;
          edited_by?: string;
          headcount?: number | null;
          id?: string;
          next_day_plan?: string | null;
          org_id?: string;
          reason?: string;
          report_id?: string;
          revision_no?: number;
          safety_incident?: boolean;
          sent_back_at?: string | null;
          sent_back_by?: string | null;
          sent_back_reason?: string | null;
          serious_blocker?: boolean;
          site_id?: string;
          work_done?: string | null;
          work_quantities?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "daily_report_revisions_report_fk";
            columns: ["report_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "daily_report_status";
            referencedColumns: ["id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "daily_report_revisions_report_fk";
            columns: ["report_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "daily_reports";
            referencedColumns: ["id", "site_id", "org_id"];
          },
        ];
      };
      daily_reports: {
        Row: {
          author_id: string;
          blockers: string | null;
          created_at: string;
          edit_reason: string | null;
          headcount: number | null;
          id: string;
          next_day_plan: string | null;
          org_id: string;
          report_date: string;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          safety_incident: boolean;
          serious_blocker: boolean;
          site_id: string;
          status: string;
          submitted_at: string | null;
          submitted_by: string | null;
          updated_at: string;
          work_done: string | null;
          work_quantities: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string;
          blockers?: string | null;
          created_at?: string;
          edit_reason?: string | null;
          headcount?: number | null;
          id?: string;
          next_day_plan?: string | null;
          org_id: string;
          report_date: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          safety_incident?: boolean;
          serious_blocker?: boolean;
          site_id: string;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
          work_done?: string | null;
          work_quantities?: NonNullable<Json>;
        };
        Update: {
          author_id?: string;
          blockers?: string | null;
          created_at?: string;
          edit_reason?: string | null;
          headcount?: number | null;
          id?: string;
          next_day_plan?: string | null;
          org_id?: string;
          report_date?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          safety_incident?: boolean;
          serious_blocker?: boolean;
          site_id?: string;
          status?: string;
          submitted_at?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
          work_done?: string | null;
          work_quantities?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      edit_reviews: {
        Row: {
          audit_id: number;
          checked_at: string;
          checked_by: string;
          id: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          audit_id: number;
          checked_at?: string;
          checked_by?: string;
          id?: string;
          org_id: string;
        };
        Update: {
          audit_id?: number;
          checked_at?: string;
          checked_by?: string;
          id?: string;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "edit_reviews_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      invites: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
          created_by: string;
          email: string;
          expires_at: string;
          id: string;
          org_id: string;
          revoked_at: string | null;
          revoked_by: string | null;
          role: Database["public"]["Enums"]["app_role"];
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          created_by: string;
          email: string;
          expires_at: string;
          id?: string;
          org_id: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role: Database["public"]["Enums"]["app_role"];
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          created_at?: string;
          created_by?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          org_id?: string;
          revoked_at?: string | null;
          revoked_by?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      material_request_photos: {
        Row: {
          content_type: string;
          created_at: string;
          id: string;
          org_id: string;
          request_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          content_type: string;
          created_at?: string;
          id?: string;
          org_id: string;
          request_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by?: string;
        };
        Update: {
          content_type?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          request_id?: string;
          site_id?: string;
          size_bytes?: number;
          storage_path?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_request_photos_request_fk";
            columns: ["request_id", "site_id", "org_id"];
            isOneToOne: true;
            referencedRelation: "material_requests";
            referencedColumns: ["id", "site_id", "org_id"];
          },
        ];
      };
      material_request_receipts: {
        Row: {
          id: string;
          linked_at: string;
          linked_by: string;
          org_id: string;
          request_id: string;
          site_id: string;
          transaction_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          linked_at?: string;
          linked_by?: string;
          org_id: string;
          request_id: string;
          site_id: string;
          transaction_id: string;
        };
        Update: {
          id?: string;
          linked_at?: string;
          linked_by?: string;
          org_id?: string;
          request_id?: string;
          site_id?: string;
          transaction_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_request_receipts_request_fk";
            columns: ["request_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "material_requests";
            referencedColumns: ["id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "material_request_receipts_transaction_id_fkey";
            columns: ["transaction_id"];
            isOneToOne: true;
            referencedRelation: "material_transactions";
            referencedColumns: ["id"];
          },
        ];
      };
      material_requests: {
        Row: {
          id: string;
          material_id: string;
          needed_by: string | null;
          note: string | null;
          org_id: string;
          quantity: number;
          reason: string | null;
          requested_at: string;
          requested_by: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          site_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          material_id: string;
          needed_by?: string | null;
          note?: string | null;
          org_id: string;
          quantity: number;
          reason?: string | null;
          requested_at?: string;
          requested_by: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id: string;
          status?: string;
        };
        Update: {
          id?: string;
          material_id?: string;
          needed_by?: string | null;
          note?: string | null;
          org_id?: string;
          quantity?: number;
          reason?: string | null;
          requested_at?: string;
          requested_by?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_requests_material_fk";
            columns: ["material_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "material_alerts";
            referencedColumns: ["material_id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "material_requests_material_fk";
            columns: ["material_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "material_balances";
            referencedColumns: ["material_id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "material_requests_material_fk";
            columns: ["material_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id", "site_id", "org_id"];
          },
        ];
      };
      material_transactions: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          material_id: string;
          occurred_on: string;
          org_id: string;
          quantity: number;
          reason: string | null;
          recorded_by: string;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          material_id: string;
          occurred_on: string;
          org_id: string;
          quantity: number;
          reason?: string | null;
          recorded_by: string;
          site_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          material_id?: string;
          occurred_on?: string;
          org_id?: string;
          quantity?: number;
          reason?: string | null;
          recorded_by?: string;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "material_transactions_material_fk";
            columns: ["material_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "material_alerts";
            referencedColumns: ["material_id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "material_transactions_material_fk";
            columns: ["material_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "material_balances";
            referencedColumns: ["material_id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "material_transactions_material_fk";
            columns: ["material_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id", "site_id", "org_id"];
          },
        ];
      };
      subcontractors: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          name: string;
          org_id: string;
          phone: string | null;
          work_types: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name: string;
          org_id: string;
          phone?: string | null;
          work_types?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name?: string;
          org_id?: string;
          phone?: string | null;
          work_types?: string | null;
        };
        Relationships: [];
      };
      work_orders: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          org_id: string;
          quantity: number;
          site_id: string;
          subcontractor_id: string;
          unit: string;
          work_type: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          org_id: string;
          quantity: number;
          site_id: string;
          subcontractor_id: string;
          unit: string;
          work_type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          org_id?: string;
          quantity?: number;
          site_id?: string;
          subcontractor_id?: string;
          unit?: string;
          work_type?: string;
        };
        Relationships: [];
      };
      work_order_rates: {
        Row: {
          created_at: string;
          id: string;
          org_id: string;
          rate_paise: number;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          org_id: string;
          rate_paise: number;
          site_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          org_id?: string;
          rate_paise?: number;
          site_id?: string;
        };
        Relationships: [];
      };
      work_entries: {
        Row: {
          created_at: string;
          entry_date: string;
          id: string;
          note: string | null;
          org_id: string;
          quantity: number;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          work_order_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          entry_date: string;
          id?: string;
          note?: string | null;
          org_id: string;
          quantity: number;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
          work_order_id: string;
        };
        Update: {
          created_at?: string;
          entry_date?: string;
          id?: string;
          note?: string | null;
          org_id?: string;
          quantity?: number;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
          work_order_id?: string;
        };
        Relationships: [];
      };
      subcontractor_payments: {
        Row: {
          created_at: string;
          id: string;
          org_id: string;
          recorded_by: string;
          site_id: string;
          subcontractor_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          org_id: string;
          recorded_by: string;
          site_id: string;
          subcontractor_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          org_id?: string;
          recorded_by?: string;
          site_id?: string;
          subcontractor_id?: string;
        };
        Relationships: [];
      };
      work_entry_photos: {
        Row: {
          content_type: string;
          created_at: string;
          entry_id: string;
          id: string;
          org_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          content_type: string;
          created_at?: string;
          entry_id: string;
          id?: string;
          org_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by?: string;
        };
        Update: {
          content_type?: string;
          created_at?: string;
          entry_id?: string;
          id?: string;
          org_id?: string;
          site_id?: string;
          size_bytes?: number;
          storage_path?: string;
          uploaded_by?: string;
        };
        Relationships: [];
      };
      client_invoices: {
        Row: {
          cgst_paise: number;
          client_address: string;
          client_gstin: string | null;
          client_name: string;
          client_state: string;
          corrects_id: string | null;
          created_at: string;
          created_by: string;
          fy: string | null;
          gst_rate_bp: number;
          id: string;
          igst_paise: number;
          invoice_date: string;
          issued_at: string | null;
          issued_by: string | null;
          kind: string;
          number: string | null;
          org_id: string;
          round_off_paise: number;
          seller_address: string;
          seller_gstin: string | null;
          seller_name: string;
          seller_state: string;
          seq: number | null;
          sgst_paise: number;
          site_id: string;
          status: string;
          supply_state: string;
          taxable_paise: number;
          total_paise: number;
        };
        ComputedFields: never;
        Insert: {
          cgst_paise: number;
          client_address: string;
          client_gstin?: string | null;
          client_name: string;
          client_state: string;
          corrects_id?: string | null;
          created_at?: string;
          created_by: string;
          fy?: string | null;
          gst_rate_bp: number;
          id: string;
          igst_paise: number;
          invoice_date: string;
          issued_at?: string | null;
          issued_by?: string | null;
          kind: string;
          number?: string | null;
          org_id: string;
          round_off_paise: number;
          seller_address: string;
          seller_gstin?: string | null;
          seller_name: string;
          seller_state: string;
          seq?: number | null;
          sgst_paise: number;
          site_id: string;
          status?: string;
          supply_state: string;
          taxable_paise: number;
          total_paise: number;
        };
        Update: {
          cgst_paise?: number;
          client_address?: string;
          client_gstin?: string | null;
          client_name?: string;
          client_state?: string;
          corrects_id?: string | null;
          created_at?: string;
          created_by?: string;
          fy?: string | null;
          gst_rate_bp?: number;
          id?: string;
          igst_paise?: number;
          invoice_date?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          kind?: string;
          number?: string | null;
          org_id?: string;
          round_off_paise?: number;
          seller_address?: string;
          seller_gstin?: string | null;
          seller_name?: string;
          seller_state?: string;
          seq?: number | null;
          sgst_paise?: number;
          site_id?: string;
          status?: string;
          supply_state?: string;
          taxable_paise?: number;
          total_paise?: number;
        };
        Relationships: [];
      };
      client_invoice_lines: {
        Row: {
          amount_paise: number;
          description: string;
          id: string;
          invoice_id: string;
          org_id: string;
          position: number;
          quantity: number;
          rate_paise: number;
          sac: string;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          description: string;
          id?: string;
          invoice_id: string;
          org_id: string;
          position: number;
          quantity: number;
          rate_paise: number;
          sac: string;
          unit: string;
        };
        Update: {
          amount_paise?: number;
          description?: string;
          id?: string;
          invoice_id?: string;
          org_id?: string;
          position?: number;
          quantity?: number;
          rate_paise?: number;
          sac?: string;
          unit?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: {
          assignee_id: string;
          created_at: string;
          created_by: string;
          done_at: string | null;
          done_by: string | null;
          due_on: string;
          id: string;
          org_id: string;
          site_id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          assignee_id: string;
          created_at?: string;
          created_by: string;
          done_at?: string | null;
          done_by?: string | null;
          due_on: string;
          id?: string;
          org_id: string;
          site_id: string;
          title: string;
        };
        Update: {
          assignee_id?: string;
          created_at?: string;
          created_by?: string;
          done_at?: string | null;
          done_by?: string | null;
          due_on?: string;
          id?: string;
          org_id?: string;
          site_id?: string;
          title?: string;
        };
        Relationships: [];
      };
      task_comments: {
        Row: {
          author_id: string;
          body: string;
          created_at: string;
          id: string;
          org_id: string;
          site_id: string;
          task_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body: string;
          created_at?: string;
          id?: string;
          org_id: string;
          site_id: string;
          task_id: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          site_id?: string;
          task_id?: string;
        };
        Relationships: [];
      };
      task_photos: {
        Row: {
          content_type: string;
          created_at: string;
          id: string;
          org_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          task_id: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          content_type: string;
          created_at?: string;
          id?: string;
          org_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          task_id: string;
          uploaded_by?: string;
        };
        Update: {
          content_type?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          site_id?: string;
          size_bytes?: number;
          storage_path?: string;
          task_id?: string;
          uploaded_by?: string;
        };
        Relationships: [];
      };
      vehicles: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          meter: string;
          name: string;
          number: string | null;
          org_id: string;
          ownership: string;
          party_id: string | null;
          rate_unit: string;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          meter: string;
          name: string;
          number?: string | null;
          org_id: string;
          ownership: string;
          party_id?: string | null;
          rate_unit: string;
          site_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          meter?: string;
          name?: string;
          number?: string | null;
          org_id?: string;
          ownership?: string;
          party_id?: string | null;
          rate_unit?: string;
          site_id?: string;
        };
        Relationships: [];
      };
      vehicle_rates: {
        Row: {
          created_at: string;
          id: string;
          org_id: string;
          rate_paise: number;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          org_id: string;
          rate_paise: number;
          site_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          org_id?: string;
          rate_paise?: number;
          site_id?: string;
        };
        Relationships: [];
      };
      vehicle_days: {
        Row: {
          created_at: string;
          id: string;
          meter_reading: number | null;
          note: string | null;
          org_id: string;
          quantity: number;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          vehicle_id: string;
          work_date: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          meter_reading?: number | null;
          note?: string | null;
          org_id: string;
          quantity: number;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
          vehicle_id: string;
          work_date: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          meter_reading?: number | null;
          note?: string | null;
          org_id?: string;
          quantity?: number;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
          vehicle_id?: string;
          work_date?: string;
        };
        Relationships: [];
      };
      fuel_movements: {
        Row: {
          created_at: string;
          entry_date: string;
          id: string;
          kind: string;
          litres: number;
          note: string | null;
          org_id: string;
          party_id: string | null;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          vehicle_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          entry_date: string;
          id?: string;
          kind: string;
          litres: number;
          note?: string | null;
          org_id: string;
          party_id?: string | null;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
          vehicle_id?: string | null;
        };
        Update: {
          created_at?: string;
          entry_date?: string;
          id?: string;
          kind?: string;
          litres?: number;
          note?: string | null;
          org_id?: string;
          party_id?: string | null;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
          vehicle_id?: string | null;
        };
        Relationships: [];
      };
      store_items: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          min_quantity: number;
          name: string;
          org_id: string;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          min_quantity?: number;
          name: string;
          org_id: string;
          site_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          min_quantity?: number;
          name?: string;
          org_id?: string;
          site_id?: string;
        };
        Relationships: [];
      };
      store_movements: {
        Row: {
          condition: string | null;
          created_at: string;
          due_on: string | null;
          holder_name: string | null;
          id: string;
          issue_id: string | null;
          item_id: string;
          kind: string;
          note: string | null;
          occurred_on: string;
          org_id: string;
          quantity: number;
          recorded_by: string;
          site_id: string;
          worker_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          condition?: string | null;
          created_at?: string;
          due_on?: string | null;
          holder_name?: string | null;
          id?: string;
          issue_id?: string | null;
          item_id: string;
          kind: string;
          note?: string | null;
          occurred_on: string;
          org_id: string;
          quantity: number;
          recorded_by: string;
          site_id: string;
          worker_id?: string | null;
        };
        Update: {
          condition?: string | null;
          created_at?: string;
          due_on?: string | null;
          holder_name?: string | null;
          id?: string;
          issue_id?: string | null;
          item_id?: string;
          kind?: string;
          note?: string | null;
          occurred_on?: string;
          org_id?: string;
          quantity?: number;
          recorded_by?: string;
          site_id?: string;
          worker_id?: string | null;
        };
        Relationships: [];
      };
      material_vouchers: {
        Row: {
          created_at: string;
          id: string;
          in_transaction_id: string | null;
          material_id: string;
          note: string | null;
          occurred_on: string;
          org_id: string;
          out_transaction_id: string;
          party_id: string | null;
          quantity: number;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          to_material_id: string | null;
          to_site_id: string | null;
          voucher_no: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          in_transaction_id?: string | null;
          material_id: string;
          note?: string | null;
          occurred_on: string;
          org_id: string;
          out_transaction_id: string;
          party_id?: string | null;
          quantity: number;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
          to_material_id?: string | null;
          to_site_id?: string | null;
          voucher_no: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          in_transaction_id?: string | null;
          material_id?: string;
          note?: string | null;
          occurred_on?: string;
          org_id?: string;
          out_transaction_id?: string;
          party_id?: string | null;
          quantity?: number;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
          to_material_id?: string | null;
          to_site_id?: string | null;
          voucher_no?: number;
        };
        Relationships: [];
      };
      materials: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          low_stock_threshold: number | null;
          name: string;
          org_id: string;
          parent_id: string | null;
          site_id: string;
          unit: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          id?: string;
          low_stock_threshold?: number | null;
          name: string;
          org_id: string;
          parent_id?: string | null;
          site_id: string;
          unit: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          low_stock_threshold?: number | null;
          name?: string;
          org_id?: string;
          site_id?: string;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      memberships: {
        Row: {
          created_at: string;
          hide_amounts: boolean;
          id: string;
          org_id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          hide_amounts?: boolean;
          id?: string;
          org_id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          hide_amounts?: boolean;
          id?: string;
          org_id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "memberships_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      money_photos: {
        Row: {
          bill_id: string | null;
          cash_entry_id: string | null;
          content_type: string;
          created_at: string;
          id: string;
          org_id: string;
          request_id: string | null;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          bill_id?: string | null;
          cash_entry_id?: string | null;
          content_type: string;
          created_at?: string;
          id?: string;
          org_id: string;
          request_id?: string | null;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by?: string;
        };
        Update: {
          bill_id?: string | null;
          cash_entry_id?: string | null;
          content_type?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          request_id?: string | null;
          site_id?: string;
          size_bytes?: number;
          storage_path?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "money_photos_bill_fk";
            columns: ["bill_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_entries";
            referencedColumns: ["id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "money_photos_bill_fk";
            columns: ["bill_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_ledger_lines";
            referencedColumns: ["id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "money_photos_request_fk";
            columns: ["request_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "payment_request_status";
            referencedColumns: ["id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "money_photos_request_fk";
            columns: ["request_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "payment_requests";
            referencedColumns: ["id", "site_id", "org_id"];
          },
        ];
      };
      org_modules: {
        Row: {
          enabled: boolean;
          id: string;
          module: string;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          enabled: boolean;
          id?: string;
          module: string;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          enabled?: boolean;
          id?: string;
          module?: string;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_modules_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          created_at: string;
          created_by: string;
          currency: string;
          id: string;
          name: string;
          timezone: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          currency?: string;
          id?: string;
          name: string;
          timezone?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          currency?: string;
          id?: string;
          name?: string;
          timezone?: string;
        };
        Relationships: [];
      };
      parties: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          name: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          name: string;
          org_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name?: string;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "parties_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      party_entries: {
        Row: {
          amount_paise: number;
          created_at: string;
          entry_date: string;
          id: string;
          kind: string;
          note: string | null;
          org_id: string;
          party_id: string;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          entry_date: string;
          id?: string;
          kind: string;
          note?: string | null;
          org_id: string;
          party_id: string;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          entry_date?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          org_id?: string;
          party_id?: string;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "party_entries_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "parties";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_reverses_fk";
            columns: [
              "reverses_id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
            isOneToOne: false;
            referencedRelation: "party_entries";
            referencedColumns: [
              "id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
          },
          {
            foreignKeyName: "party_entries_reverses_fk";
            columns: [
              "reverses_id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
            isOneToOne: false;
            referencedRelation: "party_ledger_lines";
            referencedColumns: [
              "id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      payment_requests: {
        Row: {
          amount_paise: number;
          cash_entry_id: string | null;
          id: string;
          note: string | null;
          org_id: string;
          party_entry_id: string | null;
          party_id: string;
          reason: string | null;
          requested_at: string;
          requested_by: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          site_id: string;
          status: string;
          undone_at: string | null;
          undone_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          cash_entry_id?: string | null;
          id?: string;
          note?: string | null;
          org_id: string;
          party_entry_id?: string | null;
          party_id: string;
          reason?: string | null;
          requested_at?: string;
          requested_by: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id: string;
          status?: string;
          undone_at?: string | null;
          undone_by?: string | null;
        };
        Update: {
          amount_paise?: number;
          cash_entry_id?: string | null;
          id?: string;
          note?: string | null;
          org_id?: string;
          party_entry_id?: string | null;
          party_id?: string;
          reason?: string | null;
          requested_at?: string;
          requested_by?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          site_id?: string;
          status?: string;
          undone_at?: string | null;
          undone_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_requests_cash_entry_id_fkey";
            columns: ["cash_entry_id"];
            isOneToOne: false;
            referencedRelation: "cash_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_party_entry_id_fkey";
            columns: ["party_entry_id"];
            isOneToOne: false;
            referencedRelation: "party_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_party_entry_id_fkey";
            columns: ["party_entry_id"];
            isOneToOne: false;
            referencedRelation: "party_ledger_lines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "parties";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          full_name: string;
          id: string;
          phone: string | null;
          push_tokens: string[];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          full_name: string;
          id: string;
          phone?: string | null;
          push_tokens?: string[];
        };
        Update: {
          created_at?: string;
          full_name?: string;
          id?: string;
          phone?: string | null;
          push_tokens?: string[];
        };
        Relationships: [];
      };
      purge_log: {
        Row: {
          id: number;
          purged_at: string;
          purged_before: string;
          purged_by: string | null;
          purged_by_role: string;
          reason: string;
          retention_floor: string;
          rows_purged: number;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          purged_at?: string;
          purged_before: string;
          purged_by?: string | null;
          purged_by_role?: string;
          reason: string;
          retention_floor: string;
          rows_purged: number;
          table_name: string;
        };
        Update: {
          id?: never;
          purged_at?: string;
          purged_before?: string;
          purged_by?: string | null;
          purged_by_role?: string;
          reason?: string;
          retention_floor?: string;
          rows_purged?: number;
          table_name?: string;
        };
        Relationships: [];
      };
      rate_limit_counters: {
        Row: {
          hits: number;
          key: string;
          user_id: string;
          window_ends_at: string;
        };
        ComputedFields: never;
        Insert: {
          hits: number;
          key: string;
          user_id: string;
          window_ends_at: string;
        };
        Update: {
          hits?: number;
          key?: string;
          user_id?: string;
          window_ends_at?: string;
        };
        Relationships: [];
      };
      report_photos: {
        Row: {
          caption: string | null;
          content_type: string;
          created_at: string;
          id: string;
          org_id: string;
          report_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          caption?: string | null;
          content_type: string;
          created_at?: string;
          id?: string;
          org_id: string;
          report_id: string;
          site_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by?: string;
        };
        Update: {
          caption?: string | null;
          content_type?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          report_id?: string;
          site_id?: string;
          size_bytes?: number;
          storage_path?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "report_photos_report_fk";
            columns: ["report_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "daily_report_status";
            referencedColumns: ["id", "site_id", "org_id"];
          },
          {
            foreignKeyName: "report_photos_report_fk";
            columns: ["report_id", "site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "daily_reports";
            referencedColumns: ["id", "site_id", "org_id"];
          },
        ];
      };
      site_assignments: {
        Row: {
          assigned_at: string;
          assigned_by: string;
          backdate_limit_days: number | null;
          id: string;
          org_id: string;
          site_id: string;
          unassigned_at: string | null;
          unassigned_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_at?: string;
          assigned_by?: string;
          backdate_limit_days?: number | null;
          id?: string;
          org_id: string;
          site_id: string;
          unassigned_at?: string | null;
          unassigned_by?: string | null;
          user_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string;
          backdate_limit_days?: number | null;
          id?: string;
          org_id?: string;
          site_id?: string;
          unassigned_at?: string | null;
          unassigned_by?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "site_assignments_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_assignments_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_assignments_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_assignments_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      site_visits: {
        Row: {
          check_in_at: string;
          check_in_distance_m: number;
          check_in_lat: number;
          check_in_lng: number;
          check_in_outside_geofence: boolean;
          check_in_reason: string | null;
          check_out_at: string | null;
          check_out_distance_m: number | null;
          check_out_lat: number | null;
          check_out_lng: number | null;
          check_out_outside_geofence: boolean | null;
          check_out_reason: string | null;
          created_at: string;
          id: string;
          org_id: string;
          site_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          check_in_at: string;
          check_in_distance_m: number;
          check_in_lat: number;
          check_in_lng: number;
          check_in_outside_geofence: boolean;
          check_in_reason?: string | null;
          check_out_at?: string | null;
          check_out_distance_m?: number | null;
          check_out_lat?: number | null;
          check_out_lng?: number | null;
          check_out_outside_geofence?: boolean | null;
          check_out_reason?: string | null;
          created_at?: string;
          id?: string;
          org_id: string;
          site_id: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          check_in_at?: string;
          check_in_distance_m?: number;
          check_in_lat?: number;
          check_in_lng?: number;
          check_in_outside_geofence?: boolean;
          check_in_reason?: string | null;
          check_out_at?: string | null;
          check_out_distance_m?: number | null;
          check_out_lat?: number | null;
          check_out_lng?: number | null;
          check_out_outside_geofence?: boolean | null;
          check_out_reason?: string | null;
          created_at?: string;
          id?: string;
          org_id?: string;
          site_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "site_visits_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_visits_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_visits_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_visits_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      site_work_items: {
        Row: {
          closed: boolean;
          created_at: string;
          created_by: string;
          end_date: string;
          id: string;
          name: string;
          org_id: string;
          site_id: string;
          start_date: string;
          target_quantity: number;
          unit: string;
        };
        ComputedFields: never;
        Insert: {
          closed?: boolean;
          created_at?: string;
          created_by?: string;
          end_date: string;
          id?: string;
          name: string;
          org_id: string;
          site_id: string;
          start_date: string;
          target_quantity: number;
          unit: string;
        };
        Update: {
          closed?: boolean;
          created_at?: string;
          created_by?: string;
          end_date?: string;
          id?: string;
          name?: string;
          org_id?: string;
          site_id?: string;
          start_date?: string;
          target_quantity?: number;
          unit?: string;
        };
        Relationships: [
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      sites: {
        Row: {
          address: string;
          approval_status: string;
          approved_at: string | null;
          approved_by: string | null;
          archived_at: string | null;
          archived_by: string | null;
          created_at: string;
          created_by: string;
          geofence_radius_m: number;
          id: string;
          latitude: number;
          longitude: number;
          name: string;
          org_id: string;
          rejection_reason: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          approval_status?: string;
          approved_at?: string | null;
          approved_by?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          created_at?: string;
          created_by?: string;
          geofence_radius_m?: number;
          id?: string;
          latitude: number;
          longitude: number;
          name: string;
          org_id: string;
          rejection_reason?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          address?: string;
          approval_status?: string;
          approved_at?: string | null;
          approved_by?: string | null;
          archived_at?: string | null;
          archived_by?: string | null;
          created_at?: string;
          created_by?: string;
          geofence_radius_m?: number;
          id?: string;
          latitude?: number;
          longitude?: number;
          name?: string;
          org_id?: string;
          rejection_reason?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      staff_members: {
        Row: {
          added_at: string;
          added_by: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by: string;
          user_id: string;
        };
        Update: {
          added_at?: string;
          added_by?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      tenant_closures: {
        Row: {
          closed_at: string;
          org_id: string;
          purged_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string;
          org_id: string;
          purged_at?: string | null;
        };
        Update: {
          closed_at?: string;
          org_id?: string;
          purged_at?: string | null;
        };
        Relationships: [];
      };
      wage_adjustments: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string;
          id: string;
          org_id: string;
          period_id: string;
          reason: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          created_by?: string;
          id?: string;
          org_id: string;
          period_id: string;
          reason: string;
          worker_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string;
          id?: string;
          org_id?: string;
          period_id?: string;
          reason?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wage_adjustments_line_fk";
            columns: ["period_id", "worker_id"];
            isOneToOne: false;
            referencedRelation: "wage_lines";
            referencedColumns: ["period_id", "worker_id"];
          },
          {
            foreignKeyName: "wage_adjustments_line_fk";
            columns: ["period_id", "worker_id"];
            isOneToOne: false;
            referencedRelation: "wage_summary";
            referencedColumns: ["period_id", "worker_id"];
          },
          {
            foreignKeyName: "wage_adjustments_period_fk";
            columns: ["period_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "wage_periods";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      wage_line_days: {
        Row: {
          day_amount: number | null;
          id: string;
          org_id: string;
          overtime_amount: number | null;
          overtime_hours: number;
          payable_days: number;
          payable_overtime_hours: number;
          period_id: string;
          rate: number | null;
          site_id: string;
          status: string;
          work_date: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          day_amount?: number | null;
          id?: string;
          org_id: string;
          overtime_amount?: number | null;
          overtime_hours?: number;
          payable_days: number;
          payable_overtime_hours: number;
          period_id: string;
          rate?: number | null;
          site_id: string;
          status: string;
          work_date: string;
          worker_id: string;
        };
        Update: {
          day_amount?: number | null;
          id?: string;
          org_id?: string;
          overtime_amount?: number | null;
          overtime_hours?: number;
          payable_days?: number;
          payable_overtime_hours?: number;
          period_id?: string;
          rate?: number | null;
          site_id?: string;
          status?: string;
          work_date?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wage_line_days_line_fk";
            columns: ["period_id", "worker_id"];
            isOneToOne: false;
            referencedRelation: "wage_lines";
            referencedColumns: ["period_id", "worker_id"];
          },
          {
            foreignKeyName: "wage_line_days_line_fk";
            columns: ["period_id", "worker_id"];
            isOneToOne: false;
            referencedRelation: "wage_summary";
            referencedColumns: ["period_id", "worker_id"];
          },
          {
            foreignKeyName: "wage_line_days_period_fk";
            columns: ["period_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "wage_periods";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      wage_lines: {
        Row: {
          calculated_at: string;
          id: string;
          no_rate_days: number;
          org_id: string;
          overtime_amount: number;
          overtime_hours: number;
          pay_amount: number;
          pay_type: string;
          payable_days: number;
          period_id: string;
          rate_from: number | null;
          rate_to: number | null;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          calculated_at?: string;
          id?: string;
          no_rate_days?: number;
          org_id: string;
          overtime_amount?: number;
          overtime_hours?: number;
          pay_amount?: number;
          pay_type: string;
          payable_days?: number;
          period_id: string;
          rate_from?: number | null;
          rate_to?: number | null;
          worker_id: string;
        };
        Update: {
          calculated_at?: string;
          id?: string;
          no_rate_days?: number;
          org_id?: string;
          overtime_amount?: number;
          overtime_hours?: number;
          pay_amount?: number;
          pay_type?: string;
          payable_days?: number;
          period_id?: string;
          rate_from?: number | null;
          rate_to?: number | null;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wage_lines_period_fk";
            columns: ["period_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "wage_periods";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_lines_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_lines_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      wage_period_reopens: {
        Row: {
          id: string;
          locked_at: string;
          locked_by: string;
          org_id: string;
          period_id: string;
          reason: string;
          reopened_at: string;
          reopened_by: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          locked_at: string;
          locked_by: string;
          org_id: string;
          period_id: string;
          reason: string;
          reopened_at?: string;
          reopened_by?: string;
        };
        Update: {
          id?: string;
          locked_at?: string;
          locked_by?: string;
          org_id?: string;
          period_id?: string;
          reason?: string;
          reopened_at?: string;
          reopened_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wage_period_reopens_period_fk";
            columns: ["period_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "wage_periods";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      wage_periods: {
        Row: {
          calculated_at: string | null;
          created_at: string;
          created_by: string;
          end_date: string;
          id: string;
          locked_at: string | null;
          locked_by: string | null;
          org_id: string;
          period_type: string;
          start_date: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          calculated_at?: string | null;
          created_at?: string;
          created_by?: string;
          end_date: string;
          id?: string;
          locked_at?: string | null;
          locked_by?: string | null;
          org_id: string;
          period_type: string;
          start_date: string;
          status?: string;
        };
        Update: {
          calculated_at?: string | null;
          created_at?: string;
          created_by?: string;
          end_date?: string;
          id?: string;
          locked_at?: string | null;
          locked_by?: string | null;
          org_id?: string;
          period_type?: string;
          start_date?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wage_periods_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      worker_advances: {
        Row: {
          amount_paise: number;
          created_at: string;
          id: string;
          note: string | null;
          org_id: string;
          paid_on: string;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          created_at?: string;
          id?: string;
          note?: string | null;
          org_id: string;
          paid_on: string;
          recorded_by: string;
          reverses_id?: string | null;
          site_id: string;
          worker_id: string;
        };
        Update: {
          amount_paise?: number;
          created_at?: string;
          id?: string;
          note?: string | null;
          org_id?: string;
          paid_on?: string;
          recorded_by?: string;
          reverses_id?: string | null;
          site_id?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "worker_advances_reverses_fk";
            columns: ["reverses_id", "worker_id", "site_id"];
            isOneToOne: false;
            referencedRelation: "worker_advance_lines";
            referencedColumns: ["id", "worker_id", "site_id"];
          },
          {
            foreignKeyName: "worker_advances_reverses_fk";
            columns: ["reverses_id", "worker_id", "site_id"];
            isOneToOne: false;
            referencedRelation: "worker_advances";
            referencedColumns: ["id", "worker_id", "site_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_site_assignments: {
        Row: {
          assigned_at: string;
          assigned_by: string;
          id: string;
          org_id: string;
          site_id: string;
          unassigned_at: string | null;
          unassigned_by: string | null;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_at?: string;
          assigned_by?: string;
          id?: string;
          org_id: string;
          site_id: string;
          unassigned_at?: string | null;
          unassigned_by?: string | null;
          worker_id: string;
        };
        Update: {
          assigned_at?: string;
          assigned_by?: string;
          id?: string;
          org_id?: string;
          site_id?: string;
          unassigned_at?: string | null;
          unassigned_by?: string | null;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_wage_rates: {
        Row: {
          created_at: string;
          created_by: string;
          effective_from: string;
          id: string;
          org_id: string;
          rate: number;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string;
          effective_from: string;
          id?: string;
          org_id: string;
          rate: number;
          worker_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          effective_from?: string;
          id?: string;
          org_id?: string;
          rate?: number;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "wwr_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wwr_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_document_views: {
        Row: {
          action: string;
          document_id: string;
          id: string;
          org_id: string;
          viewed_at: string;
          viewed_by: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          document_id: string;
          id?: string;
          org_id: string;
          viewed_at?: string;
          viewed_by: string;
          worker_id: string;
        };
        Update: {
          action?: string;
          document_id?: string;
          id?: string;
          org_id?: string;
          viewed_at?: string;
          viewed_by?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "worker_document_views_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          }
        ];
      };
      worker_documents: {
        Row: {
          consent_attested: boolean;
          content_type: string;
          created_at: string;
          id: string;
          kind: string;
          last4: string | null;
          org_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          consent_attested: boolean;
          content_type: string;
          created_at?: string;
          id?: string;
          kind: string;
          last4?: string | null;
          org_id: string;
          size_bytes: number;
          storage_path: string;
          uploaded_by?: string;
          worker_id: string;
        };
        Update: {
          consent_attested?: boolean;
          content_type?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          last4?: string | null;
          org_id?: string;
          size_bytes?: number;
          storage_path?: string;
          uploaded_by?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "worker_documents_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          }
        ];
      };
      workers: {
        Row: {
          anonymized_at: string | null;
          code: string;
          consent_attested: boolean;
          consent_recorded_at: string | null;
          consent_recorded_by: string | null;
          created_at: string;
          created_by: string;
          father_name: string | null;
          full_name: string;
          id: string;
          org_id: string;
          pay_type: string;
          phone: string | null;
          status: string;
          trade: string;
          updated_at: string;
          worker_code_sort_key: string | null;
        };
        ComputedFields: "worker_code_sort_key";
        Insert: {
          anonymized_at?: string | null;
          code: string;
          consent_attested?: boolean;
          consent_recorded_at?: string | null;
          consent_recorded_by?: string | null;
          created_at?: string;
          created_by?: string;
          father_name?: string | null;
          full_name: string;
          id?: string;
          org_id: string;
          pay_type: string;
          phone?: string | null;
          status?: string;
          trade: string;
          updated_at?: string;
        };
        Update: {
          anonymized_at?: string | null;
          code?: string;
          consent_attested?: boolean;
          consent_recorded_at?: string | null;
          consent_recorded_by?: string | null;
          created_at?: string;
          created_by?: string;
          father_name?: string | null;
          full_name?: string;
          id?: string;
          org_id?: string;
          pay_type?: string;
          phone?: string | null;
          status?: string;
          trade?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workers_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      approved_attendance_days: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          entry_id: string;
          org_id: string;
          overtime_hours: number;
          site_id: string;
          status: string;
          work_date: string;
          worker_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "attendance_entries_day_fk";
            columns: ["org_id", "site_id", "work_date"];
            isOneToOne: false;
            referencedRelation: "attendance_days";
            referencedColumns: ["org_id", "site_id", "attendance_date"];
          },
          {
            foreignKeyName: "attendance_entries_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_entries_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      attendance_month_entries: {
        Row: {
          day_status: string;
          entry_id: string;
          note: string | null;
          org_id: string;
          overtime_hours: number;
          site_id: string;
          status: string;
          work_date: string;
          worker_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "attendance_entries_day_fk";
            columns: ["org_id", "site_id", "work_date"];
            isOneToOne: false;
            referencedRelation: "attendance_days";
            referencedColumns: ["org_id", "site_id", "attendance_date"];
          },
          {
            foreignKeyName: "attendance_entries_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_entries_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      cash_book_days: {
        Row: {
          advances_paise: number;
          day: string | null;
          in_paise: number;
          org_id: string | null;
          out_paise: number;
          site_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      cash_book_heads: {
        Row: {
          head: string | null;
          org_id: string | null;
          paise: number;
          site_id: string | null;
          source: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      cash_book_totals: {
        Row: {
          advances_paise: number;
          in_paise: number;
          month: string | null;
          org_id: string | null;
          out_paise: number;
          site_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      daily_report_status: {
        Row: {
          author_id: string;
          blockers: string | null;
          flagged: boolean | null;
          headcount: number | null;
          id: string;
          next_day_plan: string | null;
          org_id: string;
          photo_count: number | null;
          report_date: string;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          safety_incident: boolean;
          serious_blocker: boolean;
          site_id: string;
          status: string;
          submitted_at: string | null;
          work_done: string | null;
          work_quantities: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          blockers?: string | null;
          flagged?: never;
          headcount?: number | null;
          id?: string | null;
          next_day_plan?: string | null;
          org_id?: string | null;
          photo_count?: never;
          report_date?: string | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          safety_incident?: boolean | null;
          serious_blocker?: boolean | null;
          site_id?: string | null;
          status?: string | null;
          submitted_at?: string | null;
          work_done?: string | null;
          work_quantities?: Json | null;
        };
        Update: {
          author_id?: string | null;
          blockers?: string | null;
          flagged?: never;
          headcount?: number | null;
          id?: string | null;
          next_day_plan?: string | null;
          org_id?: string | null;
          photo_count?: never;
          report_date?: string | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          safety_incident?: boolean | null;
          serious_blocker?: boolean | null;
          site_id?: string | null;
          status?: string | null;
          submitted_at?: string | null;
          work_done?: string | null;
          work_quantities?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "daily_reports_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      expense_heads: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          name: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          name: string;
          org_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          name?: string;
          org_id?: string;
        };
        Relationships: [];
      };
      edit_events: {
        Row: {
          actor_id: string | null;
          audit_id: number;
          new_data: Json | null;
          occurred_at: string;
          old_data: Json | null;
          org_id: string | null;
          row_id: string;
          site_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          audit_id?: number | null;
          new_data?: Json | null;
          occurred_at?: string | null;
          old_data?: Json | null;
          org_id?: string | null;
          row_id?: string | null;
          site_id?: never;
          table_name?: string | null;
        };
        Update: {
          actor_id?: string | null;
          audit_id?: number | null;
          new_data?: Json | null;
          occurred_at?: string | null;
          old_data?: Json | null;
          org_id?: string | null;
          row_id?: string | null;
          site_id?: never;
          table_name?: string | null;
        };
        Relationships: [];
      };
      edit_review_queue: {
        Row: {
          actor_id: string | null;
          audit_id: number;
          checked_at: string | null;
          checked_by: string | null;
          new_data: Json | null;
          occurred_at: string;
          old_data: Json | null;
          org_id: string | null;
          row_id: string;
          site_id: string | null;
          table_name: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      material_alerts: {
        Row: {
          alert: string | null;
          balance: number;
          low_stock_threshold: number | null;
          material_id: string;
          name: string;
          org_id: string;
          site_id: string;
          unit: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      task_list: {
        Row: {
          assignee_id: string | null;
          bucket: string | null;
          created_at: string | null;
          created_by: string | null;
          days_late: number | null;
          done_at: string | null;
          done_by: string | null;
          due_on: string | null;
          id: string | null;
          org_id: string | null;
          site_id: string | null;
          title: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      work_order_progress: {
        Row: {
          created_at: string | null;
          done_quantity: number | null;
          id: string | null;
          org_id: string | null;
          over_quantity: boolean | null;
          quantity: number | null;
          rate_paise: number | null;
          site_id: string | null;
          subcontractor_id: string | null;
          subcontractor_name: string | null;
          total_paise: number | null;
          unit: string | null;
          work_type: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      work_entry_lines: {
        Row: {
          amount_paise: number | null;
          cancelled: boolean | null;
          created_at: string | null;
          entry_date: string | null;
          id: string | null;
          note: string | null;
          org_id: string | null;
          quantity: number | null;
          recorded_by: string | null;
          reverses_id: string | null;
          site_id: string | null;
          subcontractor_id: string | null;
          unit: string | null;
          work_order_id: string | null;
          work_type: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      subcontractor_payment_lines: {
        Row: {
          amount_paise: number | null;
          cancelled: boolean | null;
          entry_date: string | null;
          id: string | null;
          note: string | null;
          org_id: string | null;
          site_id: string | null;
          subcontractor_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      subcontractor_balances: {
        Row: {
          balance_paise: number | null;
          billed_paise: number | null;
          org_id: string | null;
          paid_paise: number | null;
          site_id: string | null;
          subcontractor_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vehicle_day_lines: {
        Row: {
          amount_paise: number | null;
          cancelled: boolean | null;
          created_at: string | null;
          id: string | null;
          meter_reading: number | null;
          name: string | null;
          note: string | null;
          org_id: string | null;
          quantity: number | null;
          rate_unit: string | null;
          recorded_by: string | null;
          reverses_id: string | null;
          site_id: string | null;
          vehicle_id: string | null;
          work_date: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      fuel_lines: {
        Row: {
          amount_paise: number | null;
          cancelled: boolean | null;
          created_at: string | null;
          entry_date: string | null;
          id: string | null;
          kind: string | null;
          litres: number | null;
          note: string | null;
          org_id: string | null;
          party_id: string | null;
          party_name: string | null;
          recorded_by: string | null;
          reverses_id: string | null;
          site_id: string | null;
          vehicle_id: string | null;
          vehicle_name: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      fuel_stock: {
        Row: {
          in_litres: number | null;
          org_id: string | null;
          out_litres: number | null;
          site_id: string | null;
          stock_litres: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vehicle_summary: {
        Row: {
          cost_paise: number | null;
          id: string | null;
          litres: number | null;
          meter: string | null;
          meter_first: number | null;
          meter_last: number | null;
          mileage: number | null;
          name: string | null;
          number: string | null;
          org_id: string | null;
          ownership: string | null;
          party_id: string | null;
          party_name: string | null;
          rate_paise: number | null;
          rate_unit: string | null;
          site_id: string | null;
          worked: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      store_out: {
        Row: {
          due_on: string | null;
          holder_name: string | null;
          issue_id: string | null;
          issued_on: string | null;
          item_id: string | null;
          item_name: string | null;
          org_id: string | null;
          out_quantity: number | null;
          site_id: string | null;
          worker_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      store_stock: {
        Row: {
          in_stock: number | null;
          item_id: string | null;
          low: boolean | null;
          min_quantity: number | null;
          name: string | null;
          org_id: string | null;
          out_quantity: number | null;
          site_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      material_balances: {
        Row: {
          balance: number;
          last_movement_on: string | null;
          low_stock_threshold: number | null;
          material_id: string;
          name: string;
          org_id: string;
          site_id: string;
          transaction_count: number;
          unit: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "materials_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      material_request_counts: {
        Row: {
          org_id: string | null;
          requests: number;
          site_id: string | null;
          status: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      material_used_days: {
        Row: {
          material_id: string | null;
          name: string | null;
          org_id: string | null;
          quantity: number;
          site_id: string | null;
          unit: string | null;
          used_on: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      party_balances: {
        Row: {
          balance_paise: number | null;
          credit_paise: number | null;
          debit_paise: number | null;
          org_id: string;
          party_id: string;
          site_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "party_entries_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "parties";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      party_directory: {
        Row: {
          id: string;
          name: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          name?: string | null;
          org_id?: string | null;
        };
        Update: {
          id?: string | null;
          name?: string | null;
          org_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "parties_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      party_ledger_lines: {
        Row: {
          amount_paise: number;
          created_at: string;
          entry_date: string;
          id: string;
          kind: string;
          note: string | null;
          org_id: string;
          party_id: string;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise?: number | null;
          created_at?: string | null;
          entry_date?: string | null;
          id?: string | null;
          kind?: string | null;
          note?: string | null;
          org_id?: string | null;
          party_id?: string | null;
          recorded_by?: string | null;
          reverses_id?: string | null;
          site_id?: string | null;
        };
        Update: {
          amount_paise?: number | null;
          created_at?: string | null;
          entry_date?: string | null;
          id?: string | null;
          kind?: string | null;
          note?: string | null;
          org_id?: string | null;
          party_id?: string | null;
          recorded_by?: string | null;
          reverses_id?: string | null;
          site_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "party_entries_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "parties";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_reverses_fk";
            columns: [
              "reverses_id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
            isOneToOne: false;
            referencedRelation: "party_entries";
            referencedColumns: [
              "id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
          },
          {
            foreignKeyName: "party_entries_reverses_fk";
            columns: [
              "reverses_id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
            isOneToOne: false;
            referencedRelation: "party_ledger_lines";
            referencedColumns: [
              "id",
              "site_id",
              "party_id",
              "entry_date",
              "kind",
              "amount_paise",
            ];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "party_entries_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      payment_request_status: {
        Row: {
          amount_paise: number;
          cash_entry_id: string | null;
          id: string;
          note: string | null;
          org_id: string;
          party_id: string;
          reason: string | null;
          requested_at: string;
          requested_by: string;
          reviewed_at: string | null;
          site_id: string;
          status: string;
          undone_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_paise?: number | null;
          cash_entry_id?: string | null;
          id?: string | null;
          note?: string | null;
          org_id?: string | null;
          party_id?: string | null;
          reason?: string | null;
          requested_at?: string | null;
          requested_by?: string | null;
          reviewed_at?: string | null;
          site_id?: string | null;
          status?: string | null;
          undone_at?: string | null;
        };
        Update: {
          amount_paise?: number | null;
          cash_entry_id?: string | null;
          id?: string | null;
          note?: string | null;
          org_id?: string | null;
          party_id?: string | null;
          reason?: string | null;
          requested_at?: string | null;
          requested_by?: string | null;
          reviewed_at?: string | null;
          site_id?: string | null;
          status?: string | null;
          undone_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_requests_cash_entry_id_fkey";
            columns: ["cash_entry_id"];
            isOneToOne: false;
            referencedRelation: "cash_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payment_requests_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "parties";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_party_fk";
            columns: ["party_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "party_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "payment_requests_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      site_details: {
        Row: {
          address: string;
          approval_status: string;
          geofence_radius_m: number;
          id: string;
          latitude: number;
          longitude: number;
          name: string;
          org_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          approval_status?: string | null;
          geofence_radius_m?: number | null;
          id?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          name?: string | null;
          org_id?: string | null;
          status?: string | null;
        };
        Update: {
          address?: string | null;
          approval_status?: string | null;
          geofence_radius_m?: number | null;
          id?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          name?: string | null;
          org_id?: string | null;
          status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      site_directory: {
        Row: {
          id: string;
          name: string;
          org_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          name?: string | null;
          org_id?: string | null;
          status?: string | null;
        };
        Update: {
          id?: string | null;
          name?: string | null;
          org_id?: string | null;
          status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      site_exceptions: {
        Row: {
          changed_since_review: boolean | null;
          distance_m: number | null;
          exception_date: string | null;
          kind: string | null;
          org_id: string | null;
          raised_at: string | null;
          raised_by: string | null;
          reason: string | null;
          site_id: string | null;
          source_id: string | null;
          worker_id: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      site_geofence: {
        Row: {
          geofence_radius_m: number;
          id: string;
          latitude: number;
          longitude: number;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          geofence_radius_m?: number | null;
          id?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          org_id?: string | null;
        };
        Update: {
          geofence_radius_m?: number | null;
          id?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          org_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sites_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      site_work_progress: {
        Row: {
          behind: boolean | null;
          closed: boolean;
          daily_quantity_needed: number | null;
          done_quantity: number;
          end_date: string;
          id: string;
          name: string;
          org_id: string;
          site_id: string;
          start_date: string;
          target_quantity: number;
          unit: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "site_work_items_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      wage_summary: {
        Row: {
          adjustments_amount: number;
          no_rate_days: number;
          org_id: string;
          overtime_amount: number;
          overtime_hours: number;
          pay_amount: number;
          pay_type: string;
          payable_days: number;
          period_id: string;
          period_status: string;
          rate_from: number | null;
          rate_to: number | null;
          total_amount: number | null;
          worker_code: string;
          worker_id: string;
          worker_name: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wage_lines_period_fk";
            columns: ["period_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "wage_periods";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_lines_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_lines_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      wage_summary_by_site: {
        Row: {
          org_id: string;
          overtime_hours: number | null;
          payable_days: number | null;
          period_id: string;
          site_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wage_line_days_line_fk";
            columns: ["period_id", "worker_id"];
            isOneToOne: false;
            referencedRelation: "wage_lines";
            referencedColumns: ["period_id", "worker_id"];
          },
          {
            foreignKeyName: "wage_line_days_line_fk";
            columns: ["period_id", "worker_id"];
            isOneToOne: false;
            referencedRelation: "wage_summary";
            referencedColumns: ["period_id", "worker_id"];
          },
          {
            foreignKeyName: "wage_line_days_period_fk";
            columns: ["period_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "wage_periods";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wage_line_days_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_advance_lines: {
        Row: {
          amount_paise: number;
          id: string;
          note: string | null;
          org_id: string;
          paid_on: string;
          recorded_by: string;
          reverses_id: string | null;
          site_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_paise?: number | null;
          id?: string | null;
          note?: string | null;
          org_id?: string | null;
          paid_on?: string | null;
          recorded_by?: string | null;
          reverses_id?: string | null;
          site_id?: string | null;
          worker_id?: string | null;
        };
        Update: {
          amount_paise?: number | null;
          id?: string | null;
          note?: string | null;
          org_id?: string | null;
          paid_on?: string | null;
          recorded_by?: string | null;
          reverses_id?: string | null;
          site_id?: string | null;
          worker_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "worker_advances_reverses_fk";
            columns: ["reverses_id", "worker_id", "site_id"];
            isOneToOne: false;
            referencedRelation: "worker_advance_lines";
            referencedColumns: ["id", "worker_id", "site_id"];
          },
          {
            foreignKeyName: "worker_advances_reverses_fk";
            columns: ["reverses_id", "worker_id", "site_id"];
            isOneToOne: false;
            referencedRelation: "worker_advances";
            referencedColumns: ["id", "worker_id", "site_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_advance_totals: {
        Row: {
          month: string | null;
          org_id: string;
          total_paise: number | null;
          worker_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "worker_advances_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "worker_advances_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_effective_rates: {
        Row: {
          effective_from: string;
          org_id: string;
          rate: number;
          worker_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wwr_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wwr_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      worker_pay_basis: {
        Row: {
          code: string;
          full_name: string;
          id: string;
          org_id: string;
          pay_type: string;
        };
        ComputedFields: never;
        Insert: {
          code?: string | null;
          full_name?: string | null;
          id?: string | null;
          org_id?: string | null;
          pay_type?: string | null;
        };
        Update: {
          code?: string | null;
          full_name?: string | null;
          id?: string | null;
          org_id?: string | null;
          pay_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "workers_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      worker_roster: {
        Row: {
          assigned_at: string;
          assignment_id: string;
          contractor_id: string | null;
          contractor_name: string | null;
          father_name: string | null;
          name: string;
          org_id: string;
          site_id: string;
          status: string;
          trade: string;
          unassigned_at: string | null;
          worker_code: string;
          worker_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_details";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_directory";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "site_geofence";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_site_fk";
            columns: ["site_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "sites";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "worker_pay_basis";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "wsa_worker_fk";
            columns: ["worker_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
    };
    Functions: {
      accept_invite: { Args: { p_token: string }; Returns: string };
      add_task_comment: { Args: { p_body: string; p_id: string; p_task_id: string }; Returns: undefined };
      complete_task: { Args: { p_done_at?: string; p_task_id: string }; Returns: undefined };
      create_task: { Args: { p_assignee_id: string; p_due_on: string; p_id: string; p_site_id: string; p_title: string }; Returns: undefined };
      issue_client_invoice: { Args: { p_id: string }; Returns: string };
      save_client_invoice: { Args: { p_id: string; p_invoice: Json; p_lines: Json; p_site_id: string }; Returns: undefined };
      task_days_late: { Args: { p_done_at: string; p_due_on: string; p_now?: string }; Returns: number };
      sync_task_comments: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      sync_task_completions: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      sync_task_photos: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      add_expense_head: { Args: { p_name: string; p_org_id: string }; Returns: undefined };
      active_worker_ids_for_capture: {
        Args: { p_day: string; p_site: string };
        Returns: string[];
      };
      anonymize_worker: { Args: { p_worker_id: string }; Returns: undefined };
      apply_cash_entry: {
        Args: {
          p_amount_paise: number;
          p_category: string;
          p_entry_date: string;
          p_head?: string;
          p_id: string;
          p_note?: string;
          p_quantity?: number;
          p_rate_paise?: number;
          p_reverses_id?: string;
          p_site_id: string;
          p_source?: string;
        };
        Returns: undefined;
      };
      apply_material_voucher: {
        Args: {
          p_id: string;
          p_material_id: string;
          p_note?: string;
          p_occurred_on: string;
          p_party_id?: string;
          p_quantity: number;
          p_to_material_id?: string;
        };
        Returns: undefined;
      };
      apply_material_transaction: {
        Args: {
          p_id: string;
          p_kind: string;
          p_material_id: string;
          p_occurred_on: string;
          p_quantity: number;
          p_reason?: string;
        };
        Returns: undefined;
      };
      apply_party: {
        Args: { p_id: string; p_name: string; p_site_id: string };
        Returns: undefined;
      };
      apply_party_bill: {
        Args: {
          p_amount_paise: number;
          p_entry_date: string;
          p_id: string;
          p_note?: string;
          p_party_id: string;
          p_reverses_id?: string;
          p_site_id: string;
        };
        Returns: undefined;
      };
      apply_worker_advance: {
        Args: {
          p_amount_paise: number;
          p_id: string;
          p_note?: string;
          p_paid_on: string;
          p_reverses_id?: string;
          p_site_id: string;
          p_worker_id: string;
        };
        Returns: undefined;
      };
      archive_site: { Args: { p_site_id: string }; Returns: undefined };
      attendance_correction_matches: {
        Args: {
          p_attendance_date: string;
          p_id: string;
          p_new_note: string;
          p_new_overtime_hours: number;
          p_new_status: string;
          p_reason: string;
          p_site_id: string;
          p_worker_id: string;
        };
        Returns: boolean;
      };
      attendance_day_matches: {
        Args: { p_attendance_date: string; p_id: string; p_site_id: string };
        Returns: boolean;
      };
      attendance_distance_m: {
        Args: {
          p_lat1: number;
          p_lat2: number;
          p_lng1: number;
          p_lng2: number;
        };
        Returns: number;
      };
      attendance_entry_matches: {
        Args: {
          p_attendance_date: string;
          p_id: string;
          p_note: string;
          p_overtime_hours: number;
          p_site_id: string;
          p_status: string;
          p_worker_id: string;
        };
        Returns: boolean;
      };
      attendance_local_date: { Args: { p_ts: string }; Returns: string };
      audit_retention_floor: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      calculate_wage_period: {
        Args: { p_period_id: string };
        Returns: undefined;
      };
      can_attach_report_photo: {
        Args: { p_report_id: string };
        Returns: boolean;
      };
      can_manage_site: { Args: { p_site_id: string }; Returns: boolean };
      can_manage_sites: { Args: { p_org_id: string }; Returns: boolean };
      apply_work_entry: { Args: { p_entry_date: string; p_id: string; p_note?: string; p_quantity: number; p_reverses_id?: string; p_work_order_id: string }; Returns: undefined };
      apply_work_order: { Args: { p_id: string; p_quantity: number; p_rate_paise: number; p_site_id: string; p_subcontractor_id: string; p_unit: string; p_work_type: string }; Returns: undefined };
      is_own_work_entry: { Args: { p_id: string }; Returns: boolean };
      record_subcontractor_payment: { Args: { p_amount_paise: number; p_entry_date: string; p_id: string; p_note?: string; p_site_id: string; p_subcontractor_id: string }; Returns: undefined };
      sync_work_entries: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      sync_work_entry_photos: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      apply_fuel_movement: { Args: { p_amount_paise?: number; p_entry_date: string; p_id: string; p_kind: string; p_litres: number; p_note?: string; p_party_id?: string; p_reverses_id?: string; p_site_id: string; p_vehicle_id?: string }; Returns: undefined };
      apply_vehicle: { Args: { p_id: string; p_meter: string; p_name: string; p_number: string; p_ownership: string; p_party_id?: string; p_rate_paise?: number; p_rate_unit: string; p_site_id: string }; Returns: undefined };
      apply_vehicle_day: { Args: { p_id: string; p_meter?: number; p_note?: string; p_quantity: number; p_reverses_id?: string; p_vehicle_id: string; p_work_date: string }; Returns: undefined };
      sync_fuel_movements: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      sync_vehicle_days: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      apply_store_movement: {
        Args: {
          p_condition?: string;
          p_due_on?: string;
          p_holder_name?: string;
          p_id: string;
          p_issue_id?: string;
          p_item_id: string;
          p_kind: string;
          p_note?: string;
          p_occurred_on: string;
          p_quantity: number;
          p_worker_id?: string;
        };
        Returns: undefined;
      };
      sync_store_movements: { Args: { p_payload: Json; p_record_id: string }; Returns: Database["public"]["CompositeTypes"]["sync_result"] };
      cancel_material_voucher: {
        Args: { p_id: string; p_voucher_id: string };
        Returns: undefined;
      };
      can_record_on_site: { Args: { p_site_id: string }; Returns: boolean };
      can_review_site: { Args: { p_site_id: string }; Returns: boolean };
      can_see_amounts: { Args: { p_org_id: string }; Returns: boolean };
      can_invoice_site: { Args: { p_site_id: string }; Returns: boolean };
      can_view_wages: { Args: { p_org_id: string }; Returns: boolean };
      can_write_own_profile: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      cash_entry_matches: {
        Args: {
          p_amount_paise: number;
          p_category: string;
          p_entry_date: string;
          p_note: string;
          p_reverses_id: string;
          p_row: Omit<
            Database["public"]["Tables"]["cash_entries"]["Row"],
            Database["public"]["Tables"]["cash_entries"]["ComputedFields"]
          >;
          p_site_id: string;
          p_source: string;
          p_uid: string;
        };
        Returns: boolean;
      };
      change_member_role: {
        Args: {
          p_org_id: string;
          p_role: Database["public"]["Enums"]["app_role"];
          p_user_id: string;
        };
        Returns: undefined;
      };
      check_backdate_limit: {
        Args: { p_record_date: string; p_saved_on?: string; p_site_id: string };
        Returns: undefined;
      };
      clear_my_staff_access: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      create_invite: {
        Args: {
          p_email: string;
          p_org_id: string;
          p_role: Database["public"]["Enums"]["app_role"];
        };
        Returns: string;
      };
      create_organization: {
        Args: { p_name: string; p_timezone?: string };
        Returns: string;
      };
      daily_report_matches: {
        Args: {
          p_blockers: string;
          p_headcount: number;
          p_id: string;
          p_next_day_plan: string;
          p_report_date: string;
          p_safety_incident: boolean;
          p_serious_blocker: boolean;
          p_site_id: string;
          p_status: string;
          p_work?: Json;
          p_work_done: string;
        };
        Returns: boolean;
      };
      delete_worker_document: { Args: { p_document_id: string }; Returns: undefined };
      open_worker_document: { Args: { p_action?: string; p_document_id: string }; Returns: string };
      worker_document_opened: { Args: { p_path: string }; Returns: boolean };
      delete_my_account: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      enforce_rate_limit: {
        Args: { p_key: string; p_limit: number; p_window: string };
        Returns: undefined;
      };
      has_site_access: { Args: { p_site_id: string }; Returns: boolean };
      has_worker_access: { Args: { p_worker_id: string }; Returns: boolean };
      import_workers: {
        Args: { p_org_id: string; p_rows: Json };
        Returns: Json;
      };
      is_active_account: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_org_member: { Args: { p_org_id: string }; Returns: boolean };
      is_org_owner: { Args: { p_org_id: string }; Returns: boolean };
      is_own_daily_report: { Args: { p_report_id: string }; Returns: boolean };
      is_own_money_record: { Args: { p_id: string }; Returns: boolean };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      lock_party_balance: {
        Args: { p_party_id: string; p_site_id: string };
        Returns: undefined;
      };
      lock_wage_period: { Args: { p_period_id: string }; Returns: undefined };
      mark_all_present: {
        Args: { p_attendance_date: string; p_site_id: string };
        Returns: number;
      };
      material_transaction_matches: {
        Args: {
          p_kind: string;
          p_material_id: string;
          p_occurred_on: string;
          p_quantity: number;
          p_reason: string;
          p_row: Omit<
            Database["public"]["Tables"]["material_transactions"]["Row"],
            Database["public"]["Tables"]["material_transactions"]["ComputedFields"]
          >;
          p_uid: string;
        };
        Returns: boolean;
      };
      member_names_for_ids: {
        Args: { p_org_id: string; p_user_ids: string[] };
        Returns: {
          full_name: string;
          user_id: string;
        }[];
      };
      minimize_audit_snapshot: { Args: { p_row: Json }; Returns: Json };
      module_enabled: { Args: { p_module: string; p_org_id: string }; Returns: boolean };
      notify_users: {
        Args: {
          p_body: string;
          p_kind: string;
          p_title: string;
          p_user_ids: string[];
        };
        Returns: number;
      };
      my_money_record: {
        Args: { p_id: string };
        Returns: {
          org_id: string;
          site_id: string;
        }[];
      };
      my_payment_request: {
        Args: { p_id: string };
        Returns: Database["public"]["Tables"]["payment_requests"]["Row"][];
      };
      org_member_names: {
        Args: { p_org_id: string };
        Returns: {
          full_name: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        }[];
      };
      org_pending_invites: {
        Args: { p_org_id: string };
        Returns: {
          email: string;
          expired: boolean;
          role: Database["public"]["Enums"]["app_role"];
        }[];
      };
      party_entry_matches: {
        Args: {
          p_amount_paise: number;
          p_entry_date: string;
          p_kind: string;
          p_note: string;
          p_party_id: string;
          p_reverses_id: string;
          p_row: Omit<
            Database["public"]["Tables"]["party_entries"]["Row"],
            Database["public"]["Tables"]["party_entries"]["ComputedFields"]
          >;
          p_site_id: string;
          p_uid: string;
        };
        Returns: boolean;
      };
      party_owed_paise: {
        Args: { p_party_id: string; p_site_id: string };
        Returns: number;
      };
      prepare_my_account_deletion: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      purge_audit_log: {
        Args: { p_before: string; p_reason: string };
        Returns: number;
      };
      purge_closed_tenant: { Args: { p_org_id: string }; Returns: boolean };
      record_party_payment: {
        Args: {
          p_amount_paise: number;
          p_entry_date: string;
          p_id: string;
          p_note: string;
          p_party_id: string;
          p_reverses_id: string;
          p_site_id: string;
        };
        Returns: undefined;
      };
      record_tenant_closure: { Args: { p_org_id: string }; Returns: undefined };
      register_push_token: { Args: { p_token: string }; Returns: undefined };
      remove_member: {
        Args: { p_org_id: string; p_user_id: string };
        Returns: undefined;
      };
      reopen_wage_period: {
        Args: { p_period_id: string; p_reason: string };
        Returns: undefined;
      };
      report_photo_matches: {
        Args: {
          p_caption: string;
          p_content_type: string;
          p_id: string;
          p_report_id: string;
          p_size_bytes: number;
          p_storage_path: string;
        };
        Returns: boolean;
      };
      resend_invite: { Args: { p_invite_id: string }; Returns: string };
      review_attendance_correction: {
        Args: {
          p_approve: boolean;
          p_correction_id: string;
          p_reason?: string;
        };
        Returns: undefined;
      };
      review_attendance_day: {
        Args: { p_approve: boolean; p_day_id: string; p_reason?: string };
        Returns: undefined;
      };
      review_daily_report: {
        Args: { p_note?: string; p_report_id: string };
        Returns: undefined;
      };
      review_material_request: {
        Args: { p_decision: string; p_reason?: string; p_request_id: string };
        Returns: undefined;
      };
      review_payment_request: {
        Args: {
          p_decision: string;
          p_paid_on?: string;
          p_reason?: string;
          p_request_id: string;
          p_source?: string;
        };
        Returns: undefined;
      };
      review_site: {
        Args: { p_decision: string; p_reason?: string; p_site_id: string };
        Returns: undefined;
      };
      revoke_invite: { Args: { p_invite_id: string }; Returns: undefined };
      run_audit_retention: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      run_tenant_retention: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      send_back_daily_report: {
        Args: { p_reason: string; p_report_id: string };
        Returns: undefined;
      };
      set_backdate_limit: {
        Args: { p_days: number; p_site_id: string; p_user_id: string };
        Returns: undefined;
      };
      set_hide_amounts: {
        Args: { p_hidden: boolean; p_org_id: string; p_user_id: string };
        Returns: undefined;
      };
      set_module_enabled: {
        Args: { p_enabled: boolean; p_module: string; p_org_id: string };
        Returns: undefined;
      };
      site_visit_matches: {
        Args: {
          p_check_in_at: string;
          p_check_in_lat: number;
          p_check_in_lng: number;
          p_check_in_reason: string;
          p_check_out_at: string;
          p_check_out_lat: number;
          p_check_out_lng: number;
          p_check_out_reason: string;
          p_has_check_out: boolean;
          p_id: string;
          p_site_id: string;
        };
        Returns: boolean;
      };
      staff_org_usage: {
        Args: Record<PropertyKey, never>;
        Returns: {
          accountants: number;
          active_users_28d: number;
          attendance_marks: number;
          created_at: string;
          daily_reports: number;
          last_active: string;
          last_sign_in: string;
          material_entries: number;
          org_id: string;
          org_name: string;
          owners: number;
          project_managers: number;
          site_check_ins: number;
          sites: number;
          supervisors: number;
          week_start: string;
          weekly_records: number[];
          workers: number;
        }[];
      };
      sync_attendance_corrections: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_attendance_days: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_attendance_entries: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_cash_entries: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_daily_reports: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_material_requests: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_material_transactions: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_money_photos: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_parties: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_party_entries: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_payment_requests: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_push: { Args: { p_batch: Json }; Returns: Json };
      sync_push_envelope_error: { Args: { p_reason: string }; Returns: Json };
      sync_report_photos: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_site_visits: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      sync_worker_advances: {
        Args: { p_payload: Json; p_record_id: string };
        Returns: Database["public"]["CompositeTypes"]["sync_result"];
        SetofOptions: {
          from: "*";
          to: "sync_result";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      tenant_retention_delete_allowed: {
        Args: { p_org_id: string; p_phase: string };
        Returns: boolean;
      };
      test_as: { Args: { u: string }; Returns: undefined };
      test_as_anon: { Args: Record<PropertyKey, never>; Returns: undefined };
      test_assert: { Args: { msg: string; ok: boolean }; Returns: undefined };
      undo_payment_request: {
        Args: { p_request_id: string };
        Returns: undefined;
      };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      wage_compute_days: {
        Args: { p_end: string; p_org_id: string; p_start: string };
        Returns: {
          day_amount: number;
          overtime_amount: number;
          overtime_hours: number;
          payable_days: number;
          payable_overtime_hours: number;
          rate: number;
          site_id: string;
          status: string;
          work_date: string;
          worker_id: string;
        }[];
      };
      wage_max_overtime_hours: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      wage_overtime_multiplier: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      wage_period_attendance_changes: {
        Args: { p_period_id: string };
        Returns: {
          amount_difference: number;
          change: string;
          current_overtime_hours: number;
          current_status: string;
          site_id: string;
          snapshot_overtime_hours: number;
          snapshot_status: string;
          work_date: string;
          worker_id: string;
        }[];
      };
      wage_recalculate: { Args: { p_period_id: string }; Returns: undefined };
      wage_standard_day_hours: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      worker_advance_matches: {
        Args: {
          p_amount_paise: number;
          p_note: string;
          p_paid_on: string;
          p_reverses_id: string;
          p_row: Omit<
            Database["public"]["Tables"]["worker_advances"]["Row"],
            Database["public"]["Tables"]["worker_advances"]["ComputedFields"]
          >;
          p_site_id: string;
          p_uid: string;
          p_worker_id: string;
        };
        Returns: boolean;
      };
      worker_code_sort_key: {
        Args: { "": Database["public"]["Tables"]["workers"]["Row"] };
        Returns: {
          error: true;
        } & "the function public.worker_code_sort_key with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache";
      };
      worker_ledger: {
        Args: { p_org_id: string; p_worker_id: string };
        Returns: {
          earned_paise: number | null;
          month: string;
          no_rate_days: number;
          paid_paise: number | null;
          working_days: number;
        }[];
      };
      worker_rate_on: {
        Args: { p_on: string; p_worker_id: string };
        Returns: number;
      };
      worker_was_rostered: {
        Args: {
          p_day: string;
          p_org: string;
          p_site: string;
          p_worker: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: "owner" | "project_manager" | "supervisor" | "accountant";
      sync_verdict: "accepted" | "conflict" | "rejected" | "retryable_error";
    };
    CompositeTypes: {
      sync_result: {
        verdict: Database["public"]["Enums"]["sync_verdict"] | null;
        reason: string | null;
      };
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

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
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "project_manager", "supervisor", "accountant"],
      sync_verdict: ["accepted", "conflict", "rejected", "retryable_error"],
    },
  },
} as const;
