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
      app_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: Json
          outcome: string
          reason: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: Json
          outcome: string
          reason?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: Json
          outcome?: string
          reason?: string | null
        }
        Relationships: []
      }
      app_documents: {
        Row: {
          confidence: number | null
          created_at: string
          document_type: string
          extracted_fields: Json
          extraction_status: string
          file_size: number
          id: string
          mime_type: string
          original_name: string
          review_reason: string | null
          sha256: string
          storage_path: string
          updated_at: string
          uploaded_by: string
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          document_type?: string
          extracted_fields?: Json
          extraction_status?: string
          file_size: number
          id?: string
          mime_type: string
          original_name: string
          review_reason?: string | null
          sha256: string
          storage_path: string
          updated_at?: string
          uploaded_by: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          document_type?: string
          extracted_fields?: Json
          extraction_status?: string
          file_size?: number
          id?: string
          mime_type?: string
          original_name?: string
          review_reason?: string | null
          sha256?: string
          storage_path?: string
          updated_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      app_notifications: {
        Row: {
          body: string
          created_at: string
          dedupe_key: string
          entity_id: string | null
          entity_type: string | null
          event_type: string
          id: string
          read_at: string | null
          recipient_id: string
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          dedupe_key: string
          entity_id?: string | null
          entity_type?: string | null
          event_type: string
          id?: string
          read_at?: string | null
          recipient_id: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          dedupe_key?: string
          entity_id?: string | null
          entity_type?: string | null
          event_type?: string
          id?: string
          read_at?: string | null
          recipient_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      it_asset_events: {
        Row: {
          actor_id: string
          asset_id: string
          created_at: string
          event_type: string
          from_custodian: string | null
          from_status: string | null
          id: string
          location: string | null
          notes: string | null
          to_custodian: string | null
          to_status: string | null
        }
        Insert: {
          actor_id: string
          asset_id: string
          created_at?: string
          event_type: string
          from_custodian?: string | null
          from_status?: string | null
          id?: string
          location?: string | null
          notes?: string | null
          to_custodian?: string | null
          to_status?: string | null
        }
        Update: {
          actor_id?: string
          asset_id?: string
          created_at?: string
          event_type?: string
          from_custodian?: string | null
          from_status?: string | null
          id?: string
          location?: string | null
          notes?: string | null
          to_custodian?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "it_asset_events_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "it_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      it_assets: {
        Row: {
          asset_tag: string
          category: string
          condition: string
          created_at: string
          custodian: string
          department: string
          id: string
          last_audited_at: string | null
          location: string
          manufacturer: string
          model: string
          purchase_cost: number
          purchase_order: string | null
          serial_number: string
          status: string
          updated_at: string
          warranty_end: string | null
          warranty_start: string | null
        }
        Insert: {
          asset_tag: string
          category: string
          condition?: string
          created_at?: string
          custodian: string
          department: string
          id?: string
          last_audited_at?: string | null
          location: string
          manufacturer: string
          model: string
          purchase_cost?: number
          purchase_order?: string | null
          serial_number: string
          status: string
          updated_at?: string
          warranty_end?: string | null
          warranty_start?: string | null
        }
        Update: {
          asset_tag?: string
          category?: string
          condition?: string
          created_at?: string
          custodian?: string
          department?: string
          id?: string
          last_audited_at?: string | null
          location?: string
          manufacturer?: string
          model?: string
          purchase_cost?: number
          purchase_order?: string | null
          serial_number?: string
          status?: string
          updated_at?: string
          warranty_end?: string | null
          warranty_start?: string | null
        }
        Relationships: []
      }
      it_employee_asset_assignments: {
        Row: {
          asset_model: string
          created_at: string
          created_by: string
          department: string
          designation: string
          doj: string
          employee_id: string
          employee_name: string
          id: string
          remarks: string
          serial_number: string
          updated_at: string
        }
        Insert: {
          asset_model?: string
          created_at?: string
          created_by: string
          department?: string
          designation?: string
          doj?: string
          employee_id: string
          employee_name: string
          id?: string
          remarks?: string
          serial_number: string
          updated_at?: string
        }
        Update: {
          asset_model?: string
          created_at?: string
          created_by?: string
          department?: string
          designation?: string
          doj?: string
          employee_id?: string
          employee_name?: string
          id?: string
          remarks?: string
          serial_number?: string
          updated_at?: string
        }
        Relationships: []
      }
      it_employee_asset_requests: {
        Row: {
          category: string
          created_at: string
          id: string
          justification: string
          needed_by: string
          request_number: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          category: string
          created_at?: string
          id?: string
          justification: string
          needed_by: string
          request_number: string
          requester_id: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          justification?: string
          needed_by?: string
          request_number?: string
          requester_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "it_employee_asset_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      it_goods_receipts: {
        Row: {
          accepted_quantity: number
          created_at: string
          discrepancy_note: string | null
          id: string
          ordered_quantity: number
          purchase_order: string
          receipt_number: string
          received_by: string
          received_date: string
          rejected_quantity: number
          status: string
          vendor: string
        }
        Insert: {
          accepted_quantity: number
          created_at?: string
          discrepancy_note?: string | null
          id?: string
          ordered_quantity: number
          purchase_order: string
          receipt_number: string
          received_by: string
          received_date?: string
          rejected_quantity: number
          status?: string
          vendor: string
        }
        Update: {
          accepted_quantity?: number
          created_at?: string
          discrepancy_note?: string | null
          id?: string
          ordered_quantity?: number
          purchase_order?: string
          receipt_number?: string
          received_by?: string
          received_date?: string
          rejected_quantity?: number
          status?: string
          vendor?: string
        }
        Relationships: []
      }
      it_invoices: {
        Row: {
          approved_at: string | null
          confidence: number
          created_at: string
          currency_code: string
          document_id: string | null
          extracted_fields: Json
          extraction_status: string
          id: string
          invoice_date: string
          invoice_number: string
          issue: string | null
          matched_at: string | null
          purchase_order: string
          status: string
          total: number
          vendor: string
        }
        Insert: {
          approved_at?: string | null
          confidence?: number
          created_at?: string
          currency_code?: string
          document_id?: string | null
          extracted_fields?: Json
          extraction_status?: string
          id?: string
          invoice_date?: string
          invoice_number: string
          issue?: string | null
          matched_at?: string | null
          purchase_order?: string
          status: string
          total: number
          vendor: string
        }
        Update: {
          approved_at?: string | null
          confidence?: number
          created_at?: string
          currency_code?: string
          document_id?: string | null
          extracted_fields?: Json
          extraction_status?: string
          id?: string
          invoice_date?: string
          invoice_number?: string
          issue?: string | null
          matched_at?: string | null
          purchase_order?: string
          status?: string
          total?: number
          vendor?: string
        }
        Relationships: []
      }
      it_maintenance_records: {
        Row: {
          asset_id: string
          completed_at: string | null
          cost: number
          created_at: string
          created_by: string
          downtime_hours: number
          id: string
          issue: string
          notes: string | null
          priority: string
          provider: string
          started_at: string
          status: string
        }
        Insert: {
          asset_id: string
          completed_at?: string | null
          cost?: number
          created_at?: string
          created_by: string
          downtime_hours?: number
          id?: string
          issue: string
          notes?: string | null
          priority?: string
          provider?: string
          started_at?: string
          status?: string
        }
        Update: {
          asset_id?: string
          completed_at?: string | null
          cost?: number
          created_at?: string
          created_by?: string
          downtime_hours?: number
          id?: string
          issue?: string
          notes?: string | null
          priority?: string
          provider?: string
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "it_maintenance_records_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "it_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      it_purchase_requests: {
        Row: {
          amount: number
          created_at: string
          department: string
          id: string
          needed_by: string
          request_number: string
          requester: string
          status: string
          title: string
        }
        Insert: {
          amount: number
          created_at?: string
          department: string
          id?: string
          needed_by: string
          request_number: string
          requester: string
          status: string
          title: string
        }
        Update: {
          amount?: number
          created_at?: string
          department?: string
          id?: string
          needed_by?: string
          request_number?: string
          requester?: string
          status?: string
          title?: string
        }
        Relationships: []
      }
      it_tickets: {
        Row: {
          assignee: string
          category: string
          created_at: string
          due_label: string
          id: string
          priority: string
          requester: string
          status: string
          ticket_number: string
          title: string
        }
        Insert: {
          assignee?: string
          category?: string
          created_at?: string
          due_label?: string
          id?: string
          priority: string
          requester: string
          status: string
          ticket_number: string
          title: string
        }
        Update: {
          assignee?: string
          category?: string
          created_at?: string
          due_label?: string
          id?: string
          priority?: string
          requester?: string
          status?: string
          ticket_number?: string
          title?: string
        }
        Relationships: []
      }
      it_write_off_requests: {
        Row: {
          asset_id: string
          created_at: string
          id: string
          reason: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          asset_id: string
          created_at?: string
          id?: string
          reason: string
          requester_id: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          id?: string
          reason?: string
          requester_id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "it_write_off_requests_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "it_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "it_write_off_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          department: string
          email: string
          full_name: string
          id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          department?: string
          email: string
          full_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          department?: string
          email?: string
          full_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      sequences: {
        Row: {
          name: string
          value: number
        }
        Insert: {
          name: string
          value?: number
        }
        Update: {
          name?: string
          value?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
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
      workspace_settings: {
        Row: {
          id: string
          settings: Json
          updated_at: string
        }
        Insert: {
          id: string
          settings?: Json
          updated_at?: string
        }
        Update: {
          id?: string
          settings?: Json
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_update_user: {
        Args: {
          _active?: boolean
          _role?: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      asset_assignment_upsert: {
        Args: {
          p_assignment_id: string
          p_department: string
          p_designation: string
          p_doj: string
          p_employee_id: string
          p_employee_name: string
          p_remarks: string
          p_serial_number: string
        }
        Returns: string
      }
      audit_log: {
        Args: {
          _action: string
          _entity_id: string
          _entity_type: string
          _metadata?: Json
          _outcome?: string
          _reason?: string
        }
        Returns: undefined
      }
      create_employee_request: {
        Args: { _category: string; _justification: string; _needed_by: string }
        Returns: {
          category: string
          created_at: string
          id: string
          justification: string
          needed_by: string
          request_number: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "it_employee_asset_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_purchase_request: {
        Args: {
          _amount: number
          _department: string
          _needed_by: string
          _requester?: string
          _title: string
        }
        Returns: {
          amount: number
          created_at: string
          department: string
          id: string
          needed_by: string
          request_number: string
          requester: string
          status: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "it_purchase_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_receipt: {
        Args: {
          _accepted: number
          _discrepancy_note?: string
          _ordered: number
          _purchase_order: string
          _received_date: string
          _rejected: number
          _vendor: string
        }
        Returns: {
          accepted_quantity: number
          created_at: string
          discrepancy_note: string | null
          id: string
          ordered_quantity: number
          purchase_order: string
          receipt_number: string
          received_by: string
          received_date: string
          rejected_quantity: number
          status: string
          vendor: string
        }
        SetofOptions: {
          from: "*"
          to: "it_goods_receipts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_ticket: {
        Args: {
          _assignee?: string
          _category?: string
          _due_label?: string
          _priority?: string
          _requester?: string
          _title: string
        }
        Returns: {
          assignee: string
          category: string
          created_at: string
          due_label: string
          id: string
          priority: string
          requester: string
          status: string
          ticket_number: string
          title: string
        }
        SetofOptions: {
          from: "*"
          to: "it_tickets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_write_off: {
        Args: { _asset_id: string; _reason: string }
        Returns: {
          asset_id: string
          created_at: string
          id: string
          reason: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "it_write_off_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      dashboard_activity: { Args: never; Returns: Json }
      employee_request_review: {
        Args: { p_note: string; p_request_id: string; p_status: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_active_user: { Args: never; Returns: boolean }
      my_role: { Args: never; Returns: Database["public"]["Enums"]["app_role"] }
      next_number: { Args: { _name: string }; Returns: number }
      notify_user: {
        Args: {
          _body: string
          _dedupe_key?: string
          _entity_id?: string
          _entity_type?: string
          _event_type: string
          _recipient: string
          _title: string
        }
        Returns: undefined
      }
      record_asset_event: {
        Args: { _asset_id: string; _event_type: string; _payload?: Json }
        Returns: {
          asset_tag: string
          category: string
          condition: string
          created_at: string
          custodian: string
          department: string
          id: string
          last_audited_at: string | null
          location: string
          manufacturer: string
          model: string
          purchase_cost: number
          purchase_order: string | null
          serial_number: string
          status: string
          updated_at: string
          warranty_end: string | null
          warranty_start: string | null
        }
        SetofOptions: {
          from: "*"
          to: "it_assets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      register_asset: {
        Args: { _asset: Json }
        Returns: {
          asset_tag: string
          category: string
          condition: string
          created_at: string
          custodian: string
          department: string
          id: string
          last_audited_at: string | null
          location: string
          manufacturer: string
          model: string
          purchase_cost: number
          purchase_order: string | null
          serial_number: string
          status: string
          updated_at: string
          warranty_end: string | null
          warranty_start: string | null
        }
        SetofOptions: {
          from: "*"
          to: "it_assets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_employee_request: {
        Args: { _decision: string; _id: string; _note?: string }
        Returns: {
          category: string
          created_at: string
          id: string
          justification: string
          needed_by: string
          request_number: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "it_employee_asset_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_write_off: {
        Args: { _decision: string; _id: string; _note?: string }
        Returns: {
          asset_id: string
          created_at: string
          id: string
          reason: string
          requester_id: string
          review_note: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "it_write_off_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      write_off_review: {
        Args: { p_note: string; p_request_id: string; p_status: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "it_asset_manager"
        | "procurement_officer"
        | "finance_officer"
        | "approver"
        | "employee"
        | "auditor"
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
      app_role: [
        "admin",
        "it_asset_manager",
        "procurement_officer",
        "finance_officer",
        "approver",
        "employee",
        "auditor",
      ],
    },
  },
} as const
