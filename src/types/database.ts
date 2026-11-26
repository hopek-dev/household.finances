export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          created_at: string
          currency: string
          external_account_id: string | null
          household_id: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          owner: Database["public"]["Enums"]["owner_t"]
          provider: string | null
          sign: number | null
          source: Database["public"]["Enums"]["account_source_t"]
          type: Database["public"]["Enums"]["account_type_t"]
        }
        Insert: {
          created_at?: string
          currency?: string
          external_account_id?: string | null
          household_id?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          owner: Database["public"]["Enums"]["owner_t"]
          provider?: string | null
          sign?: number | null
          source?: Database["public"]["Enums"]["account_source_t"]
          type: Database["public"]["Enums"]["account_type_t"]
        }
        Update: {
          created_at?: string
          currency?: string
          external_account_id?: string | null
          household_id?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          owner?: Database["public"]["Enums"]["owner_t"]
          provider?: string | null
          sign?: number | null
          source?: Database["public"]["Enums"]["account_source_t"]
          type?: Database["public"]["Enums"]["account_type_t"]
        }
        Relationships: [
          {
            foreignKeyName: "accounts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      assumptions: {
        Row: {
          created_at: string
          effective_from: string
          household_id: string
          id: string
          key: string
          notes: string | null
          value_numeric: number | null
          value_text: string | null
          value_type: string
        }
        Insert: {
          created_at?: string
          effective_from?: string
          household_id?: string
          id?: string
          key: string
          notes?: string | null
          value_numeric?: number | null
          value_text?: string | null
          value_type: string
        }
        Update: {
          created_at?: string
          effective_from?: string
          household_id?: string
          id?: string
          key?: string
          notes?: string | null
          value_numeric?: number | null
          value_text?: string | null
          value_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "assumptions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          at: string
          household_id: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          row_id: string | null
          table_name: string
          user_id: string | null
        }
        Insert: {
          action: string
          at?: string
          household_id?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name: string
          user_id?: string | null
        }
        Update: {
          action?: string
          at?: string
          household_id?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      balance_snapshots: {
        Row: {
          account_id: string
          as_of_date: string
          created_at: string
          fx_rate_to_gbp: number
          gbp_value: number | null
          household_id: string
          id: string
          native_value: number
          source: string
        }
        Insert: {
          account_id: string
          as_of_date: string
          created_at?: string
          fx_rate_to_gbp: number
          gbp_value?: number | null
          household_id?: string
          id?: string
          native_value: number
          source?: string
        }
        Update: {
          account_id?: string
          as_of_date?: string
          created_at?: string
          fx_rate_to_gbp?: number
          gbp_value?: number | null
          household_id?: string
          id?: string
          native_value?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "balance_snapshots_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "balance_snapshots_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_plans: {
        Row: {
          budget_year: number
          category_id: string
          household_id: string
          id: string
          plan_annual: number
        }
        Insert: {
          budget_year: number
          category_id: string
          household_id?: string
          id?: string
          plan_annual?: number
        }
        Update: {
          budget_year?: number
          category_id?: string
          household_id?: string
          id?: string
          plan_annual?: number
        }
        Relationships: [
          {
            foreignKeyName: "budget_plans_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_plans_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          dashboard_group: string | null
          group: Database["public"]["Enums"]["category_group_t"] | null
          household_id: string
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["category_kind_t"]
          name: string
          sort_order: number
        }
        Insert: {
          dashboard_group?: string | null
          group?: Database["public"]["Enums"]["category_group_t"] | null
          household_id?: string
          id?: string
          is_active?: boolean
          kind: Database["public"]["Enums"]["category_kind_t"]
          name: string
          sort_order?: number
        }
        Update: {
          dashboard_group?: string | null
          group?: Database["public"]["Enums"]["category_group_t"] | null
          household_id?: string
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["category_kind_t"]
          name?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "categories_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      category_rules: {
        Row: {
          category_id: string
          created_at: string
          household_id: string
          id: string
          is_suggestion: boolean
          match_field: string
          match_type: string
          match_value: string
          priority: number
        }
        Insert: {
          category_id: string
          created_at?: string
          household_id?: string
          id?: string
          is_suggestion?: boolean
          match_field: string
          match_type?: string
          match_value: string
          priority?: number
        }
        Update: {
          category_id?: string
          created_at?: string
          household_id?: string
          id?: string
          is_suggestion?: boolean
          match_field?: string
          match_type?: string
          match_value?: string
          priority?: number
        }
        Relationships: [
          {
            foreignKeyName: "category_rules_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_rules_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      fx_curve_inputs: {
        Row: {
          amount_per_month: number
          direction: string
          first_month: number
          household_id: string
          id: string
          last_month: number
          spot: number
          valuation_date: string
        }
        Insert: {
          amount_per_month?: number
          direction?: string
          first_month?: number
          household_id?: string
          id?: string
          last_month?: number
          spot?: number
          valuation_date?: string
        }
        Update: {
          amount_per_month?: number
          direction?: string
          first_month?: number
          household_id?: string
          id?: string
          last_month?: number
          spot?: number
          valuation_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "fx_curve_inputs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      fx_rates: {
        Row: {
          as_of: string
          created_at: string
          currency: string
          household_id: string
          id: string
          is_override: boolean
          rate_to_gbp: number
          source: string
        }
        Insert: {
          as_of: string
          created_at?: string
          currency: string
          household_id?: string
          id?: string
          is_override?: boolean
          rate_to_gbp: number
          source?: string
        }
        Update: {
          as_of?: string
          created_at?: string
          currency?: string
          household_id?: string
          id?: string
          is_override?: boolean
          rate_to_gbp?: number
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "fx_rates_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      guests: {
        Row: {
          contact: string | null
          day_or_evening: string | null
          dietary: string | null
          first_name: string
          gift_received: string | null
          group_name: string | null
          household_id: string
          id: string
          invite_sent: boolean
          last_name: string | null
          meal: string | null
          notes: string | null
          plus_one_name: string | null
          plus_one_rsvp: string | null
          rsvp: string | null
          side: Database["public"]["Enums"]["guest_side_t"]
          table_name: string | null
          thank_you_sent: boolean
        }
        Insert: {
          contact?: string | null
          day_or_evening?: string | null
          dietary?: string | null
          first_name: string
          gift_received?: string | null
          group_name?: string | null
          household_id?: string
          id?: string
          invite_sent?: boolean
          last_name?: string | null
          meal?: string | null
          notes?: string | null
          plus_one_name?: string | null
          plus_one_rsvp?: string | null
          rsvp?: string | null
          side: Database["public"]["Enums"]["guest_side_t"]
          table_name?: string | null
          thank_you_sent?: boolean
        }
        Update: {
          contact?: string | null
          day_or_evening?: string | null
          dietary?: string | null
          first_name?: string
          gift_received?: string | null
          group_name?: string | null
          household_id?: string
          id?: string
          invite_sent?: boolean
          last_name?: string | null
          meal?: string | null
          notes?: string | null
          plus_one_name?: string | null
          plus_one_rsvp?: string | null
          rsvp?: string | null
          side?: Database["public"]["Enums"]["guest_side_t"]
          table_name?: string | null
          thank_you_sent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "guests_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_members: {
        Row: {
          created_at: string
          display_name: Database["public"]["Enums"]["member_name_t"]
          household_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name: Database["public"]["Enums"]["member_name_t"]
          household_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: Database["public"]["Enums"]["member_name_t"]
          household_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          base_currency: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          base_currency?: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          base_currency?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      income_sources: {
        Row: {
          bonus_sacrifice_annual: number
          frequency: Database["public"]["Enums"]["frequency_t"]
          gross_annual: number
          household_id: string
          id: string
          notes: string | null
          pay_month: number | null
          person: Database["public"]["Enums"]["member_name_t"]
          salary_sacrifice_monthly: number
          source: string
          type: Database["public"]["Enums"]["income_type_t"]
        }
        Insert: {
          bonus_sacrifice_annual?: number
          frequency?: Database["public"]["Enums"]["frequency_t"]
          gross_annual?: number
          household_id?: string
          id?: string
          notes?: string | null
          pay_month?: number | null
          person: Database["public"]["Enums"]["member_name_t"]
          salary_sacrifice_monthly?: number
          source: string
          type: Database["public"]["Enums"]["income_type_t"]
        }
        Update: {
          bonus_sacrifice_annual?: number
          frequency?: Database["public"]["Enums"]["frequency_t"]
          gross_annual?: number
          household_id?: string
          id?: string
          notes?: string | null
          pay_month?: number | null
          person?: Database["public"]["Enums"]["member_name_t"]
          salary_sacrifice_monthly?: number
          source?: string
          type?: Database["public"]["Enums"]["income_type_t"]
        }
        Relationships: [
          {
            foreignKeyName: "income_sources_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_transactions: {
        Row: {
          date: string
          description: string
          fees: number
          household_id: string
          id: string
          interest: number
          loan_id: string
          principal: number
          total: number | null
        }
        Insert: {
          date: string
          description: string
          fees?: number
          household_id?: string
          id?: string
          interest?: number
          loan_id: string
          principal?: number
          total?: number | null
        }
        Update: {
          date?: string
          description?: string
          fees?: number
          household_id?: string
          id?: string
          interest?: number
          loan_id?: string
          principal?: number
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "loan_transactions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_transactions_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      loans: {
        Row: {
          account_id: string | null
          currency: string
          household_id: string
          id: string
          name: string
          open_date: string
          opening_balance: number
          owner: Database["public"]["Enums"]["member_name_t"]
          rate_source: string
        }
        Insert: {
          account_id?: string | null
          currency: string
          household_id?: string
          id?: string
          name: string
          open_date: string
          opening_balance?: number
          owner: Database["public"]["Enums"]["member_name_t"]
          rate_source?: string
        }
        Update: {
          account_id?: string | null
          currency?: string
          household_id?: string
          id?: string
          name?: string
          open_date?: string
          opening_balance?: number
          owner?: Database["public"]["Enums"]["member_name_t"]
          rate_source?: string
        }
        Relationships: [
          {
            foreignKeyName: "loans_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loans_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_actual_overrides: {
        Row: {
          amount: number
          category_id: string
          household_id: string
          id: string
          month: string
          notes: string | null
        }
        Insert: {
          amount: number
          category_id: string
          household_id?: string
          id?: string
          month: string
          notes?: string | null
        }
        Update: {
          amount?: number
          category_id?: string
          household_id?: string
          id?: string
          month?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monthly_actual_overrides_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monthly_actual_overrides_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      pension_pots: {
        Row: {
          account_id: string
          contribution_growth: number | null
          employer_monthly: number
          employer_pct_of_base: number | null
          growth_rate: number | null
          household_id: string
          id: string
          owner: Database["public"]["Enums"]["member_name_t"]
          provider: string | null
          years_to_retirement: number
          your_monthly: number
        }
        Insert: {
          account_id: string
          contribution_growth?: number | null
          employer_monthly?: number
          employer_pct_of_base?: number | null
          growth_rate?: number | null
          household_id?: string
          id?: string
          owner: Database["public"]["Enums"]["member_name_t"]
          provider?: string | null
          years_to_retirement: number
          your_monthly?: number
        }
        Update: {
          account_id?: string
          contribution_growth?: number | null
          employer_monthly?: number
          employer_pct_of_base?: number | null
          growth_rate?: number | null
          household_id?: string
          id?: string
          owner?: Database["public"]["Enums"]["member_name_t"]
          provider?: string | null
          years_to_retirement?: number
          your_monthly?: number
        }
        Relationships: [
          {
            foreignKeyName: "pension_pots_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pension_pots_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      planned_asset_sales: {
        Row: {
          account_id: string | null
          allocation: string
          asset: string
          household_id: string
          id: string
          notes: string | null
          proceeds: number
          sale_month: number
        }
        Insert: {
          account_id?: string | null
          allocation?: string
          asset: string
          household_id?: string
          id?: string
          notes?: string | null
          proceeds?: number
          sale_month: number
        }
        Update: {
          account_id?: string | null
          allocation?: string
          asset?: string
          household_id?: string
          id?: string
          notes?: string | null
          proceeds?: number
          sale_month?: number
        }
        Relationships: [
          {
            foreignKeyName: "planned_asset_sales_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "planned_asset_sales_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      planned_investments: {
        Row: {
          amount: number
          household_id: string
          id: string
          month: string
        }
        Insert: {
          amount?: number
          household_id?: string
          id?: string
          month: string
        }
        Update: {
          amount?: number
          household_id?: string
          id?: string
          month?: string
        }
        Relationships: [
          {
            foreignKeyName: "planned_investments_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      scenarios: {
        Row: {
          assumptions: Json
          created_at: string
          household_id: string
          id: string
          name: string
          results: Json | null
        }
        Insert: {
          assumptions: Json
          created_at?: string
          household_id?: string
          id?: string
          name: string
          results?: Json | null
        }
        Update: {
          assumptions?: Json
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          results?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "scenarios_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_runs: {
        Row: {
          connection_id: string | null
          error: string | null
          finished_at: string | null
          household_id: string
          id: string
          provider: string
          rows: number
          started_at: string
          status: string
        }
        Insert: {
          connection_id?: string | null
          error?: string | null
          finished_at?: string | null
          household_id: string
          id?: string
          provider: string
          rows?: number
          started_at?: string
          status?: string
        }
        Update: {
          connection_id?: string | null
          error?: string | null
          finished_at?: string | null
          household_id?: string
          id?: string
          provider?: string
          rows?: number
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_runs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_years: {
        Row: {
          additional_rate: number
          basic_limit: number
          basic_rate: number
          higher_limit: number
          higher_rate: number
          household_id: string
          id: string
          ni_main_rate: number
          ni_primary_threshold: number
          ni_upper_earnings: number
          ni_upper_rate: number
          pa_taper_threshold: number
          personal_allowance: number
          start_year: number
        }
        Insert: {
          additional_rate: number
          basic_limit: number
          basic_rate: number
          higher_limit: number
          higher_rate: number
          household_id?: string
          id?: string
          ni_main_rate: number
          ni_primary_threshold: number
          ni_upper_earnings: number
          ni_upper_rate: number
          pa_taper_threshold: number
          personal_allowance: number
          start_year: number
        }
        Update: {
          additional_rate?: number
          basic_limit?: number
          basic_rate?: number
          higher_limit?: number
          higher_rate?: number
          household_id?: string
          id?: string
          ni_main_rate?: number
          ni_primary_threshold?: number
          ni_upper_earnings?: number
          ni_upper_rate?: number
          pa_taper_threshold?: number
          personal_allowance?: number
          start_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "tax_years_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          account_id: string
          amount: number
          category_id: string | null
          created_at: string
          currency: string
          date: string
          description: string | null
          external_id: string
          household_id: string
          id: string
          is_transfer: boolean
          merchant: string | null
          monzo_category: string | null
          notes: string | null
          source: string
        }
        Insert: {
          account_id: string
          amount: number
          category_id?: string | null
          created_at?: string
          currency?: string
          date: string
          description?: string | null
          external_id: string
          household_id?: string
          id?: string
          is_transfer?: boolean
          merchant?: string | null
          monzo_category?: string | null
          notes?: string | null
          source?: string
        }
        Update: {
          account_id?: string
          amount?: number
          category_id?: string | null
          created_at?: string
          currency?: string
          date?: string
          description?: string | null
          external_id?: string
          household_id?: string
          id?: string
          is_transfer?: boolean
          merchant?: string | null
          monzo_category?: string | null
          notes?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_discounts: {
        Row: {
          amount: number
          condition: string | null
          description: string
          household_id: string
          id: string
          venue_id: string
        }
        Insert: {
          amount: number
          condition?: string | null
          description: string
          household_id?: string
          id?: string
          venue_id: string
        }
        Update: {
          amount?: number
          condition?: string | null
          description?: string
          household_id?: string
          id?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_discounts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_discounts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_payment_schedule: {
        Row: {
          amount: number
          due_date: string | null
          household_id: string
          id: string
          is_paid: boolean
          kind: string
          payee: string | null
          refundable: boolean
          venue_id: string
        }
        Insert: {
          amount: number
          due_date?: string | null
          household_id?: string
          id?: string
          is_paid?: boolean
          kind: string
          payee?: string | null
          refundable?: boolean
          venue_id: string
        }
        Update: {
          amount?: number
          due_date?: string | null
          household_id?: string
          id?: string
          is_paid?: boolean
          kind?: string
          payee?: string | null
          refundable?: boolean
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_payment_schedule_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_payment_schedule_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_quote_items: {
        Row: {
          category: string
          guests: number | null
          household_id: string
          id: string
          is_fixed: boolean
          item: string
          notes: string | null
          price_30_69pp: number | null
          price_70plus_or_fixed: number | null
          selected: boolean
          sort_order: number
          venue_id: string
        }
        Insert: {
          category: string
          guests?: number | null
          household_id?: string
          id?: string
          is_fixed?: boolean
          item: string
          notes?: string | null
          price_30_69pp?: number | null
          price_70plus_or_fixed?: number | null
          selected?: boolean
          sort_order?: number
          venue_id: string
        }
        Update: {
          category?: string
          guests?: number | null
          household_id?: string
          id?: string
          is_fixed?: boolean
          item?: string
          notes?: string | null
          price_30_69pp?: number | null
          price_70plus_or_fixed?: number | null
          selected?: boolean
          sort_order?: number
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_quote_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venue_quote_items_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venues: {
        Row: {
          discounts: number
          guests_day: number | null
          household_id: string
          id: string
          location: string | null
          name: string
          notes: string | null
          quote_date: string | null
          venue_hire: number
        }
        Insert: {
          discounts?: number
          guests_day?: number | null
          household_id?: string
          id?: string
          location?: string | null
          name: string
          notes?: string | null
          quote_date?: string | null
          venue_hire?: number
        }
        Update: {
          discounts?: number
          guests_day?: number | null
          household_id?: string
          id?: string
          location?: string | null
          name?: string
          notes?: string | null
          quote_date?: string | null
          venue_hire?: number
        }
        Relationships: [
          {
            foreignKeyName: "venues_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding: {
        Row: {
          active_venue_id: string | null
          contingency_pct: number
          household_id: string
          id: string
          savings_source_category_id: string | null
          wedding_date: string
        }
        Insert: {
          active_venue_id?: string | null
          contingency_pct?: number
          household_id?: string
          id?: string
          savings_source_category_id?: string | null
          wedding_date?: string
        }
        Update: {
          active_venue_id?: string | null
          contingency_pct?: number
          household_id?: string
          id?: string
          savings_source_category_id?: string | null
          wedding_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "wedding_active_venue_id_fkey"
            columns: ["active_venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wedding_savings_source_category_id_fkey"
            columns: ["savings_source_category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      wedding_budget_items: {
        Row: {
          actual: number
          budget: number
          category: string
          deposit: number
          due: string | null
          household_id: string
          id: string
          item: string
          notes: string | null
          paid: boolean
          sort_order: number
        }
        Insert: {
          actual?: number
          budget?: number
          category: string
          deposit?: number
          due?: string | null
          household_id?: string
          id?: string
          item: string
          notes?: string | null
          paid?: boolean
          sort_order?: number
        }
        Update: {
          actual?: number
          budget?: number
          category?: string
          deposit?: number
          due?: string | null
          household_id?: string
          id?: string
          item?: string
          notes?: string | null
          paid?: boolean
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "wedding_budget_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      zero_rates: {
        Row: {
          gbp_rate: number
          household_id: string
          id: string
          notes: string | null
          tenor: string
          usd_rate: number
          years: number
        }
        Insert: {
          gbp_rate: number
          household_id?: string
          id?: string
          notes?: string | null
          tenor: string
          usd_rate: number
          years: number
        }
        Update: {
          gbp_rate?: number
          household_id?: string
          id?: string
          notes?: string | null
          tenor?: string
          usd_rate?: number
          years?: number
        }
        Relationships: [
          {
            foreignKeyName: "zero_rates_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      current_household_id: { Args: never; Returns: string }
      is_member: { Args: { hid: string }; Returns: boolean }
      seed_household: { Args: { hid: string }; Returns: undefined }
    }
    Enums: {
      account_source_t: "manual" | "trading212" | "monzo" | "uas_loan"
      account_type_t:
        | "cash"
        | "stocks_shares"
        | "pension"
        | "property"
        | "other_property"
        | "liability"
      category_group_t: "required" | "discretionary"
      category_kind_t: "income" | "expense"
      frequency_t: "monthly" | "quarterly" | "annual" | "one_off"
      guest_side_t: "Hope" | "Vanessa"
      income_type_t: "salary" | "bonus" | "other"
      member_name_t: "Hope" | "Vanessa"
      owner_t: "Hope" | "Vanessa" | "Joint"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      account_source_t: ["manual", "trading212", "monzo", "uas_loan"],
      account_type_t: [
        "cash",
        "stocks_shares",
        "pension",
        "property",
        "other_property",
        "liability",
      ],
      category_group_t: ["required", "discretionary"],
      category_kind_t: ["income", "expense"],
      frequency_t: ["monthly", "quarterly", "annual", "one_off"],
      guest_side_t: ["Hope", "Vanessa"],
      income_type_t: ["salary", "bonus", "other"],
      member_name_t: ["Hope", "Vanessa"],
      owner_t: ["Hope", "Vanessa", "Joint"],
    },
  },
} as const

