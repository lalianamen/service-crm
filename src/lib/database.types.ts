
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_events": {
                  Row: {
                    "actor_name": string,"actor_type": Database["public"]['Enums']["actor_type"],"actor_user_id": string | null,"company_id": string,"created_at": string,"data": NonNullable<Json>,"entity_id": string,"entity_type": string,"event_type": string,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_name"?: string,"actor_type": Database["public"]['Enums']["actor_type"],"actor_user_id"?: string | null,"company_id": string,"created_at"?: string,"data"?: NonNullable<Json>,"entity_id": string,"entity_type": string,"event_type": string,"id"?: never
                  }
                  Update: {
                    "actor_name"?: string,"actor_type"?: Database["public"]['Enums']["actor_type"],"actor_user_id"?: string | null,"company_id"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"entity_id"?: string,"entity_type"?: string,"event_type"?: string,"id"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_events_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"addresses": {
                  Row: {
                    "city": string,"company_id": string,"created_at": string,"customer_id": string,"deleted_at": string | null,"id": string,"lat": number | null,"lng": number | null,"match_key": string,"note": string,"state": string,"street": string,"unit": string,"updated_at": string,"zip": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string,"company_id": string,"created_at"?: string,"customer_id": string,"deleted_at"?: string | null,"id"?: string,"lat"?: number | null,"lng"?: number | null,"match_key"?: string,"note"?: string,"state"?: string,"street": string,"unit"?: string,"updated_at"?: string,"zip"?: string
                  }
                  Update: {
                    "city"?: string,"company_id"?: string,"created_at"?: string,"customer_id"?: string,"deleted_at"?: string | null,"id"?: string,"lat"?: number | null,"lng"?: number | null,"match_key"?: string,"note"?: string,"state"?: string,"street"?: string,"unit"?: string,"updated_at"?: string,"zip"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "addresses_company_id_customer_id_fkey"
      columns: ["company_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["company_id","id"]
    }
                  ]
                },"companies": {
                  Row: {
                    "city": string | null,"created_at": string,"created_by": string | null,"default_tax_rate": number,"deleted_at": string | null,"email": string | null,"id": string,"industry": string,"legal_name": string | null,"license_number": string | null,"name": string,"phone": string | null,"request_id": string | null,"state": string | null,"street": string | null,"terms_text": string | null,"thank_you_text": string | null,"timezone": string,"unit": string | null,"updated_at": string,"website": string | null,"work_mode": Database["public"]['Enums']["work_mode"],"zip": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_tax_rate"?: number,"deleted_at"?: string | null,"email"?: string | null,"id"?: string,"industry"?: string,"legal_name"?: string | null,"license_number"?: string | null,"name": string,"phone"?: string | null,"request_id"?: string | null,"state"?: string | null,"street"?: string | null,"terms_text"?: string | null,"thank_you_text"?: string | null,"timezone"?: string,"unit"?: string | null,"updated_at"?: string,"website"?: string | null,"work_mode"?: Database["public"]['Enums']["work_mode"],"zip"?: string | null
                  }
                  Update: {
                    "city"?: string | null,"created_at"?: string,"created_by"?: string | null,"default_tax_rate"?: number,"deleted_at"?: string | null,"email"?: string | null,"id"?: string,"industry"?: string,"legal_name"?: string | null,"license_number"?: string | null,"name"?: string,"phone"?: string | null,"request_id"?: string | null,"state"?: string | null,"street"?: string | null,"terms_text"?: string | null,"thank_you_text"?: string | null,"timezone"?: string,"unit"?: string | null,"updated_at"?: string,"website"?: string | null,"work_mode"?: Database["public"]['Enums']["work_mode"],"zip"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"customer_contacts": {
                  Row: {
                    "company_id": string,"created_at": string,"customer_id": string,"deleted_at": string | null,"id": string,"is_primary": boolean,"label": string,"type": Database["public"]['Enums']["contact_type"],"updated_at": string,"value": string,"value_normalized": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"customer_id": string,"deleted_at"?: string | null,"id"?: string,"is_primary"?: boolean,"label"?: string,"type": Database["public"]['Enums']["contact_type"],"updated_at"?: string,"value": string,"value_normalized"?: string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"customer_id"?: string,"deleted_at"?: string | null,"id"?: string,"is_primary"?: boolean,"label"?: string,"type"?: Database["public"]['Enums']["contact_type"],"updated_at"?: string,"value"?: string,"value_normalized"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_contacts_company_id_customer_id_fkey"
      columns: ["company_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["company_id","id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "bills_to_customer_id": string | null,"company_id": string,"company_name": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"display_name": string,"do_not_service": boolean,"email_consent": boolean,"first_name": string,"id": string,"last_name": string,"payment_terms_days": number | null,"request_id": string | null,"search_text": string,"sms_consent": boolean,"source": string,"type": Database["public"]['Enums']["customer_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bills_to_customer_id"?: string | null,"company_id": string,"company_name"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"display_name"?: string,"do_not_service"?: boolean,"email_consent"?: boolean,"first_name"?: string,"id"?: string,"last_name"?: string,"payment_terms_days"?: number | null,"request_id"?: string | null,"search_text"?: string,"sms_consent"?: boolean,"source"?: string,"type"?: Database["public"]['Enums']["customer_type"],"updated_at"?: string
                  }
                  Update: {
                    "bills_to_customer_id"?: string | null,"company_id"?: string,"company_name"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"display_name"?: string,"do_not_service"?: boolean,"email_consent"?: boolean,"first_name"?: string,"id"?: string,"last_name"?: string,"payment_terms_days"?: number | null,"request_id"?: string | null,"search_text"?: string,"sms_consent"?: boolean,"source"?: string,"type"?: Database["public"]['Enums']["customer_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_company_id_bills_to_customer_id_fkey"
      columns: ["company_id","bills_to_customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["company_id","id"]
    },{
      foreignKeyName: "customers_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"company_id": string,"created_at": string,"created_by": string,"expires_at": string,"id": string,"label": string,"revoked_at": string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"company_id": string,"created_at"?: string,"created_by": string,"expires_at": string,"id"?: string,"label"?: string,"revoked_at"?: string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"company_id"?: string,"created_at"?: string,"created_by"?: string,"expires_at"?: string,"id"?: string,"label"?: string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "company_id": string,"created_at": string,"deleted_at": string | null,"display_name": string,"email": string,"id": string,"role": Database["public"]['Enums']["member_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_id": string,"created_at"?: string,"deleted_at"?: string | null,"display_name"?: string,"email"?: string,"id"?: string,"role": Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "company_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"display_name"?: string,"email"?: string,"id"?: string,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_company_id_fkey"
      columns: ["company_id"]
isOneToOne: false
      referencedRelation: "companies"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: string
                           },
"create_company":
{ Args: { "p_industry": string,"p_name": string,"p_request_id": string }; Returns: string
                           },
"customer_sources":
{ Args: { "p_company": string }; Returns: string[]
                           },
"find_customer_duplicates":
{ Args: { "p_company": string,"p_data": Json,"p_exclude": string }; Returns: {
              "display_name": string,"id": string,"matched": string,"reason": string
            }[]
                           },
"invitation_preview":
{ Args: { "p_token": string }; Returns: {
              "company_name": string,"role": Database["public"]['Enums']["member_role"]
            }[]
                           },
"list_customers":
{ Args: { "p_company": string,"p_filter"?: string,"p_limit"?: number,"p_offset"?: number,"p_query"?: string,"p_sort"?: string,"p_source"?: string,"p_type"?: Database["public"]['Enums']["customer_type"] }; Returns: {
              "address": string,"company_name": string,"created_at": string,"deleted_at": string,"display_name": string,"do_not_service": boolean,"email": string,"id": string,"needs_details": boolean,"phone": string,"source": string,"total": number,"type": Database["public"]['Enums']["customer_type"]
            }[]
                           },
"save_customer":
{ Args: { "p_company": string,"p_data": Json,"p_id": string,"p_request_id": string }; Returns: string
                           },
"update_member":
{ Args: { "p_company": string,"p_member": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: undefined
                           }
          }
          Enums: {
            "actor_type": "user"|"customer"|"api"|"ai"|"system","contact_type": "phone"|"email","customer_type": "homeowner"|"business","member_role": "owner"|"office"|"technician","work_mode": "field"|"shop"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "actor_type": ["user", "customer", "api", "ai", "system"],"contact_type": ["phone", "email"],"customer_type": ["homeowner", "business"],"member_role": ["owner", "office", "technician"],"work_mode": ["field", "shop"]
          }
        }
} as const
