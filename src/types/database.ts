
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "accounts": {
                  Row: {
                    "connection_id": string | null,"created_at": string,"currency": string,"external_account_id": string | null,"household_id": string,"id": string,"is_active": boolean,"name": string,"notes": string | null,"owner": Database["public"]['Enums']["owner_t"],"provider": string | null,"sign": number | null,"source": Database["public"]['Enums']["account_source_t"],"type": Database["public"]['Enums']["account_type_t"]
                  }
                  ComputedFields: never
                  Insert: {
                    "connection_id"?: string | null,"created_at"?: string,"currency"?: string,"external_account_id"?: string | null,"household_id"?: string,"id"?: string,"is_active"?: boolean,"name": string,"notes"?: string | null,"owner": Database["public"]['Enums']["owner_t"],"provider"?: string | null,"sign"?: never,"source"?: Database["public"]['Enums']["account_source_t"],"type": Database["public"]['Enums']["account_type_t"]
                  }
                  Update: {
                    "connection_id"?: string | null,"created_at"?: string,"currency"?: string,"external_account_id"?: string | null,"household_id"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"notes"?: string | null,"owner"?: Database["public"]['Enums']["owner_t"],"provider"?: string | null,"sign"?: never,"source"?: Database["public"]['Enums']["account_source_t"],"type"?: Database["public"]['Enums']["account_type_t"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: false
      referencedRelation: "connections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "accounts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"allowed_emails": {
                  Row: {
                    "created_at": string,"display_name": Database["public"]['Enums']["member_name_t"],"email": string,"household_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": Database["public"]['Enums']["member_name_t"],"email": string,"household_id": string,"id"?: string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: Database["public"]['Enums']["member_name_t"],"email"?: string,"household_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "allowed_emails_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"assumptions": {
                  Row: {
                    "created_at": string,"effective_from": string,"household_id": string,"id": string,"key": string,"notes": string | null,"value_numeric": number | null,"value_text": string | null,"value_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"effective_from"?: string,"household_id"?: string,"id"?: string,"key": string,"notes"?: string | null,"value_numeric"?: number | null,"value_text"?: string | null,"value_type": string
                  }
                  Update: {
                    "created_at"?: string,"effective_from"?: string,"household_id"?: string,"id"?: string,"key"?: string,"notes"?: string | null,"value_numeric"?: number | null,"value_text"?: string | null,"value_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assumptions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"at": string,"household_id": string | null,"id": number,"new_data": Json | null,"old_data": Json | null,"row_id": string | null,"table_name": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"at"?: string,"household_id"?: string | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"row_id"?: string | null,"table_name": string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"at"?: string,"household_id"?: string | null,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"row_id"?: string | null,"table_name"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"balance_snapshots": {
                  Row: {
                    "account_id": string,"as_of_date": string,"created_at": string,"fx_rate_to_gbp": number,"gbp_value": number | null,"household_id": string,"id": string,"native_value": number,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"as_of_date": string,"created_at"?: string,"fx_rate_to_gbp": number,"gbp_value"?: never,"household_id"?: string,"id"?: string,"native_value": number,"source"?: string
                  }
                  Update: {
                    "account_id"?: string,"as_of_date"?: string,"created_at"?: string,"fx_rate_to_gbp"?: number,"gbp_value"?: never,"household_id"?: string,"id"?: string,"native_value"?: number,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "balance_snapshots_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "balance_snapshots_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_plans": {
                  Row: {
                    "budget_year": number,"category_id": string,"household_id": string,"id": string,"plan_annual": number
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_year": number,"category_id": string,"household_id"?: string,"id"?: string,"plan_annual"?: number
                  }
                  Update: {
                    "budget_year"?: number,"category_id"?: string,"household_id"?: string,"id"?: string,"plan_annual"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_plans_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "budget_plans_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "dashboard_group": string | null,"group": Database["public"]['Enums']["category_group_t"] | null,"household_id": string,"id": string,"is_active": boolean,"kind": Database["public"]['Enums']["category_kind_t"],"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "dashboard_group"?: string | null,"group"?: Database["public"]['Enums']["category_group_t"] | null,"household_id"?: string,"id"?: string,"is_active"?: boolean,"kind": Database["public"]['Enums']["category_kind_t"],"name": string,"sort_order"?: number
                  }
                  Update: {
                    "dashboard_group"?: string | null,"group"?: Database["public"]['Enums']["category_group_t"] | null,"household_id"?: string,"id"?: string,"is_active"?: boolean,"kind"?: Database["public"]['Enums']["category_kind_t"],"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"card_feeds": {
                  Row: {
                    "account_id": string | null,"balance": number | null,"balance_at": string | null,"feed_latest": string | null,"loan_id": string | null,"connection_id": string,"created_at": string,"currency": string | null,"external_id": string,"household_id": string,"id": string,"institution": string | null,"last_synced_at": string | null,"name": string,"status": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"balance"?: number | null,"balance_at"?: string | null,"feed_latest"?: string | null,"loan_id"?: string | null,"connection_id": string,"created_at"?: string,"currency"?: string | null,"external_id": string,"household_id": string,"id"?: string,"institution"?: string | null,"last_synced_at"?: string | null,"name": string,"status"?: string | null
                  }
                  Update: {
                    "account_id"?: string | null,"balance"?: number | null,"balance_at"?: string | null,"feed_latest"?: string | null,"loan_id"?: string | null,"connection_id"?: string,"created_at"?: string,"currency"?: string | null,"external_id"?: string,"household_id"?: string,"id"?: string,"institution"?: string | null,"last_synced_at"?: string | null,"name"?: string,"status"?: string | null
                  }
                  Relationships: []
                },"category_rules": {
                  Row: {
                    "category_id": string | null,"created_at": string,"household_id": string,"id": string,"is_suggestion": boolean,"is_transfer": boolean,"match_field": string,"match_type": string,"match_value": string,"priority": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id"?: string | null,"created_at"?: string,"household_id"?: string,"id"?: string,"is_suggestion"?: boolean,"is_transfer"?: boolean,"match_field": string,"match_type"?: string,"match_value": string,"priority"?: number
                  }
                  Update: {
                    "category_id"?: string | null,"created_at"?: string,"household_id"?: string,"id"?: string,"is_suggestion"?: boolean,"is_transfer"?: boolean,"match_field"?: string,"match_type"?: string,"match_value"?: string,"priority"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "category_rules_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "category_rules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"connections": {
                  Row: {
                    "account_id": string | null,"api_key_secret_id": string | null,"api_secret_secret_id": string | null,"created_at": string,"environment": string,"external_user_id": string | null,"household_id": string,"id": string,"label": string,"last_error": string | null,"last_synced_at": string | null,"owner": Database["public"]['Enums']["owner_t"],"provider": string,"status": string,"sync_cursor": string | null,"token_expires_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"api_key_secret_id"?: string | null,"api_secret_secret_id"?: string | null,"created_at"?: string,"environment"?: string,"external_user_id"?: string | null,"household_id": string,"id"?: string,"label": string,"last_error"?: string | null,"last_synced_at"?: string | null,"owner": Database["public"]['Enums']["owner_t"],"provider": string,"status"?: string,"sync_cursor"?: string | null,"token_expires_at"?: string | null
                  }
                  Update: {
                    "account_id"?: string | null,"api_key_secret_id"?: string | null,"api_secret_secret_id"?: string | null,"created_at"?: string,"environment"?: string,"external_user_id"?: string | null,"household_id"?: string,"id"?: string,"label"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"owner"?: Database["public"]['Enums']["owner_t"],"provider"?: string,"status"?: string,"sync_cursor"?: string | null,"token_expires_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "connections_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "connections_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"fx_curve_inputs": {
                  Row: {
                    "amount_per_month": number,"direction": string,"first_month": number,"household_id": string,"id": string,"last_month": number,"spot": number,"valuation_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_per_month"?: number,"direction"?: string,"first_month"?: number,"household_id"?: string,"id"?: string,"last_month"?: number,"spot"?: number,"valuation_date"?: string
                  }
                  Update: {
                    "amount_per_month"?: number,"direction"?: string,"first_month"?: number,"household_id"?: string,"id"?: string,"last_month"?: number,"spot"?: number,"valuation_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fx_curve_inputs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"fx_rates": {
                  Row: {
                    "as_of": string,"created_at": string,"currency": string,"household_id": string,"id": string,"is_override": boolean,"rate_to_gbp": number,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "as_of": string,"created_at"?: string,"currency": string,"household_id"?: string,"id"?: string,"is_override"?: boolean,"rate_to_gbp": number,"source"?: string
                  }
                  Update: {
                    "as_of"?: string,"created_at"?: string,"currency"?: string,"household_id"?: string,"id"?: string,"is_override"?: boolean,"rate_to_gbp"?: number,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fx_rates_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "created_at": string,"display_name": Database["public"]['Enums']["member_name_t"],"household_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": Database["public"]['Enums']["member_name_t"],"household_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: Database["public"]['Enums']["member_name_t"],"household_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "base_currency": string,"created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string,"created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "base_currency"?: string,"created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"income_sources": {
                  Row: {
                    "bonus_sacrifice_annual": number,"frequency": Database["public"]['Enums']["frequency_t"],"gross_annual": number,"household_id": string,"id": string,"notes": string | null,"pay_month": number | null,"person": Database["public"]['Enums']["member_name_t"],"salary_sacrifice_monthly": number,"source": string,"type": Database["public"]['Enums']["income_type_t"]
                  }
                  ComputedFields: never
                  Insert: {
                    "bonus_sacrifice_annual"?: number,"frequency"?: Database["public"]['Enums']["frequency_t"],"gross_annual"?: number,"household_id"?: string,"id"?: string,"notes"?: string | null,"pay_month"?: number | null,"person": Database["public"]['Enums']["member_name_t"],"salary_sacrifice_monthly"?: number,"source": string,"type": Database["public"]['Enums']["income_type_t"]
                  }
                  Update: {
                    "bonus_sacrifice_annual"?: number,"frequency"?: Database["public"]['Enums']["frequency_t"],"gross_annual"?: number,"household_id"?: string,"id"?: string,"notes"?: string | null,"pay_month"?: number | null,"person"?: Database["public"]['Enums']["member_name_t"],"salary_sacrifice_monthly"?: number,"source"?: string,"type"?: Database["public"]['Enums']["income_type_t"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "income_sources_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"loan_imports": {
                  Row: {
                    "file_hash": string,"file_name": string,"household_id": string,"id": string,"imported_at": string,"inserted_count": number,"ledger_balance": number | null,"loan_id": string,"period_end": string | null,"period_start": string | null,"row_count": number,"skipped_count": number,"statement_balance": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "file_hash": string,"file_name": string,"household_id"?: string,"id"?: string,"imported_at"?: string,"inserted_count"?: number,"ledger_balance"?: number | null,"loan_id": string,"period_end"?: string | null,"period_start"?: string | null,"row_count"?: number,"skipped_count"?: number,"statement_balance"?: number | null
                  }
                  Update: {
                    "file_hash"?: string,"file_name"?: string,"household_id"?: string,"id"?: string,"imported_at"?: string,"inserted_count"?: number,"ledger_balance"?: number | null,"loan_id"?: string,"period_end"?: string | null,"period_start"?: string | null,"row_count"?: number,"skipped_count"?: number,"statement_balance"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "loan_imports_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loan_imports_loan_id_fkey"
      columns: ["loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["id"]
    }
                  ]
                },"loan_transactions": {
                  Row: {
                    "date": string,"description": string,"estimated": boolean,"external_id": string | null,"fees": number,"household_id": string,"id": string,"interest": number,"loan_id": string,"occurrence": number,"principal": number,"total": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"description": string,"estimated"?: boolean,"external_id"?: string | null,"fees"?: number,"household_id"?: string,"id"?: string,"interest"?: number,"loan_id": string,"occurrence"?: number,"principal"?: number,"total"?: never
                  }
                  Update: {
                    "date"?: string,"description"?: string,"estimated"?: boolean,"external_id"?: string | null,"fees"?: number,"household_id"?: string,"id"?: string,"interest"?: number,"loan_id"?: string,"occurrence"?: number,"principal"?: number,"total"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "loan_transactions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loan_transactions_loan_id_fkey"
      columns: ["loan_id"]
isOneToOne: false
      referencedRelation: "loans"
      referencedColumns: ["id"]
    }
                  ]
                },"loans": {
                  Row: {
                    "account_id": string | null,"currency": string,"household_id": string,"id": string,"loan_number": string | null,"name": string,"open_date": string,"opening_balance": number,"owner": Database["public"]['Enums']["member_name_t"],"rate_source": string,"statement_mapping": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"currency": string,"household_id"?: string,"id"?: string,"loan_number"?: string | null,"name": string,"open_date": string,"opening_balance"?: number,"owner": Database["public"]['Enums']["member_name_t"],"rate_source"?: string,"statement_mapping"?: Json | null
                  }
                  Update: {
                    "account_id"?: string | null,"currency"?: string,"household_id"?: string,"id"?: string,"loan_number"?: string | null,"name"?: string,"open_date"?: string,"opening_balance"?: number,"owner"?: Database["public"]['Enums']["member_name_t"],"rate_source"?: string,"statement_mapping"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "loans_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "loans_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"monthly_actual_overrides": {
                  Row: {
                    "amount": number,"category_id": string,"household_id": string,"id": string,"month": string,"notes": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category_id": string,"household_id"?: string,"id"?: string,"month": string,"notes"?: string | null
                  }
                  Update: {
                    "amount"?: number,"category_id"?: string,"household_id"?: string,"id"?: string,"month"?: string,"notes"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "monthly_actual_overrides_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "monthly_actual_overrides_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"oauth_states": {
                  Row: {
                    "created_at": string,"expires_at": string,"household_id": string,"label": string,"owner": Database["public"]['Enums']["owner_t"],"state": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string,"household_id": string,"label": string,"owner": Database["public"]['Enums']["owner_t"],"state": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"household_id"?: string,"label"?: string,"owner"?: Database["public"]['Enums']["owner_t"],"state"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "oauth_states_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"pension_pots": {
                  Row: {
                    "account_id": string,"contribution_growth": number | null,"employer_monthly": number,"employer_pct_of_base": number | null,"growth_rate": number | null,"household_id": string,"id": string,"owner": Database["public"]['Enums']["member_name_t"],"provider": string | null,"years_to_retirement": number,"your_monthly": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"contribution_growth"?: number | null,"employer_monthly"?: number,"employer_pct_of_base"?: number | null,"growth_rate"?: number | null,"household_id"?: string,"id"?: string,"owner": Database["public"]['Enums']["member_name_t"],"provider"?: string | null,"years_to_retirement": number,"your_monthly"?: number
                  }
                  Update: {
                    "account_id"?: string,"contribution_growth"?: number | null,"employer_monthly"?: number,"employer_pct_of_base"?: number | null,"growth_rate"?: number | null,"household_id"?: string,"id"?: string,"owner"?: Database["public"]['Enums']["member_name_t"],"provider"?: string | null,"years_to_retirement"?: number,"your_monthly"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "pension_pots_account_id_fkey"
      columns: ["account_id"]
isOneToOne: true
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pension_pots_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"planned_asset_sales": {
                  Row: {
                    "account_id": string | null,"allocation": string,"asset": string,"household_id": string,"id": string,"notes": string | null,"proceeds": number,"sale_month": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"allocation"?: string,"asset": string,"household_id"?: string,"id"?: string,"notes"?: string | null,"proceeds"?: number,"sale_month": number
                  }
                  Update: {
                    "account_id"?: string | null,"allocation"?: string,"asset"?: string,"household_id"?: string,"id"?: string,"notes"?: string | null,"proceeds"?: number,"sale_month"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_asset_sales_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "planned_asset_sales_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"planned_investments": {
                  Row: {
                    "amount": number,"household_id": string,"id": string,"month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number,"household_id"?: string,"id"?: string,"month": string
                  }
                  Update: {
                    "amount"?: number,"household_id"?: string,"id"?: string,"month"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_investments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"positions": {
                  Row: {
                    "account_id": string | null,"average_price_paid": number | null,"connection_id": string,"current_price": number | null,"current_value": number | null,"fx_impact": number | null,"household_id": string,"id": string,"instrument_currency": string | null,"isin": string | null,"name": string | null,"opened_at": string | null,"quantity": number,"synced_at": string,"ticker": string,"total_cost": number | null,"unrealized_pl": number | null,"wallet_currency": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"average_price_paid"?: number | null,"connection_id": string,"current_price"?: number | null,"current_value"?: number | null,"fx_impact"?: number | null,"household_id": string,"id"?: string,"instrument_currency"?: string | null,"isin"?: string | null,"name"?: string | null,"opened_at"?: string | null,"quantity": number,"synced_at"?: string,"ticker": string,"total_cost"?: number | null,"unrealized_pl"?: number | null,"wallet_currency"?: string | null
                  }
                  Update: {
                    "account_id"?: string | null,"average_price_paid"?: number | null,"connection_id"?: string,"current_price"?: number | null,"current_value"?: number | null,"fx_impact"?: number | null,"household_id"?: string,"id"?: string,"instrument_currency"?: string | null,"isin"?: string | null,"name"?: string | null,"opened_at"?: string | null,"quantity"?: number,"synced_at"?: string,"ticker"?: string,"total_cost"?: number | null,"unrealized_pl"?: number | null,"wallet_currency"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "positions_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "positions_connection_id_fkey"
      columns: ["connection_id"]
isOneToOne: false
      referencedRelation: "connections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "positions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"scenarios": {
                  Row: {
                    "assumptions": NonNullable<Json>,"created_at": string,"household_id": string,"id": string,"name": string,"results": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assumptions": NonNullable<Json>,"created_at"?: string,"household_id"?: string,"id"?: string,"name": string,"results"?: Json | null
                  }
                  Update: {
                    "assumptions"?: NonNullable<Json>,"created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string,"results"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "scenarios_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"statement_imports": {
                  Row: {
                    "closing_balance": number | null,"file_hash": string,"file_name": string,"household_id": string,"id": string,"imported_at": string,"inserted_count": number,"period_end": string | null,"period_start": string | null,"row_count": number,"skipped_count": number,"source_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closing_balance"?: number | null,"file_hash": string,"file_name": string,"household_id"?: string,"id"?: string,"imported_at"?: string,"inserted_count"?: number,"period_end"?: string | null,"period_start"?: string | null,"row_count"?: number,"skipped_count"?: number,"source_id": string
                  }
                  Update: {
                    "closing_balance"?: number | null,"file_hash"?: string,"file_name"?: string,"household_id"?: string,"id"?: string,"imported_at"?: string,"inserted_count"?: number,"period_end"?: string | null,"period_start"?: string | null,"row_count"?: number,"skipped_count"?: number,"source_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "statement_imports_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "statement_imports_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "statement_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"statement_sources": {
                  Row: {
                    "account_id": string,"created_at": string,"household_id": string,"id": string,"kind": string,"mapping": Json | null,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"mapping"?: Json | null,"name": string
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"mapping"?: Json | null,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "statement_sources_account_id_fkey"
      columns: ["account_id"]
isOneToOne: true
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "statement_sources_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"sync_runs": {
                  Row: {
                    "connection_id": string | null,"error": string | null,"finished_at": string | null,"household_id": string,"id": string,"provider": string,"rows": number,"started_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connection_id"?: string | null,"error"?: string | null,"finished_at"?: string | null,"household_id": string,"id"?: string,"provider": string,"rows"?: number,"started_at"?: string,"status"?: string
                  }
                  Update: {
                    "connection_id"?: string | null,"error"?: string | null,"finished_at"?: string | null,"household_id"?: string,"id"?: string,"provider"?: string,"rows"?: number,"started_at"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sync_runs_connection_fk"
      columns: ["connection_id"]
isOneToOne: false
      referencedRelation: "connections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sync_runs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_years": {
                  Row: {
                    "additional_rate": number,"basic_limit": number,"basic_rate": number,"higher_limit": number,"higher_rate": number,"household_id": string,"id": string,"ni_main_rate": number,"ni_primary_threshold": number,"ni_upper_earnings": number,"ni_upper_rate": number,"pa_taper_threshold": number,"personal_allowance": number,"start_year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "additional_rate": number,"basic_limit": number,"basic_rate": number,"higher_limit": number,"higher_rate": number,"household_id"?: string,"id"?: string,"ni_main_rate": number,"ni_primary_threshold": number,"ni_upper_earnings": number,"ni_upper_rate": number,"pa_taper_threshold": number,"personal_allowance": number,"start_year": number
                  }
                  Update: {
                    "additional_rate"?: number,"basic_limit"?: number,"basic_rate"?: number,"higher_limit"?: number,"higher_rate"?: number,"household_id"?: string,"id"?: string,"ni_main_rate"?: number,"ni_primary_threshold"?: number,"ni_upper_earnings"?: number,"ni_upper_rate"?: number,"pa_taper_threshold"?: number,"personal_allowance"?: number,"start_year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_years_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "account_id": string,"amount": number,"category_id": string | null,"created_at": string,"currency": string,"date": string,"description": string | null,"external_id": string,"household_id": string,"id": string,"is_transfer": boolean,"merchant": string | null,"merchant_category": string | null,"merchant_emoji": string | null,"merchant_name": string | null,"monzo_notes": string | null,"monzo_category": string | null,"notes": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"category_id"?: string | null,"created_at"?: string,"currency"?: string,"date": string,"description"?: string | null,"external_id": string,"household_id"?: string,"id"?: string,"is_transfer"?: boolean,"merchant"?: string | null,"merchant_category"?: string | null,"merchant_emoji"?: string | null,"merchant_name"?: string | null,"monzo_notes"?: string | null,"monzo_category"?: string | null,"notes"?: string | null,"source"?: string
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"category_id"?: string | null,"created_at"?: string,"currency"?: string,"date"?: string,"description"?: string | null,"external_id"?: string,"household_id"?: string,"id"?: string,"is_transfer"?: boolean,"merchant"?: string | null,"merchant_category"?: string | null,"merchant_emoji"?: string | null,"merchant_name"?: string | null,"monzo_notes"?: string | null,"monzo_category"?: string | null,"notes"?: string | null,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"zero_rates": {
                  Row: {
                    "gbp_rate": number,"household_id": string,"id": string,"notes": string | null,"tenor": string,"usd_rate": number,"years": number
                  }
                  ComputedFields: never
                  Insert: {
                    "gbp_rate": number,"household_id"?: string,"id"?: string,"notes"?: string | null,"tenor": string,"usd_rate": number,"years": number
                  }
                  Update: {
                    "gbp_rate"?: number,"household_id"?: string,"id"?: string,"notes"?: string | null,"tenor"?: string,"usd_rate"?: number,"years"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "zero_rates_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "configure_sync":
{ Args: { "p_cron_secret": string,"p_functions_url": string }; Returns: undefined
                           },
"current_household_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_connection_credentials":
{ Args: { "p_connection_id": string }; Returns: {
              "api_key": string,"api_secret": string,"environment": string
            }[]
                           },
"get_monzo_tokens":
{ Args: { "p_connection_id": string }; Returns: {
              "access_token": string,"external_user_id": string,"refresh_token": string,"token_expires_at": string
            }[]
                           },
"is_member":
{ Args: { "hid": string }; Returns: boolean
                           },
"seed_household":
{ Args: { "hid": string }; Returns: undefined
                           },
"trigger_syncs":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"update_monzo_tokens":
{ Args: { "p_access": string,"p_connection_id": string,"p_expires_at": string,"p_refresh": string }; Returns: undefined
                           },
"upsert_monzo_connection":
{ Args: { "p_access": string,"p_expires_at": string,"p_household_id": string,"p_label": string,"p_monzo_user_id": string,"p_owner": Database["public"]['Enums']["owner_t"],"p_refresh": string }; Returns: string
                           },
"upsert_t212_connection":
{ Args: { "p_account_id": string,"p_api_key": string,"p_api_secret": string,"p_environment": string,"p_label": string,"p_owner": Database["public"]['Enums']["owner_t"] }; Returns: string
                           }
          }
          Enums: {
            "account_source_t": "manual"|"trading212"|"monzo"|"uas_loan"|"lunchflow","account_type_t": "cash"|"stocks_shares"|"pension"|"property"|"other_property"|"liability","category_group_t": "required"|"discretionary"|"savings"|"investments"|"capital","category_kind_t": "income"|"expense","frequency_t": "monthly"|"quarterly"|"annual"|"one_off","income_type_t": "salary"|"bonus"|"other","member_name_t": "Hope"|"Vanessa","owner_t": "Hope"|"Vanessa"|"Joint"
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "account_source_t": ["manual", "trading212", "monzo", "uas_loan", "lunchflow"],"account_type_t": ["cash", "stocks_shares", "pension", "property", "other_property", "liability"],"category_group_t": ["required", "discretionary", "savings", "investments", "capital"],"category_kind_t": ["income", "expense"],"frequency_t": ["monthly", "quarterly", "annual", "one_off"],"income_type_t": ["salary", "bonus", "other"],"member_name_t": ["Hope", "Vanessa"],"owner_t": ["Hope", "Vanessa", "Joint"]
          }
        }
} as const
