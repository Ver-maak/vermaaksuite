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
      accounting_periods: {
        Row: {
          created_at: string
          ends_on: string
          financial_year_id: string
          id: string
          legal_entity_id: string
          organisation_id: string
          starts_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_on: string
          financial_year_id: string
          id?: string
          legal_entity_id: string
          organisation_id: string
          starts_on: string
          status?: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          financial_year_id?: string
          id?: string
          legal_entity_id?: string
          organisation_id?: string
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_periods_organisation_id_legal_entity_id_financi_fkey"
            columns: ["organisation_id", "legal_entity_id", "financial_year_id"]
            isOneToOne: false
            referencedRelation: "financial_years"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          body: string
          cancelled_at: string | null
          created_at: string
          created_by: string
          ends_at: string
          id: string
          kind: string
          organisation_ids: string[]
          starts_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          body: string
          cancelled_at?: string | null
          created_at?: string
          created_by: string
          ends_at: string
          id?: string
          kind?: string
          organisation_ids?: string[]
          starts_at?: string
          title: string
        }
        Update: {
          audience?: string
          body?: string
          cancelled_at?: string | null
          created_at?: string
          created_by?: string
          ends_at?: string
          id?: string
          kind?: string
          organisation_ids?: string[]
          starts_at?: string
          title?: string
        }
        Relationships: []
      }
      app_catalogue: {
        Row: {
          app_key: string
          built: boolean
          flags: NonNullable<Json>
          release_status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          app_key: string
          built?: boolean
          flags?: NonNullable<Json>
          release_status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          app_key?: string
          built?: boolean
          flags?: NonNullable<Json>
          release_status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      app_requests: {
        Row: {
          app_key: string
          created_at: string
          id: string
          kind: string
          organisation_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_key: string
          created_at?: string
          id?: string
          kind: string
          organisation_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          user_id: string
        }
        Update: {
          app_key?: string
          created_at?: string
          id?: string
          kind?: string
          organisation_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_requests_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: string
          organisation_id: string
          record_id: string
          record_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          organisation_id: string
          record_id: string
          record_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          organisation_id?: string
          record_id?: string
          record_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_statement_lines: {
        Row: {
          account_id: string
          amount: number
          description: string
          fingerprint: string
          id: string
          journal_line_id: string | null
          legal_entity_id: string
          matched_at: string | null
          matched_by: string | null
          organisation_id: string
          position: number
          reference: string
          statement_id: string
          transaction_date: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          description?: string
          fingerprint: string
          id?: string
          journal_line_id?: string | null
          legal_entity_id: string
          matched_at?: string | null
          matched_by?: string | null
          organisation_id: string
          position: number
          reference?: string
          statement_id: string
          transaction_date: string
        }
        Update: {
          account_id?: string
          amount?: number
          description?: string
          fingerprint?: string
          id?: string
          journal_line_id?: string | null
          legal_entity_id?: string
          matched_at?: string | null
          matched_by?: string | null
          organisation_id?: string
          position?: number
          reference?: string
          statement_id?: string
          transaction_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_lines_journal_line_id_fkey"
            columns: ["journal_line_id"]
            isOneToOne: true
            referencedRelation: "journal_entry_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bank_statement_lines_organisation_id_legal_entity_id_accou_fkey"
            columns: ["organisation_id", "legal_entity_id", "account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "bank_statement_lines_organisation_id_legal_entity_id_state_fkey"
            columns: ["organisation_id", "legal_entity_id", "statement_id"]
            isOneToOne: false
            referencedRelation: "bank_statements"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      bank_statements: {
        Row: {
          account_id: string
          closing_balance: number
          created_at: string
          created_by: string
          ends_on: string
          id: string
          import_key: string
          legal_entity_id: string
          name: string
          opening_balance: number
          organisation_id: string
          reconciled_at: string | null
          reconciled_by: string | null
          starts_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          closing_balance: number
          created_at?: string
          created_by: string
          ends_on: string
          id?: string
          import_key: string
          legal_entity_id: string
          name: string
          opening_balance: number
          organisation_id: string
          reconciled_at?: string | null
          reconciled_by?: string | null
          starts_on: string
          status?: string
        }
        Update: {
          account_id?: string
          closing_balance?: number
          created_at?: string
          created_by?: string
          ends_on?: string
          id?: string
          import_key?: string
          legal_entity_id?: string
          name?: string
          opening_balance?: number
          organisation_id?: string
          reconciled_at?: string | null
          reconciled_by?: string | null
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_statements_organisation_id_legal_entity_id_account_id_fkey"
            columns: ["organisation_id", "legal_entity_id", "account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      books_approval_rules: {
        Row: {
          bill_limit: number | null
          journal_limit: number | null
          legal_entity_id: string
          organisation_id: string
          payment_limit: number | null
          prevent_self_approval: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          bill_limit?: number | null
          journal_limit?: number | null
          legal_entity_id: string
          organisation_id: string
          payment_limit?: number | null
          prevent_self_approval?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bill_limit?: number | null
          journal_limit?: number | null
          legal_entity_id?: string
          organisation_id?: string
          payment_limit?: number | null
          prevent_self_approval?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "books_approval_rules_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      books_approvals: {
        Row: {
          amount: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          label: string
          legal_entity_id: string
          note: string
          organisation_id: string
          record_id: string
          record_type: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          label: string
          legal_entity_id: string
          note?: string
          organisation_id: string
          record_id: string
          record_type: string
          requested_by: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          label?: string
          legal_entity_id?: string
          note?: string
          organisation_id?: string
          record_id?: string
          record_type?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "books_approvals_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      books_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          legal_entity_id: string
          mime_type: string
          organisation_id: string
          path: string
          record_id: string
          record_type: string
          size_bytes: number
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          legal_entity_id: string
          mime_type: string
          organisation_id: string
          path: string
          record_id: string
          record_type: string
          size_bytes: number
          uploaded_by: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          legal_entity_id?: string
          mime_type?: string
          organisation_id?: string
          path?: string
          record_id?: string
          record_type?: string
          size_bytes?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "books_attachments_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      books_budgets: {
        Row: {
          account_id: string
          amount: number
          financial_year_id: string
          legal_entity_id: string
          organisation_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          financial_year_id: string
          legal_entity_id: string
          organisation_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          amount?: number
          financial_year_id?: string
          legal_entity_id?: string
          organisation_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "books_budgets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_budgets_financial_year_id_fkey"
            columns: ["financial_year_id"]
            isOneToOne: false
            referencedRelation: "financial_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_budgets_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      books_credits: {
        Row: {
          account_id: string
          amount_applied: number
          amount_refunded: number
          created_at: string
          created_by: string
          credit_date: string
          credit_number: string
          id: string
          idempotency_key: string
          journal_entry_id: string
          kind: string
          legal_entity_id: string
          net_amount: number
          organisation_id: string
          party_id: string
          reason: string
          status: string
          tax_amount: number
          total: number
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount_applied?: number
          amount_refunded?: number
          created_at?: string
          created_by: string
          credit_date: string
          credit_number: string
          id?: string
          idempotency_key: string
          journal_entry_id: string
          kind: string
          legal_entity_id: string
          net_amount: number
          organisation_id: string
          party_id: string
          reason?: string
          status?: string
          tax_amount?: number
          total: number
        }
        Update: {
          account_id?: string
          amount_applied?: number
          amount_refunded?: number
          created_at?: string
          created_by?: string
          credit_date?: string
          credit_number?: string
          id?: string
          idempotency_key?: string
          journal_entry_id?: string
          kind?: string
          legal_entity_id?: string
          net_amount?: number
          organisation_id?: string
          party_id?: string
          reason?: string
          status?: string
          tax_amount?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "books_credits_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_credits_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_credits_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_credits_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["id"]
          },
        ]
      }
      books_expenses: {
        Row: {
          account_id: string
          amount: number
          created_at: string
          created_by: string
          description: string
          expense_date: string
          expense_number: string
          id: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          money_account_id: string
          organisation_id: string
          status: string
          supplier_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          created_at?: string
          created_by: string
          description: string
          expense_date: string
          expense_number: string
          id?: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          money_account_id: string
          organisation_id: string
          status?: string
          supplier_id?: string | null
        }
        Update: {
          account_id?: string
          amount?: number
          created_at?: string
          created_by?: string
          description?: string
          expense_date?: string
          expense_number?: string
          id?: string
          idempotency_key?: string
          journal_entry_id?: string
          legal_entity_id?: string
          money_account_id?: string
          organisation_id?: string
          status?: string
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "books_expenses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_expenses_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_expenses_money_account_id_fkey"
            columns: ["money_account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_expenses_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_expenses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["id"]
          },
        ]
      }
      books_form_progress: {
        Row: {
          form_key: string
          organisation_id: string
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          form_key: string
          organisation_id: string
          payload: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          form_key?: string
          organisation_id?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "books_form_progress_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_form_progress_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      books_items: {
        Row: {
          archived_at: string | null
          created_at: string
          description: string
          id: string
          income_account_id: string | null
          kind: string
          legal_entity_id: string
          name: string
          organisation_id: string
          tax_rate_id: string | null
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          description?: string
          id?: string
          income_account_id?: string | null
          kind?: string
          legal_entity_id: string
          name: string
          organisation_id: string
          tax_rate_id?: string | null
          unit_price?: number
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          description?: string
          id?: string
          income_account_id?: string | null
          kind?: string
          legal_entity_id?: string
          name?: string
          organisation_id?: string
          tax_rate_id?: string | null
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "books_items_income_account_id_fkey"
            columns: ["income_account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "books_items_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "books_settings"
            referencedColumns: ["organisation_id", "legal_entity_id"]
          },
          {
            foreignKeyName: "books_items_tax_rate_id_fkey"
            columns: ["tax_rate_id"]
            isOneToOne: false
            referencedRelation: "books_tax_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      books_settings: {
        Row: {
          business_address: string
          business_email: string
          business_name: string
          business_phone: string
          business_tin: string
          created_at: string
          financial_year_start_month: number
          invoice_prefix: string
          legal_entity_id: string
          logo_data: string
          next_invoice_number: number
          opening_skipped: boolean
          organisation_id: string
          payment_instructions: string
          payment_terms_days: number
          setup_dismissed: boolean
          tax_registered: boolean
          tax_registration_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_address?: string
          business_email?: string
          business_name?: string
          business_phone?: string
          business_tin?: string
          created_at?: string
          financial_year_start_month?: number
          invoice_prefix?: string
          legal_entity_id: string
          logo_data?: string
          next_invoice_number?: number
          opening_skipped?: boolean
          organisation_id: string
          payment_instructions?: string
          payment_terms_days?: number
          setup_dismissed?: boolean
          tax_registered?: boolean
          tax_registration_number?: string
          updated_at?: string
        }
        Update: {
          business_address?: string
          business_email?: string
          business_name?: string
          business_phone?: string
          business_tin?: string
          created_at?: string
          financial_year_start_month?: number
          invoice_prefix?: string
          legal_entity_id?: string
          logo_data?: string
          next_invoice_number?: number
          opening_skipped?: boolean
          organisation_id?: string
          payment_instructions?: string
          payment_terms_days?: number
          setup_dismissed?: boolean
          tax_registered?: boolean
          tax_registration_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "books_settings_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      books_tax_rates: {
        Row: {
          active: boolean
          code: string
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          legal_entity_id: string
          name: string
          organisation_id: string
          rate: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          effective_from: string
          effective_to?: string | null
          id?: string
          legal_entity_id: string
          name: string
          organisation_id: string
          rate: number
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          legal_entity_id?: string
          name?: string
          organisation_id?: string
          rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "books_tax_rates_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      branches: {
        Row: {
          created_at: string
          id: string
          legal_entity_id: string
          location: string
          name: string
          organisation_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          legal_entity_id: string
          location?: string
          name: string
          organisation_id: string
        }
        Update: {
          created_at?: string
          id?: string
          legal_entity_id?: string
          location?: string
          name?: string
          organisation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branches_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      business_parties: {
        Row: {
          archived_at: string | null
          billing_address: string
          created_at: string
          email: string
          id: string
          kind: string
          name: string
          organisation_id: string
          tax_id: string
          telephone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          billing_address?: string
          created_at?: string
          email?: string
          id?: string
          kind?: string
          name: string
          organisation_id: string
          tax_id?: string
          telephone?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          billing_address?: string
          created_at?: string
          email?: string
          id?: string
          kind?: string
          name?: string
          organisation_id?: string
          tax_id?: string
          telephone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "business_parties_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      chart_of_accounts: {
        Row: {
          account_type: string
          active: boolean
          cash_equivalent: boolean
          code: string
          created_at: string
          id: string
          legal_entity_id: string
          name: string
          organisation_id: string
          parent_id: string | null
          system_key: string | null
        }
        ComputedFields: never
        Insert: {
          account_type: string
          active?: boolean
          cash_equivalent?: boolean
          code: string
          created_at?: string
          id?: string
          legal_entity_id: string
          name: string
          organisation_id: string
          parent_id?: string | null
          system_key?: string | null
        }
        Update: {
          account_type?: string
          active?: boolean
          cash_equivalent?: boolean
          code?: string
          created_at?: string
          id?: string
          legal_entity_id?: string
          name?: string
          organisation_id?: string
          parent_id?: string | null
          system_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chart_of_accounts_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "chart_of_accounts_organisation_id_legal_entity_id_parent_i_fkey"
            columns: ["organisation_id", "legal_entity_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      departments: {
        Row: {
          branch_id: string | null
          created_at: string
          id: string
          name: string
          organisation_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          id?: string
          name: string
          organisation_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          id?: string
          name?: string
          organisation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_organisation_id_branch_id_fkey"
            columns: ["organisation_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "departments_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      document_settlements: {
        Row: {
          amount: number
          created_at: string
          doc_id: string
          doc_type: string
          id: string
          journal_entry_id: string | null
          kind: string
          legal_entity_id: string
          organisation_id: string
          settle_date: string
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          doc_id: string
          doc_type: string
          id?: string
          journal_entry_id?: string | null
          kind: string
          legal_entity_id: string
          organisation_id: string
          settle_date: string
          source_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          doc_id?: string
          doc_type?: string
          id?: string
          journal_entry_id?: string | null
          kind?: string
          legal_entity_id?: string
          organisation_id?: string
          settle_date?: string
          source_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_settlements_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_years: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          legal_entity_id: string
          name: string
          organisation_id: string
          starts_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          legal_entity_id: string
          name: string
          organisation_id: string
          starts_on: string
          status?: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          legal_entity_id?: string
          name?: string
          organisation_id?: string
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_years_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      invoice_events: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          invoice_id: string
          kind: string
          legal_entity_id: string
          organisation_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          invoice_id: string
          kind: string
          legal_entity_id: string
          organisation_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          invoice_id?: string
          kind?: string
          legal_entity_id?: string
          organisation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_events_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_lines: {
        Row: {
          description: string
          discount_amount: number
          discount_rate: number
          id: string
          invoice_id: string
          legal_entity_id: string
          line_subtotal: number
          line_total: number
          net_amount: number
          organisation_id: string
          position: number
          quantity: number
          revenue_account_id: string
          tax_amount: number
          tax_rate_id: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          description: string
          discount_amount: number
          discount_rate?: number
          id?: string
          invoice_id: string
          legal_entity_id: string
          line_subtotal: number
          line_total: number
          net_amount: number
          organisation_id: string
          position?: number
          quantity: number
          revenue_account_id: string
          tax_amount: number
          tax_rate_id?: string | null
          unit_price: number
        }
        Update: {
          description?: string
          discount_amount?: number
          discount_rate?: number
          id?: string
          invoice_id?: string
          legal_entity_id?: string
          line_subtotal?: number
          line_total?: number
          net_amount?: number
          organisation_id?: string
          position?: number
          quantity?: number
          revenue_account_id?: string
          tax_amount?: number
          tax_rate_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lines_organisation_id_legal_entity_id_invoice_id_fkey"
            columns: ["organisation_id", "legal_entity_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "invoice_lines_organisation_id_legal_entity_id_revenue_acco_fkey"
            columns: [
              "organisation_id",
              "legal_entity_id",
              "revenue_account_id",
            ]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "invoice_lines_organisation_id_legal_entity_id_tax_rate_id_fkey"
            columns: ["organisation_id", "legal_entity_id", "tax_rate_id"]
            isOneToOne: false
            referencedRelation: "books_tax_rates"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      invoice_share_links: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          invoice_id: string
          last_viewed_at: string | null
          legal_entity_id: string
          organisation_id: string
          revoked_at: string | null
          token_hash: string
          view_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at: string
          id?: string
          invoice_id: string
          last_viewed_at?: string | null
          legal_entity_id: string
          organisation_id: string
          revoked_at?: string | null
          token_hash: string
          view_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          invoice_id?: string
          last_viewed_at?: string | null
          legal_entity_id?: string
          organisation_id?: string
          revoked_at?: string | null
          token_hash?: string
          view_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_share_links_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_paid: number
          created_at: string
          created_by: string
          currency: string
          customer_id: string
          customer_reference: string
          discount_total: number
          due_date: string
          exchange_rate: number
          id: string
          idempotency_key: string | null
          invoice_number: string | null
          issue_date: string
          journal_entry_id: string | null
          legal_entity_id: string
          notes: string
          organisation_id: string
          payment_status: string
          posted_at: string | null
          posted_by: string | null
          status: string
          subtotal: number
          tax_mode: string
          tax_total: number
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          created_at?: string
          created_by: string
          currency: string
          customer_id: string
          customer_reference?: string
          discount_total?: number
          due_date: string
          exchange_rate?: number
          id?: string
          idempotency_key?: string | null
          invoice_number?: string | null
          issue_date: string
          journal_entry_id?: string | null
          legal_entity_id: string
          notes?: string
          organisation_id: string
          payment_status?: string
          posted_at?: string | null
          posted_by?: string | null
          status?: string
          subtotal?: number
          tax_mode?: string
          tax_total?: number
          total?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          created_at?: string
          created_by?: string
          currency?: string
          customer_id?: string
          customer_reference?: string
          discount_total?: number
          due_date?: string
          exchange_rate?: number
          id?: string
          idempotency_key?: string | null
          invoice_number?: string | null
          issue_date?: string
          journal_entry_id?: string | null
          legal_entity_id?: string
          notes?: string
          organisation_id?: string
          payment_status?: string
          posted_at?: string | null
          posted_by?: string | null
          status?: string
          subtotal?: number
          tax_mode?: string
          tax_total?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_organisation_id_customer_id_fkey"
            columns: ["organisation_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "invoices_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "invoices_organisation_id_legal_entity_id_journal_entry_id_fkey"
            columns: ["organisation_id", "legal_entity_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          created_at: string
          entry_date: string
          entry_number: number
          id: string
          idempotency_key: string
          legal_entity_id: string
          memo: string
          organisation_id: string
          posted_by: string
          reference: string
          source_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entry_date: string
          entry_number?: never
          id?: string
          idempotency_key: string
          legal_entity_id: string
          memo: string
          organisation_id: string
          posted_by: string
          reference: string
          source_id: string
          source_type: string
        }
        Update: {
          created_at?: string
          entry_date?: string
          entry_number?: never
          id?: string
          idempotency_key?: string
          legal_entity_id?: string
          memo?: string
          organisation_id?: string
          posted_by?: string
          reference?: string
          source_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      journal_entry_lines: {
        Row: {
          account_id: string
          credit: number
          debit: number
          description: string
          id: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          credit?: number
          debit?: number
          description?: string
          id?: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
        }
        Update: {
          account_id?: string
          credit?: number
          debit?: number
          description?: string
          id?: string
          journal_entry_id?: string
          legal_entity_id?: string
          organisation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entry_lines_organisation_id_legal_entity_id_accoun_fkey"
            columns: ["organisation_id", "legal_entity_id", "account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "journal_entry_lines_organisation_id_legal_entity_id_journa_fkey"
            columns: ["organisation_id", "legal_entity_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      journal_reversals: {
        Row: {
          created_at: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          reason: string
          reversal_journal_id: string
          reversed_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          reason: string
          reversal_journal_id: string
          reversed_by: string
        }
        Update: {
          created_at?: string
          journal_entry_id?: string
          legal_entity_id?: string
          organisation_id?: string
          reason?: string
          reversal_journal_id?: string
          reversed_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_reversals_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: true
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_reversals_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_reversals_reversal_journal_id_fkey"
            columns: ["reversal_journal_id"]
            isOneToOne: true
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_tags: {
        Row: {
          branch_id: string | null
          department_id: string | null
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          party_id: string | null
          project: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          department_id?: string | null
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          party_id?: string | null
          project?: string
        }
        Update: {
          branch_id?: string | null
          department_id?: string | null
          journal_entry_id?: string
          legal_entity_id?: string
          organisation_id?: string
          party_id?: string | null
          project?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_tags_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_tags_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_tags_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: true
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_tags_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_tags_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_entities: {
        Row: {
          created_at: string
          functional_currency: string
          id: string
          name: string
          organisation_id: string
          registration_number: string
          tax_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          functional_currency?: string
          id?: string
          name: string
          organisation_id: string
          registration_number?: string
          tax_id?: string
        }
        Update: {
          created_at?: string
          functional_currency?: string
          id?: string
          name?: string
          organisation_id?: string
          registration_number?: string
          tax_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_entities_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_journals: {
        Row: {
          created_at: string
          created_by: string
          entry_date: string
          id: string
          journal_entry_id: string | null
          journal_number: string
          legal_entity_id: string
          lines: NonNullable<Json>
          memo: string
          organisation_id: string
          posted_by: string | null
          status: string
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          entry_date: string
          id?: string
          journal_entry_id?: string | null
          journal_number: string
          legal_entity_id: string
          lines: NonNullable<Json>
          memo: string
          organisation_id: string
          posted_by?: string | null
          status?: string
          total: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          entry_date?: string
          id?: string
          journal_entry_id?: string | null
          journal_number?: string
          legal_entity_id?: string
          lines?: NonNullable<Json>
          memo?: string
          organisation_id?: string
          posted_by?: string | null
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_journals_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_journals_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_roles: {
        Row: {
          id: string
          membership_id: string
          organisation_id: string
          role: string
          role_definition_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          membership_id: string
          organisation_id: string
          role: string
          role_definition_id?: string | null
        }
        Update: {
          id?: string
          membership_id?: string
          organisation_id?: string
          role?: string
          role_definition_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "membership_role_definition_tenant_fk"
            columns: ["organisation_id", "role_definition_id"]
            isOneToOne: false
            referencedRelation: "organisation_role_definitions"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "membership_roles_organisation_id_membership_id_fkey"
            columns: ["organisation_id", "membership_id"]
            isOneToOne: false
            referencedRelation: "organisation_memberships"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          link: string
          organisation_id: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          kind: string
          link?: string
          organisation_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          link?: string
          organisation_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_app_access: {
        Row: {
          access: string
          app_key: string
          changed_at: string
          changed_by: string | null
          organisation_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          access: string
          app_key: string
          changed_at?: string
          changed_by?: string | null
          organisation_id: string
          reason?: string
        }
        Update: {
          access?: string
          app_key?: string
          changed_at?: string
          changed_by?: string | null
          organisation_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_app_access_app_key_fkey"
            columns: ["app_key"]
            isOneToOne: false
            referencedRelation: "app_catalogue"
            referencedColumns: ["app_key"]
          },
          {
            foreignKeyName: "organisation_app_access_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_apps: {
        Row: {
          activated_at: string
          activated_by: string | null
          app_key: string
          deactivated_at: string | null
          deactivated_by: string | null
          organisation_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string
          activated_by?: string | null
          app_key: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          organisation_id: string
          status?: string
        }
        Update: {
          activated_at?: string
          activated_by?: string | null
          app_key?: string
          deactivated_at?: string | null
          deactivated_by?: string | null
          organisation_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_apps_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_invitations: {
        Row: {
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          organisation_id: string
          organisation_name: string
          role_definition_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          organisation_id: string
          organisation_name: string
          role_definition_id: string
          status?: string
        }
        Update: {
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          organisation_id?: string
          organisation_name?: string
          role_definition_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_invitations_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisation_invitations_organisation_id_role_definition_i_fkey"
            columns: ["organisation_id", "role_definition_id"]
            isOneToOne: false
            referencedRelation: "organisation_role_definitions"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      organisation_kyc: {
        Row: {
          beneficial_owners: string
          business_description: string
          business_type: string
          city: string
          contact_email: string
          contact_name: string
          contact_phone: string
          country: string
          declaration_status: string
          declared_at: string | null
          declared_by: string | null
          incorporation_date: string | null
          legal_name: string
          organisation_id: string
          registered_address: string
          registration_number: string
          tax_id: string
          trading_name: string
          updated_at: string
          website: string
        }
        ComputedFields: never
        Insert: {
          beneficial_owners?: string
          business_description?: string
          business_type?: string
          city?: string
          contact_email?: string
          contact_name?: string
          contact_phone?: string
          country?: string
          declaration_status?: string
          declared_at?: string | null
          declared_by?: string | null
          incorporation_date?: string | null
          legal_name?: string
          organisation_id: string
          registered_address?: string
          registration_number?: string
          tax_id?: string
          trading_name?: string
          updated_at?: string
          website?: string
        }
        Update: {
          beneficial_owners?: string
          business_description?: string
          business_type?: string
          city?: string
          contact_email?: string
          contact_name?: string
          contact_phone?: string
          country?: string
          declaration_status?: string
          declared_at?: string | null
          declared_by?: string | null
          incorporation_date?: string | null
          legal_name?: string
          organisation_id?: string
          registered_address?: string
          registration_number?: string
          tax_id?: string
          trading_name?: string
          updated_at?: string
          website?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_kyc_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_kyc_reviews: {
        Row: {
          created_at: string
          decision: string
          id: string
          internal_notes: string
          notes: string
          organisation_id: string
          reviewer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision: string
          id?: string
          internal_notes?: string
          notes?: string
          organisation_id: string
          reviewer_id: string
        }
        Update: {
          created_at?: string
          decision?: string
          id?: string
          internal_notes?: string
          notes?: string
          organisation_id?: string
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_kyc_reviews_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_memberships: {
        Row: {
          created_at: string
          id: string
          organisation_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organisation_id: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organisation_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_memberships_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organisation_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_plans: {
        Row: {
          legal_entity_limit: number | null
          member_limit: number | null
          notes: string
          organisation_id: string
          plan: string
          status: string
          trial_ends_on: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          legal_entity_limit?: number | null
          member_limit?: number | null
          notes?: string
          organisation_id: string
          plan?: string
          status?: string
          trial_ends_on?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          legal_entity_limit?: number | null
          member_limit?: number | null
          notes?: string
          organisation_id?: string
          plan?: string
          status?: string
          trial_ends_on?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organisation_plans_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisation_role_definitions: {
        Row: {
          created_at: string
          id: string
          name: string
          organisation_id: string
          permissions: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organisation_id: string
          permissions?: string[]
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organisation_id?: string
          permissions?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "organisation_role_definitions_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisations: {
        Row: {
          country: string
          created_at: string
          created_by: string
          default_currency: string
          id: string
          industry: string
          name: string
          registration_number: string
          status: string
          tax_id: string
          time_zone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country?: string
          created_at?: string
          created_by: string
          default_currency?: string
          id?: string
          industry?: string
          name: string
          registration_number?: string
          status?: string
          tax_id?: string
          time_zone?: string
          updated_at?: string
        }
        Update: {
          country?: string
          created_at?: string
          created_by?: string
          default_currency?: string
          id?: string
          industry?: string
          name?: string
          registration_number?: string
          status?: string
          tax_id?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: []
      }
      payment_allocations: {
        Row: {
          amount: number
          created_at: string
          id: string
          invoice_id: string
          legal_entity_id: string
          organisation_id: string
          payment_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          invoice_id: string
          legal_entity_id: string
          organisation_id: string
          payment_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          invoice_id?: string
          legal_entity_id?: string
          organisation_id?: string
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_allocations_organisation_id_legal_entity_id_invoic_fkey"
            columns: ["organisation_id", "legal_entity_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "payment_allocations_organisation_id_legal_entity_id_paymen_fkey"
            columns: ["organisation_id", "legal_entity_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          currency: string
          customer_id: string
          deposit_account_id: string
          exchange_rate: number
          id: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          payment_date: string
          receipt_number: number
          reference: string
          reversal_journal_id: string | null
          reversed_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          currency: string
          customer_id: string
          deposit_account_id: string
          exchange_rate?: number
          id?: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          payment_date: string
          receipt_number?: never
          reference?: string
          reversal_journal_id?: string | null
          reversed_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          currency?: string
          customer_id?: string
          deposit_account_id?: string
          exchange_rate?: number
          id?: string
          idempotency_key?: string
          journal_entry_id?: string
          legal_entity_id?: string
          organisation_id?: string
          payment_date?: string
          receipt_number?: never
          reference?: string
          reversal_journal_id?: string | null
          reversed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_organisation_id_customer_id_fkey"
            columns: ["organisation_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "payments_organisation_id_legal_entity_id_deposit_account_i_fkey"
            columns: [
              "organisation_id",
              "legal_entity_id",
              "deposit_account_id",
            ]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "payments_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "payments_organisation_id_legal_entity_id_journal_entry_id_fkey"
            columns: ["organisation_id", "legal_entity_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      period_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          legal_entity_id: string
          organisation_id: string
          period_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          legal_entity_id: string
          organisation_id: string
          period_id: string
          reason: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          legal_entity_id?: string
          organisation_id?: string
          period_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "period_events_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "period_events_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "accounting_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          dashboard_layout: NonNullable<Json>
          full_name: string
          id: string
          job_title: string
          last_organisation_id: string | null
          notification_preferences: NonNullable<Json>
          preferred_language: string
          telephone: string
          theme: string
          time_zone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          dashboard_layout?: NonNullable<Json>
          full_name?: string
          id: string
          job_title?: string
          last_organisation_id?: string | null
          notification_preferences?: NonNullable<Json>
          preferred_language?: string
          telephone?: string
          theme?: string
          time_zone?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          dashboard_layout?: NonNullable<Json>
          full_name?: string
          id?: string
          job_title?: string
          last_organisation_id?: string | null
          notification_preferences?: NonNullable<Json>
          preferred_language?: string
          telephone?: string
          theme?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: []
      }
      purchase_orders: {
        Row: {
          approved_by: string | null
          created_at: string
          created_by: string
          due_date: string
          id: string
          legal_entity_id: string
          notes: string
          order_date: string
          order_number: string
          organisation_id: string
          payload: NonNullable<Json>
          reference: string
          status: string
          supplier_id: string
          total: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          created_by: string
          due_date: string
          id?: string
          legal_entity_id: string
          notes?: string
          order_date: string
          order_number: string
          organisation_id: string
          payload: NonNullable<Json>
          reference?: string
          status?: string
          supplier_id: string
          total: number
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          created_by?: string
          due_date?: string
          id?: string
          legal_entity_id?: string
          notes?: string
          order_date?: string
          order_number?: string
          organisation_id?: string
          payload?: NonNullable<Json>
          reference?: string
          status?: string
          supplier_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "purchase_orders_organisation_id_supplier_id_fkey"
            columns: ["organisation_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      quotations: {
        Row: {
          created_at: string
          created_by: string
          customer_id: string
          id: string
          invoice_id: string | null
          legal_entity_id: string
          organisation_id: string
          payload: NonNullable<Json>
          quote_date: string
          quote_number: string
          status: string
          total: number
          updated_at: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          customer_id: string
          id?: string
          invoice_id?: string | null
          legal_entity_id: string
          organisation_id: string
          payload: NonNullable<Json>
          quote_date: string
          quote_number: string
          status?: string
          total: number
          updated_at?: string
          valid_until: string
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_id?: string
          id?: string
          invoice_id?: string | null
          legal_entity_id?: string
          organisation_id?: string
          payload?: NonNullable<Json>
          quote_date?: string
          quote_number?: string
          status?: string
          total?: number
          updated_at?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_documents: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          end_date: string | null
          frequency: string
          id: string
          kind: string
          last_error: string
          last_run_date: string | null
          legal_entity_id: string
          name: string
          next_date: string
          organisation_id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by: string
          end_date?: string | null
          frequency: string
          id?: string
          kind: string
          last_error?: string
          last_run_date?: string | null
          legal_entity_id: string
          name: string
          next_date: string
          organisation_id: string
          payload: NonNullable<Json>
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          end_date?: string | null
          frequency?: string
          id?: string
          kind?: string
          last_error?: string
          last_run_date?: string | null
          legal_entity_id?: string
          name?: string
          next_date?: string
          organisation_id?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "recurring_documents_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_audit_log: {
        Row: {
          action: string
          actor_id: string
          actor_role: string
          after_value: Json | null
          before_value: Json | null
          created_at: string
          id: string
          organisation_id: string | null
          reason: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          actor_role: string
          after_value?: Json | null
          before_value?: Json | null
          created_at?: string
          id?: string
          organisation_id?: string | null
          reason?: string
          target_id?: string
          target_type: string
        }
        Update: {
          action?: string
          actor_id?: string
          actor_role?: string
          after_value?: Json | null
          before_value?: Json | null
          created_at?: string
          id?: string
          organisation_id?: string | null
          reason?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      staff_members: {
        Row: {
          added_by: string | null
          created_at: string
          role: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          role: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          role?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_bill_lines: {
        Row: {
          account_id: string
          bill_id: string
          description: string
          discount_rate: number
          id: string
          legal_entity_id: string
          line_total: number
          net_amount: number
          organisation_id: string
          position: number
          quantity: number
          tax_amount: number
          tax_rate_id: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          account_id: string
          bill_id: string
          description: string
          discount_rate?: number
          id?: string
          legal_entity_id: string
          line_total: number
          net_amount: number
          organisation_id: string
          position: number
          quantity: number
          tax_amount: number
          tax_rate_id?: string | null
          unit_price: number
        }
        Update: {
          account_id?: string
          bill_id?: string
          description?: string
          discount_rate?: number
          id?: string
          legal_entity_id?: string
          line_total?: number
          net_amount?: number
          organisation_id?: string
          position?: number
          quantity?: number
          tax_amount?: number
          tax_rate_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "supplier_bill_lines_organisation_id_legal_entity_id_accoun_fkey"
            columns: ["organisation_id", "legal_entity_id", "account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_bill_lines_organisation_id_legal_entity_id_bill_i_fkey"
            columns: ["organisation_id", "legal_entity_id", "bill_id"]
            isOneToOne: false
            referencedRelation: "supplier_bills"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_bill_lines_organisation_id_legal_entity_id_tax_ra_fkey"
            columns: ["organisation_id", "legal_entity_id", "tax_rate_id"]
            isOneToOne: false
            referencedRelation: "books_tax_rates"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
        ]
      }
      supplier_bills: {
        Row: {
          amount_paid: number
          bill_number: string
          created_at: string
          created_by: string
          currency: string
          due_date: string
          exchange_rate: number
          id: string
          idempotency_key: string | null
          issue_date: string
          journal_entry_id: string | null
          legal_entity_id: string
          notes: string
          organisation_id: string
          posted_at: string | null
          posted_by: string | null
          purchase_order_id: string | null
          status: string
          subtotal: number
          supplier_id: string
          supplier_reference: string
          tax_mode: string
          tax_total: number
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_paid?: number
          bill_number: string
          created_at?: string
          created_by: string
          currency: string
          due_date: string
          exchange_rate?: number
          id?: string
          idempotency_key?: string | null
          issue_date: string
          journal_entry_id?: string | null
          legal_entity_id: string
          notes?: string
          organisation_id: string
          posted_at?: string | null
          posted_by?: string | null
          purchase_order_id?: string | null
          status?: string
          subtotal?: number
          supplier_id: string
          supplier_reference?: string
          tax_mode: string
          tax_total?: number
          total?: number
          updated_at?: string
        }
        Update: {
          amount_paid?: number
          bill_number?: string
          created_at?: string
          created_by?: string
          currency?: string
          due_date?: string
          exchange_rate?: number
          id?: string
          idempotency_key?: string | null
          issue_date?: string
          journal_entry_id?: string | null
          legal_entity_id?: string
          notes?: string
          organisation_id?: string
          posted_at?: string | null
          posted_by?: string | null
          purchase_order_id?: string | null
          status?: string
          subtotal?: number
          supplier_id?: string
          supplier_reference?: string
          tax_mode?: string
          tax_total?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_bills_organisation_id_legal_entity_id_fkey"
            columns: ["organisation_id", "legal_entity_id"]
            isOneToOne: false
            referencedRelation: "legal_entities"
            referencedColumns: ["organisation_id", "id"]
          },
          {
            foreignKeyName: "supplier_bills_organisation_id_legal_entity_id_journal_ent_fkey"
            columns: ["organisation_id", "legal_entity_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_bills_organisation_id_legal_entity_id_purchase_or_fkey"
            columns: ["organisation_id", "legal_entity_id", "purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_bills_organisation_id_supplier_id_fkey"
            columns: ["organisation_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      supplier_payments: {
        Row: {
          account_id: string
          amount: number
          bill_id: string
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          payment_date: string
          reference: string
          reversal_journal_id: string | null
          reversed_at: string | null
          supplier_id: string
          voucher_number: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          bill_id: string
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          payment_date: string
          reference?: string
          reversal_journal_id?: string | null
          reversed_at?: string | null
          supplier_id: string
          voucher_number: string
        }
        Update: {
          account_id?: string
          amount?: number
          bill_id?: string
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          journal_entry_id?: string
          legal_entity_id?: string
          organisation_id?: string
          payment_date?: string
          reference?: string
          reversal_journal_id?: string | null
          reversed_at?: string | null
          supplier_id?: string
          voucher_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payments_organisation_id_legal_entity_id_account__fkey"
            columns: ["organisation_id", "legal_entity_id", "account_id"]
            isOneToOne: false
            referencedRelation: "chart_of_accounts"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_payments_organisation_id_legal_entity_id_bill_id_fkey"
            columns: ["organisation_id", "legal_entity_id", "bill_id"]
            isOneToOne: false
            referencedRelation: "supplier_bills"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_payments_organisation_id_legal_entity_id_journal__fkey"
            columns: ["organisation_id", "legal_entity_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["organisation_id", "legal_entity_id", "id"]
          },
          {
            foreignKeyName: "supplier_payments_organisation_id_supplier_id_fkey"
            columns: ["organisation_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["organisation_id", "id"]
          },
        ]
      }
      support_access_grants: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          expires_at: string | null
          id: string
          organisation_id: string
          reason: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string | null
          id?: string
          organisation_id: string
          reason: string
          requested_by: string
          status?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string | null
          id?: string
          organisation_id?: string
          reason?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_access_grants_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          from_staff: boolean
          id: string
          internal: boolean
          request_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          from_staff?: boolean
          id?: string
          internal?: boolean
          request_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          from_staff?: boolean
          id?: string
          internal?: boolean
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "support_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      support_requests: {
        Row: {
          assignee_id: string | null
          category: string
          created_at: string
          id: string
          message: string
          organisation_id: string | null
          priority: string
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          category: string
          created_at?: string
          id?: string
          message: string
          organisation_id?: string | null
          priority?: string
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assignee_id?: string | null
          category?: string
          created_at?: string
          id?: string
          message?: string
          organisation_id?: string | null
          priority?: string
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_requests_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      system_events: {
        Row: {
          created_at: string
          detail: NonNullable<Json>
          id: string
          kind: string
          message: string
          organisation_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          kind: string
          message: string
          organisation_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          kind?: string
          message?: string
          organisation_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      user_access: {
        Row: {
          changed_at: string
          changed_by: string | null
          reason: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          reason?: string
          status: string
          user_id: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          reason?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_dashboard_apps: {
        Row: {
          app_key: string
          created_at: string
          organisation_id: string
          position: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_key: string
          created_at?: string
          organisation_id: string
          position?: number
          user_id: string
        }
        Update: {
          app_key?: string
          created_at?: string
          organisation_id?: string
          position?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_dashboard_apps_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_dashboard_apps_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      withholding_tax_records: {
        Row: {
          amount: number
          certificate_number: string
          created_at: string
          created_by: string
          direction: string
          doc_id: string
          id: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          party_id: string
          rate: number
          record_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          certificate_number?: string
          created_at?: string
          created_by: string
          direction: string
          doc_id: string
          id?: string
          idempotency_key: string
          journal_entry_id: string
          legal_entity_id: string
          organisation_id: string
          party_id: string
          rate: number
          record_date: string
        }
        Update: {
          amount?: number
          certificate_number?: string
          created_at?: string
          created_by?: string
          direction?: string
          doc_id?: string
          id?: string
          idempotency_key?: string
          journal_entry_id?: string
          legal_entity_id?: string
          organisation_id?: string
          party_id?: string
          rate?: number
          record_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "withholding_tax_records_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "withholding_tax_records_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "withholding_tax_records_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "business_parties"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_organisation_app: {
        Args: { p_app: string; p_org: string }
        Returns: undefined
      }
      add_dashboard_app: {
        Args: { p_app: string; p_org: string }
        Returns: undefined
      }
      admin_action: {
        Args: { p_action: string; p_payload: Json }
        Returns: Json
      }
      admin_read: { Args: { p_payload: Json; p_view: string }; Returns: Json }
      admin_view_books: { Args: { p_org: string }; Returns: Json }
      app_available: { Args: { app: string; org: string }; Returns: boolean }
      app_is_open: { Args: { app: string; org: string }; Returns: boolean }
      app_is_released: { Args: { app: string }; Returns: boolean }
      app_label: { Args: { app: string }; Returns: string }
      approve_purchase_order: {
        Args: { p_entity: string; p_order: string; p_org: string }
        Returns: undefined
      }
      archive_business_party: {
        Args: { p_archive: boolean; p_id: string; p_org: string }
        Returns: undefined
      }
      books_advanced: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_apply_amount: {
        Args: {
          p_amount: number
          p_doc: string
          p_entity: string
          p_org: string
          p_type: string
        }
        Returns: string
      }
      books_apply_credit: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_assert_scope: {
        Args: {
          p_date?: string
          p_entity: string
          p_org: string
          p_permission: string
        }
        Returns: undefined
      }
      books_audit: {
        Args: {
          p_action: string
          p_detail?: Json
          p_id: string
          p_org: string
          p_type: string
        }
        Returns: undefined
      }
      books_check_approval: {
        Args: {
          p_amount: number
          p_entity: string
          p_org: string
          p_record: string
          p_type: string
        }
        Returns: undefined
      }
      books_convert_quotation: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_create_financial_year: {
        Args: { p_entity: string; p_org: string; p_start: string }
        Returns: string
      }
      books_create_from_statement_line: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_decide_approval: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_invoice_document: { Args: { p_invoice: string }; Returns: Json }
      books_is_money_account: {
        Args: { p_account: string; p_entity: string; p_org: string }
        Returns: boolean
      }
      books_log_reminder: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_money_account: {
        Args: { p_account: string; p_entity: string; p_org: string }
        Returns: string
      }
      books_pay_bills: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_payload_total: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: number
      }
      books_post_credit: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_post_journal: {
        Args: {
          p_date: string
          p_entity: string
          p_key: string
          p_lines: Json
          p_memo: string
          p_org: string
          p_party?: string
          p_source: string
          p_source_id: string
        }
        Returns: string
      }
      books_post_manual_journal: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_purchase_payload: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_receive_payment: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_record_expense: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_record_withholding: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_refund_credit: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_request_approval: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_reverse: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_reverse_journal: {
        Args: {
          p_entity: string
          p_journal: string
          p_org: string
          p_party?: string
          p_reason: string
        }
        Returns: string
      }
      books_run_recurring: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_save_approval_rules: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_save_attachment: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_save_budget: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_save_manual_journal: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_save_quotation: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_save_recurring: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_set_period: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_settle: {
        Args: {
          p_amount: number
          p_date: string
          p_doc: string
          p_entity: string
          p_journal: string
          p_kind: string
          p_org: string
          p_source: string
          p_type: string
        }
        Returns: string
      }
      books_skip_opening: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_suggest_matches: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_system_account: {
        Args: { p_entity: string; p_key: string; p_org: string }
        Returns: string
      }
      books_tag_journal: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: Json
      }
      books_today: { Args: { p_org: string }; Returns: string }
      can_manage_organisation: { Args: { org: string }; Returns: boolean }
      close_app_request: { Args: { p_request: string }; Returns: undefined }
      close_bank_reconciliation: {
        Args: { p_entity: string; p_org: string; p_statement: string }
        Returns: undefined
      }
      create_books_account: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      create_books_bank_account: {
        Args: {
          p_code: string
          p_entity: string
          p_name: string
          p_org: string
        }
        Returns: string
      }
      create_business_party: {
        Args: { p_org: string; p_payload: Json }
        Returns: string
      }
      create_invoice: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      create_invoice_share_link: {
        Args: {
          p_days: number
          p_entity: string
          p_invoice: string
          p_org: string
        }
        Returns: string
      }
      create_organisation: {
        Args: { p_currency?: string; p_industry?: string; p_name: string }
        Returns: string
      }
      create_organisation_role: {
        Args: { p_name: string; p_org: string; p_permissions: string[] }
        Returns: string
      }
      create_supplier_bill: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      create_support_request: {
        Args: {
          p_category: string
          p_message: string
          p_org: string
          p_subject: string
        }
        Returns: string
      }
      create_team_invitation: {
        Args: { p_email: string; p_org: string; p_role: string }
        Returns: string
      }
      deactivate_organisation_app: {
        Args: { p_app: string; p_org: string }
        Returns: undefined
      }
      decide_support_access: {
        Args: { p_approve: boolean; p_grant: string; p_hours: number }
        Returns: undefined
      }
      ensure_books_financial_years: {
        Args: { p_entity: string; p_org: string }
        Returns: number
      }
      get_app_library: { Args: { p_org: string }; Returns: Json }
      get_books_finance_workspace: {
        Args: {
          p_account?: string
          p_entity: string
          p_from: string
          p_offset?: number
          p_org: string
          p_statement?: string
          p_to: string
        }
        Returns: Json
      }
      get_books_financial_reports: {
        Args: { p_entity: string; p_from: string; p_org: string; p_to: string }
        Returns: Json
      }
      get_books_party_statement: {
        Args: {
          p_entity: string
          p_from: string
          p_kind: string
          p_org: string
          p_party: string
          p_to: string
        }
        Returns: Json
      }
      get_books_report: {
        Args: { p_entity: string; p_from: string; p_org: string; p_to: string }
        Returns: Json
      }
      get_dashboard: { Args: { p_org: string }; Returns: Json }
      get_invoice_detail: {
        Args: { p_entity: string; p_invoice: string; p_org: string }
        Returns: Json
      }
      get_my_support_requests: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_organisation_team: { Args: { p_org: string }; Returns: Json }
      get_party_profile: {
        Args: { p_entity: string; p_org: string; p_party: string }
        Returns: Json
      }
      get_received_invitations: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_shared_invoice: { Args: { p_token: string }; Returns: Json }
      get_supplier_bill_detail: {
        Args: { p_bill: string; p_entity: string; p_org: string }
        Returns: Json
      }
      get_workspace_notices: { Args: { p_org: string }; Returns: Json }
      has_organisation_permission: {
        Args: { org: string; permission: string }
        Returns: boolean
      }
      has_role_permission: {
        Args: { org: string; permission: string }
        Returns: boolean
      }
      import_bank_statement: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      import_books_items: {
        Args: { p_entity: string; p_org: string; p_rows: Json }
        Returns: Json
      }
      import_business_parties: {
        Args: { p_kind: string; p_org: string; p_rows: Json }
        Returns: Json
      }
      initialise_books: {
        Args: { p_entity: string; p_org: string }
        Returns: undefined
      }
      initialise_books_for_year: {
        Args: { p_entity: string; p_org: string; p_start_month: number }
        Returns: undefined
      }
      is_active_member: { Args: { org: string }; Returns: boolean }
      is_organisation_owner: { Args: { org: string }; Returns: boolean }
      list_books_invoices: {
        Args: {
          p_customer: string
          p_desc: boolean
          p_entity: string
          p_limit: number
          p_offset: number
          p_org: string
          p_search: string
          p_sort: string
          p_status: string
        }
        Returns: Json
      }
      list_books_ledger: {
        Args: {
          p_account: string
          p_entity: string
          p_from: string
          p_limit: number
          p_offset: number
          p_org: string
          p_search: string
          p_to: string
        }
        Returns: Json
      }
      list_books_purchases: {
        Args: {
          p_entity: string
          p_kind: string
          p_limit: number
          p_offset: number
          p_org: string
          p_search: string
          p_sort: string
          p_status: string
        }
        Returns: Json
      }
      list_business_parties: {
        Args: {
          p_archived: boolean
          p_desc: boolean
          p_entity: string
          p_kind: string
          p_limit: number
          p_offset: number
          p_org: string
          p_search: string
          p_sort: string
        }
        Returns: Json
      }
      log_invoice_shared: {
        Args: { p_entity: string; p_invoice: string; p_org: string }
        Returns: undefined
      }
      log_system_event: {
        Args: {
          p_detail: Json
          p_kind: string
          p_message: string
          p_org: string
        }
        Returns: undefined
      }
      mark_notifications_read: { Args: { p_ids: string[] }; Returns: undefined }
      match_bank_statement_line: {
        Args: {
          p_entity: string
          p_journal_line: string
          p_line: string
          p_org: string
        }
        Returns: undefined
      }
      notify_user: {
        Args: {
          p_body: string
          p_kind: string
          p_link: string
          p_org: string
          p_title: string
          p_user: string
        }
        Returns: undefined
      }
      open_next_financial_year: {
        Args: { p_entity: string; p_org: string }
        Returns: string
      }
      post_bank_transaction: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      post_invoice: {
        Args: { p_entity: string; p_invoice: string; p_org: string }
        Returns: string
      }
      post_opening_balances: {
        Args: {
          p_date: string
          p_entity: string
          p_key: string
          p_lines: Json
          p_org: string
        }
        Returns: string
      }
      post_supplier_bill: {
        Args: { p_bill: string; p_entity: string; p_org: string }
        Returns: string
      }
      record_customer_receipt: {
        Args: {
          p_entity: string
          p_invoice: string
          p_org: string
          p_payload: Json
        }
        Returns: string
      }
      record_supplier_payment: {
        Args: {
          p_bill: string
          p_entity: string
          p_org: string
          p_payload: Json
        }
        Returns: string
      }
      remove_dashboard_app: {
        Args: { p_app: string; p_org: string }
        Returns: undefined
      }
      reorder_dashboard_apps: {
        Args: { p_apps: string[]; p_org: string }
        Returns: undefined
      }
      reply_support_request: {
        Args: { p_body: string; p_request: string }
        Returns: undefined
      }
      request_app: { Args: { p_app: string; p_org: string }; Returns: string }
      respond_team_invitation: {
        Args: { p_accept: boolean; p_invite: string }
        Returns: string
      }
      reverse_invoice: {
        Args: {
          p_entity: string
          p_invoice: string
          p_org: string
          p_reason: string
        }
        Returns: string
      }
      revoke_invoice_share_link: {
        Args: { p_entity: string; p_link: string; p_org: string }
        Returns: undefined
      }
      revoke_team_invitation: {
        Args: { p_invite: string; p_org: string }
        Returns: undefined
      }
      save_books_business: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: undefined
      }
      save_books_form_progress: {
        Args: { p_key: string; p_org: string; p_payload: Json }
        Returns: undefined
      }
      save_books_item: {
        Args: { p_entity: string; p_id: string; p_org: string; p_payload: Json }
        Returns: string
      }
      save_books_settings: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: undefined
      }
      save_books_tax_rate: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      save_business_party: {
        Args: { p_id: string; p_org: string; p_payload: Json }
        Returns: string
      }
      save_invoice: {
        Args: { p_entity: string; p_id: string; p_org: string; p_payload: Json }
        Returns: string
      }
      save_organisation_kyc: {
        Args: { p_declare: boolean; p_details: Json; p_org: string }
        Returns: undefined
      }
      save_organisation_role: {
        Args: {
          p_id: string
          p_name: string
          p_org: string
          p_permissions: string[]
        }
        Returns: string
      }
      save_purchase_order: {
        Args: { p_entity: string; p_org: string; p_payload: Json }
        Returns: string
      }
      save_supplier_bill: {
        Args: { p_entity: string; p_id: string; p_org: string; p_payload: Json }
        Returns: string
      }
      search_workspace: {
        Args: { p_org: string; p_query: string }
        Returns: Json
      }
      staff_can: { Args: { p_permission: string }; Returns: boolean }
      staff_log: {
        Args: {
          p_action: string
          p_after: Json
          p_before: Json
          p_id: string
          p_org: string
          p_reason: string
          p_type: string
        }
        Returns: undefined
      }
      staff_require: { Args: { p_permission: string }; Returns: undefined }
      staff_role_permissions: { Args: { p_role: string }; Returns: string[] }
      staff_status: { Args: Record<PropertyKey, never>; Returns: Json }
      unmatch_bank_statement_line: {
        Args: { p_entity: string; p_line: string; p_org: string }
        Returns: undefined
      }
      update_team_member: {
        Args: {
          p_active: boolean
          p_member: string
          p_org: string
          p_role: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
