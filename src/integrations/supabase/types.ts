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
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          organisation_id: string
          record_id: string
          record_type: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          organisation_id: string
          record_id: string
          record_type: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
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
      branches: {
        Row: {
          created_at: string
          id: string
          legal_entity_id: string
          location: string
          name: string
          organisation_id: string
        }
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
      departments: {
        Row: {
          branch_id: string | null
          created_at: string
          id: string
          name: string
          organisation_id: string
        }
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
      membership_roles: {
        Row: {
          id: string
          membership_id: string
          organisation_id: string
          role: string
          role_definition_id: string | null
        }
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
      organisation_memberships: {
        Row: {
          created_at: string
          id: string
          organisation_id: string
          status: string
          user_id: string
        }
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
      organisation_role_definitions: {
        Row: {
          created_at: string
          id: string
          name: string
          organisation_id: string
          permissions: string[]
        }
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
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          job_title: string
          notification_preferences: Json
          preferred_language: string
          telephone: string
          time_zone: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          job_title?: string
          notification_preferences?: Json
          preferred_language?: string
          telephone?: string
          time_zone?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          job_title?: string
          notification_preferences?: Json
          preferred_language?: string
          telephone?: string
          time_zone?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_manage_organisation: { Args: { org: string }; Returns: boolean }
      create_organisation: {
        Args: { p_currency?: string; p_industry?: string; p_name: string }
        Returns: string
      }
      create_organisation_role: {
        Args: { p_name: string; p_org: string; p_permissions: string[] }
        Returns: string
      }
      create_team_invitation: {
        Args: { p_email: string; p_org: string; p_role: string }
        Returns: string
      }
      get_organisation_team: { Args: { p_org: string }; Returns: Json }
      get_received_invitations: { Args: never; Returns: Json }
      has_organisation_permission: {
        Args: { org: string; permission: string }
        Returns: boolean
      }
      is_active_member: { Args: { org: string }; Returns: boolean }
      is_organisation_owner: { Args: { org: string }; Returns: boolean }
      respond_team_invitation: {
        Args: { p_accept: boolean; p_invite: string }
        Returns: string
      }
      revoke_team_invitation: {
        Args: { p_invite: string; p_org: string }
        Returns: undefined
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
