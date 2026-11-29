export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      account_blocklist: {
        Row: {
          created_at: string;
          created_by: string | null;
          email: string;
          google_sub: string | null;
          id: string;
          note: string | null;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          email: string;
          google_sub?: string | null;
          id?: string;
          note?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          email?: string;
          google_sub?: string | null;
          id?: string;
          note?: string | null;
        };
        Relationships: [];
      };
      app_settings: {
        Row: {
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: Json;
        };
        Insert: {
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value: Json;
        };
        Update: {
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: Json;
        };
        Relationships: [];
      };
      case_notes: {
        Row: {
          author_id: string | null;
          author_name: string | null;
          body: string;
          case_id: string;
          created_at: string;
          id: string;
        };
        Insert: {
          author_id?: string | null;
          author_name?: string | null;
          body: string;
          case_id: string;
          created_at?: string;
          id?: string;
        };
        Update: {
          author_id?: string | null;
          author_name?: string | null;
          body?: string;
          case_id?: string;
          created_at?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "case_notes_author_id_fkey";
            columns: ["author_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "case_notes_case_id_fkey";
            columns: ["case_id"];
            isOneToOne: false;
            referencedRelation: "tutoring_cases";
            referencedColumns: ["id"];
          },
        ];
      };
      compared_cases: {
        Row: {
          case_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          case_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          case_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "compared_cases_case_id_fkey";
            columns: ["case_id"];
            isOneToOne: false;
            referencedRelation: "tutoring_cases";
            referencedColumns: ["id"];
          },
        ];
      };
      centre_affiliations: {
        Row: {
          centre_id: string;
          created_at: string;
          decided_at: string | null;
          decided_by: string | null;
          id: string;
          requested_by: string | null;
          role_type: string;
          status: string;
          user_id: string;
        };
        Insert: {
          centre_id: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          requested_by?: string | null;
          role_type: string;
          status?: string;
          user_id: string;
        };
        Update: {
          centre_id?: string;
          created_at?: string;
          decided_at?: string | null;
          decided_by?: string | null;
          id?: string;
          requested_by?: string | null;
          role_type?: string;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "centre_affiliations_centre_id_fkey";
            columns: ["centre_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "centre_affiliations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      courses: {
        Row: {
          assigned_tutor_id: string | null;
          created_at: string;
          created_by: string | null;
          currency: string;
          curriculum: string | null;
          description: string | null;
          district: string | null;
          end_date: string | null;
          format: string | null;
          highlights: string[];
          id: string;
          image_url: string | null;
          instruction_languages: string[];
          is_published: boolean;
          level: string | null;
          mode: Database["public"]["Enums"]["case_mode"];
          organization_id: string;
          price: number | null;
          price_display: string | null;
          schedule_summary: string | null;
          schedule_text: string | null;
          session_days: string[];
          start_date: string | null;
          subject: string | null;
          summary: string | null;
          target_grade: string | null;
          title: string;
          trial_available: boolean;
          updated_at: string;
        };
        Insert: {
          assigned_tutor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          curriculum?: string | null;
          description?: string | null;
          district?: string | null;
          end_date?: string | null;
          format?: string | null;
          highlights?: string[];
          id?: string;
          image_url?: string | null;
          instruction_languages?: string[];
          is_published?: boolean;
          level?: string | null;
          mode?: Database["public"]["Enums"]["case_mode"];
          organization_id: string;
          price?: number | null;
          price_display?: string | null;
          schedule_summary?: string | null;
          schedule_text?: string | null;
          session_days?: string[];
          start_date?: string | null;
          subject?: string | null;
          summary?: string | null;
          target_grade?: string | null;
          title: string;
          trial_available?: boolean;
          updated_at?: string;
        };
        Update: {
          assigned_tutor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          currency?: string;
          curriculum?: string | null;
          description?: string | null;
          district?: string | null;
          end_date?: string | null;
          format?: string | null;
          highlights?: string[];
          id?: string;
          image_url?: string | null;
          instruction_languages?: string[];
          is_published?: boolean;
          level?: string | null;
          mode?: Database["public"]["Enums"]["case_mode"];
          organization_id?: string;
          price?: number | null;
          price_display?: string | null;
          schedule_summary?: string | null;
          schedule_text?: string | null;
          session_days?: string[];
          start_date?: string | null;
          subject?: string | null;
          summary?: string | null;
          target_grade?: string | null;
          title?: string;
          trial_available?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "courses_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      exchange_rates: {
        Row: {
          rate: number;
          source_currency: Database["public"]["Enums"]["supported_currency"];
          target_currency: Database["public"]["Enums"]["supported_currency"];
          updated_at: string;
        };
        Insert: {
          rate: number;
          source_currency: Database["public"]["Enums"]["supported_currency"];
          target_currency: Database["public"]["Enums"]["supported_currency"];
          updated_at?: string;
        };
        Update: {
          rate?: number;
          source_currency?: Database["public"]["Enums"]["supported_currency"];
          target_currency?: Database["public"]["Enums"]["supported_currency"];
          updated_at?: string;
        };
        Relationships: [];
      };
      group_cohorts: {
        Row: {
          created_at: string;
          curriculum: string;
          description: string | null;
          district: string | null;
          id: string;
          max_seats: number;
          min_seats: number;
          mode: string;
          per_student_rate_hkd: number;
          status: string;
          student_level: string;
          subject: string;
          title: string;
          tutor_id: string;
          updated_at: string;
          weekly_schedule: string;
        };
        Insert: {
          created_at?: string;
          curriculum: string;
          description?: string | null;
          district?: string | null;
          id?: string;
          max_seats: number;
          min_seats?: number;
          mode: string;
          per_student_rate_hkd: number;
          status?: string;
          student_level: string;
          subject: string;
          title: string;
          tutor_id: string;
          updated_at?: string;
          weekly_schedule: string;
        };
        Update: {
          created_at?: string;
          curriculum?: string;
          description?: string | null;
          district?: string | null;
          id?: string;
          max_seats?: number;
          min_seats?: number;
          mode?: string;
          per_student_rate_hkd?: number;
          status?: string;
          student_level?: string;
          subject?: string;
          title?: string;
          tutor_id?: string;
          updated_at?: string;
          weekly_schedule?: string;
        };
        Relationships: [
          {
            foreignKeyName: "group_cohorts_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_members: {
        Row: {
          claimed_at: string | null;
          created_at: string;
          email: string;
          id: string;
          invited_at: string;
          invited_by: string | null;
          organization_id: string;
          role: Database["public"]["Enums"]["org_member_role"];
          status: Database["public"]["Enums"]["org_member_status"];
          user_id: string | null;
        };
        Insert: {
          claimed_at?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          invited_at?: string;
          invited_by?: string | null;
          organization_id: string;
          role?: Database["public"]["Enums"]["org_member_role"];
          status?: Database["public"]["Enums"]["org_member_status"];
          user_id?: string | null;
        };
        Update: {
          claimed_at?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          invited_at?: string;
          invited_by?: string | null;
          organization_id?: string;
          role?: Database["public"]["Enums"]["org_member_role"];
          status?: Database["public"]["Enums"]["org_member_status"];
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          contact_email: string | null;
          contact_phone: string | null;
          cover_image_url: string | null;
          created_at: string;
          created_by: string;
          description: string | null;
          district: string | null;
          facebook_url: string | null;
          faq: Json;
          founded_year: number | null;
          id: string;
          instagram_url: string | null;
          intro_video_url: string | null;
          languages: string | null;
          linkedin_url: string | null;
          logo_url: string | null;
          name: string;
          plan: Database["public"]["Enums"]["org_plan"];
          rednote_url: string | null;
          slug: string;
          status: Database["public"]["Enums"]["org_status"];
          tagline: string | null;
          updated_at: string;
          website_url: string | null;
          whatsapp_number: string | null;
          x_url: string | null;
          authority_ack_at?: string | null;
          br_number?: string | null;
          br_reviewed_at?: string | null;
          br_reviewed_by?: string | null;
          charity_identifier?: string | null;
          edb_identifier?: string | null;
          legal_entity_name?: string | null;
          org_type?: string | null;
          rep_name?: string | null;
          rep_role?: string | null;
          trading_name?: string | null;
          youtube_url: string | null;
        };
        Insert: {
          contact_email?: string | null;
          contact_phone?: string | null;
          cover_image_url?: string | null;
          created_at?: string;
          created_by: string;
          description?: string | null;
          district?: string | null;
          facebook_url?: string | null;
          faq?: Json;
          founded_year?: number | null;
          id?: string;
          instagram_url?: string | null;
          intro_video_url?: string | null;
          languages?: string | null;
          linkedin_url?: string | null;
          logo_url?: string | null;
          name: string;
          plan?: Database["public"]["Enums"]["org_plan"];
          rednote_url?: string | null;
          slug: string;
          status?: Database["public"]["Enums"]["org_status"];
          tagline?: string | null;
          updated_at?: string;
          website_url?: string | null;
          whatsapp_number?: string | null;
          x_url?: string | null;
          authority_ack_at?: string | null;
          br_number?: string | null;
          br_reviewed_at?: string | null;
          br_reviewed_by?: string | null;
          charity_identifier?: string | null;
          edb_identifier?: string | null;
          legal_entity_name?: string | null;
          org_type?: string | null;
          rep_name?: string | null;
          rep_role?: string | null;
          trading_name?: string | null;
          youtube_url?: string | null;
        };
        Update: {
          contact_email?: string | null;
          contact_phone?: string | null;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          district?: string | null;
          facebook_url?: string | null;
          faq?: Json;
          founded_year?: number | null;
          id?: string;
          instagram_url?: string | null;
          intro_video_url?: string | null;
          languages?: string | null;
          linkedin_url?: string | null;
          logo_url?: string | null;
          name?: string;
          plan?: Database["public"]["Enums"]["org_plan"];
          rednote_url?: string | null;
          slug?: string;
          status?: Database["public"]["Enums"]["org_status"];
          tagline?: string | null;
          updated_at?: string;
          website_url?: string | null;
          whatsapp_number?: string | null;
          x_url?: string | null;
          authority_ack_at?: string | null;
          br_number?: string | null;
          br_reviewed_at?: string | null;
          br_reviewed_by?: string | null;
          charity_identifier?: string | null;
          edb_identifier?: string | null;
          legal_entity_name?: string | null;
          org_type?: string | null;
          rep_name?: string | null;
          rep_role?: string | null;
          trading_name?: string | null;
          youtube_url?: string | null;
        };
        Relationships: [];
      };
      engagement_summaries: {
        Row: {
          case_id: string;
          created_at: string;
          customer_confirmed_at: string | null;
          id: string;
          payload: Json;
          tutor_confirmed_at: string | null;
          updated_at: string;
          version: number;
        };
        Insert: {
          case_id: string;
          created_at?: string;
          customer_confirmed_at?: string | null;
          id?: string;
          payload: Json;
          tutor_confirmed_at?: string | null;
          updated_at?: string;
          version?: number;
        };
        Update: {
          case_id?: string;
          created_at?: string;
          customer_confirmed_at?: string | null;
          id?: string;
          payload?: Json;
          tutor_confirmed_at?: string | null;
          updated_at?: string;
          version?: number;
        };
        Relationships: [];
      };
      engagement_change_reports: {
        Row: {
          case_id: string;
          created_at: string;
          description: string;
          engagement_id: string | null;
          id: string;
          reported_by_role: string;
          reported_by_user: string | null;
          resolved_at: string | null;
          resolution_note: string | null;
        };
        Insert: {
          case_id: string;
          created_at?: string;
          description: string;
          engagement_id?: string | null;
          id?: string;
          reported_by_role: string;
          reported_by_user?: string | null;
          resolved_at?: string | null;
          resolution_note?: string | null;
        };
        Update: {
          case_id?: string;
          created_at?: string;
          description?: string;
          engagement_id?: string | null;
          id?: string;
          reported_by_role?: string;
          reported_by_user?: string | null;
          resolved_at?: string | null;
          resolution_note?: string | null;
        };
        Relationships: [];
      };
      business_analytics_events: {
        Row: {
          course_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          organization_id: string;
          session_id: string;
        };
        Insert: {
          course_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          organization_id: string;
          session_id?: string;
        };
        Update: {
          course_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          organization_id?: string;
          session_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_analytics_events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_analytics_events_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          last_automated_digest_sent_at: string | null;
          marketing_email_opt_in: boolean;
          account_status: string;
          account_status_at: string | null;
          account_status_reason: string | null;
          active_role: string | null;
          avatar_url: string | null;
          community_commitment_at: string | null;
          community_commitment_version: string | null;
          created_at: string;
          display_name: string | null;
          handle: string | null;
          email: string | null;
          google_sub: string | null;
          id: string;
          locale: string;
          notification_preferences: Json;
          onboarding_completed_at: string | null;
          date_of_birth: string | null;
          show_birthday_public: boolean;
          parent_guardian_contact: string | null;
          parental_awareness_confirmed_at: string | null;
          phone: string | null;
          theme_preference: string;
          tos_accepted_at: string | null;
          tos_version: string | null;
          updated_at: string;
        };
        Insert: {
          last_automated_digest_sent_at?: string | null;
          marketing_email_opt_in?: boolean;
          account_status?: string;
          account_status_at?: string | null;
          account_status_reason?: string | null;
          active_role?: string | null;
          avatar_url?: string | null;
          community_commitment_at?: string | null;
          community_commitment_version?: string | null;
          created_at?: string;
          display_name?: string | null;
          handle?: string | null;
          email?: string | null;
          google_sub?: string | null;
          id: string;
          locale?: string;
          notification_preferences?: Json;
          onboarding_completed_at?: string | null;
          date_of_birth?: string | null;
          show_birthday_public?: boolean;
          parent_guardian_contact?: string | null;
          parental_awareness_confirmed_at?: string | null;
          phone?: string | null;
          theme_preference?: string;
          tos_accepted_at?: string | null;
          tos_version?: string | null;
          updated_at?: string;
        };
        Update: {
          last_automated_digest_sent_at?: string | null;
          marketing_email_opt_in?: boolean;
          account_status?: string;
          account_status_at?: string | null;
          account_status_reason?: string | null;
          active_role?: string | null;
          avatar_url?: string | null;
          community_commitment_at?: string | null;
          community_commitment_version?: string | null;
          created_at?: string;
          display_name?: string | null;
          handle?: string | null;
          email?: string | null;
          google_sub?: string | null;
          id?: string;
          locale?: string;
          notification_preferences?: Json;
          onboarding_completed_at?: string | null;
          date_of_birth?: string | null;
          show_birthday_public?: boolean;
          parent_guardian_contact?: string | null;
          parental_awareness_confirmed_at?: string | null;
          phone?: string | null;
          theme_preference?: string;
          tos_accepted_at?: string | null;
          tos_version?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      referral_bounties: {
        Row: {
          amount_cents: number;
          created_at: string;
          id: string;
          paid_at: string | null;
          ready_at: string | null;
          referring_tutor_id: string;
          referred_tutor_id: string;
          source_case_id: string | null;
          status: Database["public"]["Enums"]["referral_bounty_status"];
          updated_at: string;
        };
        Insert: {
          amount_cents: number;
          created_at?: string;
          id?: string;
          paid_at?: string | null;
          ready_at?: string | null;
          referring_tutor_id: string;
          referred_tutor_id: string;
          source_case_id?: string | null;
          status?: Database["public"]["Enums"]["referral_bounty_status"];
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          id?: string;
          paid_at?: string | null;
          ready_at?: string | null;
          referring_tutor_id?: string;
          referred_tutor_id?: string;
          source_case_id?: string | null;
          status?: Database["public"]["Enums"]["referral_bounty_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "referral_bounties_referred_tutor_id_fkey";
            columns: ["referred_tutor_id"];
            isOneToOne: true;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_bounties_referring_tutor_id_fkey";
            columns: ["referring_tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "referral_bounties_source_case_id_fkey";
            columns: ["source_case_id"];
            isOneToOne: false;
            referencedRelation: "tutoring_cases";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_cases: {
        Row: {
          case_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          case_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          case_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_cases_case_id_fkey";
            columns: ["case_id"];
            isOneToOne: false;
            referencedRelation: "tutoring_cases";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_courses: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_courses_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      service_feedback: {
        Row: {
          id: string;
          role: string;
          speed_rating: number;
          smoothness_rating: number;
          service_rating: number;
          top_concern: string;
          additional_comments: string | null;
          user_id: string | null;
          locale: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          role: string;
          speed_rating: number;
          smoothness_rating: number;
          service_rating: number;
          top_concern: string;
          additional_comments?: string | null;
          user_id?: string | null;
          locale?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          role?: string;
          speed_rating?: number;
          smoothness_rating?: number;
          service_rating?: number;
          top_concern?: string;
          additional_comments?: string | null;
          user_id?: string | null;
          locale?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      saved_tutors: {
        Row: {
          created_at: string;
          id: string;
          tutor_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          tutor_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          tutor_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_tutors_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_applications: {
        Row: {
          attachment_files: Json;
          created_at: string;
          data: Json;
          id: string;
          linked_tutor_id: string | null;
          purge_after: string | null;
          referred_by: string | null;
          rejected_at: string | null;
          status: Database["public"]["Enums"]["tutor_application_status"];
          updated_at: string;
        };
        Insert: {
          attachment_files?: Json;
          created_at?: string;
          data: Json;
          id?: string;
          linked_tutor_id?: string | null;
          purge_after?: string | null;
          referred_by?: string | null;
          rejected_at?: string | null;
          status?: Database["public"]["Enums"]["tutor_application_status"];
          updated_at?: string;
        };
        Update: {
          attachment_files?: Json;
          created_at?: string;
          data?: Json;
          id?: string;
          linked_tutor_id?: string | null;
          purge_after?: string | null;
          referred_by?: string | null;
          rejected_at?: string | null;
          status?: Database["public"]["Enums"]["tutor_application_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_applications_referred_by_fkey";
            columns: ["referred_by"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_claim_requests: {
        Row: {
          created_at: string;
          email: string | null;
          id: string;
          note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          tutor_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          email?: string | null;
          id?: string;
          note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          tutor_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          id?: string;
          note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          tutor_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_claim_requests_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tutor_claim_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_grades: {
        Row: {
          created_at: string;
          file_path: string | null;
          id: string;
          label: string;
          reviewed_at: string | null;
          staff_reason: string | null;
          status: Database["public"]["Enums"]["tutor_grade_status"];
          tutor_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          file_path?: string | null;
          id?: string;
          label: string;
          reviewed_at?: string | null;
          staff_reason?: string | null;
          status?: Database["public"]["Enums"]["tutor_grade_status"];
          tutor_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          file_path?: string | null;
          id?: string;
          label?: string;
          reviewed_at?: string | null;
          staff_reason?: string | null;
          status?: Database["public"]["Enums"]["tutor_grade_status"];
          tutor_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_grades_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_notices: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          payload: Json;
          read_at: string | null;
          tutor_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          payload?: Json;
          read_at?: string | null;
          tutor_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          payload?: Json;
          read_at?: string | null;
          tutor_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_notices_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
        ];
      };
      tutor_reviews: {
        Row: {
          created_at: string;
          id: string;
          is_published: boolean;
          is_verified: boolean;
          public_review: string | null;
          rating: number;
          reviewer_display_name: string;
          student_grade_school: string | null;
          tutor_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_published?: boolean;
          is_verified?: boolean;
          public_review?: string | null;
          rating: number;
          reviewer_display_name: string;
          student_grade_school?: string | null;
          tutor_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_published?: boolean;
          is_verified?: boolean;
          public_review?: string | null;
          rating?: number;
          reviewer_display_name?: string;
          student_grade_school?: string | null;
          tutor_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tutor_reviews_tutor_id_fkey";
            columns: ["tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
        ];
      };
      tutoring_cases: {
        Row: {
          prefer_scrc_tutor: boolean;
          assigned_to: string | null;
          class_format_preference: string | null;
          group_cohort_id: string | null;
          case_type: string;
          package_type: string;
          rate_unit: string;
          student_count: number;
          board_published_at: string | null;
          budget_currency: Database["public"]["Enums"]["supported_currency"];
          budget_max: number | null;
          budget_max_hkd: number | null;
          budget_min: number | null;
          budget_min_hkd: number | null;
          case_code: string;
          contact_name: string;
          contact_phone: string;
          contact_email: string | null;
          course_id: string | null;
          created_at: string;
          desk_language: string;
          description: string | null;
          district: string | null;
          exam_system: string | null;
          fee_amount_cents: number | null;
          fee_collected_at: string | null;
          id: string;
          interview_test: string | null;
          language_of_instruction: string;
          last_contacted_at: string | null;
          matched_at: string | null;
          matched_tutor_id: string | null;
          mode: Database["public"]["Enums"]["case_mode"];
          parent_id: string | null;
          preferred_gender: Database["public"]["Enums"]["case_gender_pref"];
          requester_type: string | null;
          requested_tutor_id: string | null;
          overflow_lane: string | null;
          net_rate_hkd: number | null;
          referred_by_organization_id: string | null;
          schedule_note: string | null;
          learner_nickname: string | null;
          location_estate: string | null;
          schedule_mode: string | null;
          schedule_slots: Json;
          school_type: string | null;
          sen_categories: string[];
          sen_details: string | null;
          sen_required: boolean;
          session_length_minutes: number;
          sessions_per_week: number;
          source: string;
          specific_component: string | null;
          start_timing: string | null;
          status: Database["public"]["Enums"]["case_request_status"];
          student_id: string | null;
          student_gender: string | null;
          who_for: string | null;
          student_grade_current: string | null;
          student_level: string;
          student_school: string | null;
          subjects: string[];
          support_type: string | null;
          tags: string[];
          target_pathway: string | null;
          target_school: string | null;
          title: string;
          tutor_background: string | null;
          updated_at: string;
          urgency: Database["public"]["Enums"]["case_urgency"];
          academic_tier: string | null;
          uni_field: string | null;
          uni_name: string | null;
          uni_program: string | null;
          uni_course_codes: string | null;
          compliance_note?: string | null;
          compliance_triage?: Json | null;
          pro_bono_request?: boolean | null;
          pro_bono_note?: string | null;
          organisation_id?: string | null;
          kindergarten_focus: Json;
          is_short_case: boolean;
          scheduled_lesson_count: number | null;
          short_case_fee: number | null;
          short_case_confirmed_by: string | null;
          short_case_confirmed_at: string | null;
          shortlist_pinned_tutor_id: string | null;
        };
        Insert: {
          prefer_scrc_tutor?: boolean;
          assigned_to?: string | null;
          class_format_preference?: string | null;
          group_cohort_id?: string | null;
          case_type?: string;
          package_type?: string;
          rate_unit?: string;
          student_count?: number;
          board_published_at?: string | null;
          budget_currency?: Database["public"]["Enums"]["supported_currency"];
          budget_max?: number | null;
          budget_max_hkd?: number | null;
          budget_min?: number | null;
          budget_min_hkd?: number | null;
          case_code?: string;
          contact_name: string;
          contact_phone: string;
          contact_email?: string | null;
          course_id?: string | null;
          created_at?: string;
          desk_language?: string;
          description?: string | null;
          district?: string | null;
          exam_system?: string | null;
          fee_amount_cents?: number | null;
          fee_collected_at?: string | null;
          id?: string;
          interview_test?: string | null;
          language_of_instruction?: string;
          last_contacted_at?: string | null;
          matched_at?: string | null;
          matched_tutor_id?: string | null;
          mode?: Database["public"]["Enums"]["case_mode"];
          parent_id?: string | null;
          preferred_gender?: Database["public"]["Enums"]["case_gender_pref"];
          requester_type?: string | null;
          requested_tutor_id?: string | null;
          overflow_lane?: string | null;
          net_rate_hkd?: number | null;
          referred_by_organization_id?: string | null;
          schedule_note?: string | null;
          learner_nickname?: string | null;
          location_estate?: string | null;
          schedule_mode?: string | null;
          schedule_slots?: Json;
          school_type?: string | null;
          session_length_minutes?: number;
          sessions_per_week?: number;
          source?: string;
          specific_component?: string | null;
          start_timing?: string | null;
          status?: Database["public"]["Enums"]["case_request_status"];
          student_id?: string | null;
          student_grade_current?: string | null;
          student_gender?: string | null;
          student_level: string;
          student_school?: string | null;
          sen_categories?: string[];
          sen_details?: string | null;
          sen_required?: boolean;
          subjects?: string[];
          support_type?: string | null;
          tags?: string[];
          target_pathway?: string | null;
          target_school?: string | null;
          title: string;
          tutor_background?: string | null;
          updated_at?: string;
          urgency?: Database["public"]["Enums"]["case_urgency"];
          academic_tier?: string | null;
          uni_field?: string | null;
          uni_name?: string | null;
          uni_program?: string | null;
          uni_course_codes?: string | null;
          compliance_note?: string | null;
          compliance_triage?: Json | null;
          pro_bono_request?: boolean | null;
          pro_bono_note?: string | null;
          organisation_id?: string | null;
          kindergarten_focus?: Json;
          who_for?: string | null;
          is_short_case?: boolean;
          scheduled_lesson_count?: number | null;
          short_case_fee?: number | null;
          short_case_confirmed_by?: string | null;
          short_case_confirmed_at?: string | null;
          shortlist_pinned_tutor_id?: string | null;
        };
        Update: {
          prefer_scrc_tutor?: boolean;
          assigned_to?: string | null;
          class_format_preference?: string | null;
          group_cohort_id?: string | null;
          case_type?: string;
          package_type?: string;
          rate_unit?: string;
          student_count?: number;
          student_gender?: string | null;
          who_for?: string | null;
          board_published_at?: string | null;
          budget_currency?: Database["public"]["Enums"]["supported_currency"];
          budget_max?: number | null;
          budget_max_hkd?: number | null;
          budget_min?: number | null;
          budget_min_hkd?: number | null;
          case_code?: string;
          contact_name?: string;
          contact_phone?: string;
          contact_email?: string | null;
          course_id?: string | null;
          created_at?: string;
          desk_language?: string;
          description?: string | null;
          district?: string | null;
          exam_system?: string | null;
          fee_amount_cents?: number | null;
          fee_collected_at?: string | null;
          id?: string;
          interview_test?: string | null;
          language_of_instruction?: string;
          last_contacted_at?: string | null;
          matched_at?: string | null;
          matched_tutor_id?: string | null;
          mode?: Database["public"]["Enums"]["case_mode"];
          parent_id?: string | null;
          preferred_gender?: Database["public"]["Enums"]["case_gender_pref"];
          requester_type?: string | null;
          requested_tutor_id?: string | null;
          overflow_lane?: string | null;
          net_rate_hkd?: number | null;
          referred_by_organization_id?: string | null;
          schedule_note?: string | null;
          learner_nickname?: string | null;
          location_estate?: string | null;
          schedule_mode?: string | null;
          schedule_slots?: Json;
          school_type?: string | null;
          sen_categories?: string[];
          sen_details?: string | null;
          sen_required?: boolean;
          session_length_minutes?: number;
          sessions_per_week?: number;
          source?: string;
          specific_component?: string | null;
          start_timing?: string | null;
          status?: Database["public"]["Enums"]["case_request_status"];
          student_id?: string | null;
          student_grade_current?: string | null;
          student_level?: string;
          student_school?: string | null;
          subjects?: string[];
          support_type?: string | null;
          tags?: string[];
          target_pathway?: string | null;
          target_school?: string | null;
          title?: string;
          tutor_background?: string | null;
          updated_at?: string;
          urgency?: Database["public"]["Enums"]["case_urgency"];
          academic_tier?: string | null;
          uni_field?: string | null;
          uni_name?: string | null;
          uni_program?: string | null;
          uni_course_codes?: string | null;
          compliance_note?: string | null;
          compliance_triage?: Json | null;
          pro_bono_request?: boolean | null;
          pro_bono_note?: string | null;
          organisation_id?: string | null;
          kindergarten_focus?: Json | null;
          is_short_case?: boolean;
          scheduled_lesson_count?: number | null;
          short_case_fee?: number | null;
          short_case_confirmed_by?: string | null;
          short_case_confirmed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tutoring_cases_assigned_to_fkey";
            columns: ["assigned_to"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tutoring_cases_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tutoring_cases_matched_tutor_id_fkey";
            columns: ["matched_tutor_id"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tutoring_cases_group_cohort_id_fkey";
            columns: ["group_cohort_id"];
            isOneToOne: false;
            referencedRelation: "group_cohorts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tutoring_cases_organisation_id_fkey";
            columns: ["organisation_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      tutors: {
        Row: {
          scrc_ready: boolean;
          achievements: Json;
          academic_headline: string | null;
          custom_headline_en: string | null;
          custom_headline_zh: string | null;
          badge: string | null;
          card_hidden_by_ban: boolean;
          owner_account_status: string;
          created_at: string;
          created_by: string | null;
          currency: Database["public"]["Enums"]["supported_currency"];
          display_name: string;
          district: string | null;
          experience_years: number | null;
          exam_results: Json;
          gender: string | null;
          headline: string | null;
          card_highlights: string[];
          claimed_at: string | null;
          hourly_rate: number;
          ia_ee_tok_notes: string | null;
          ia_ee_tok_support: string[];
          inperson_rate: number | null;
          online_rate: number | null;
          rate_note: string | null;
          rate_rows: Json;
          travel_note: string | null;
          id: string;
          is_published: boolean;
          languages: string[];
          lesson_mode: Database["public"]["Enums"]["case_mode"];
          max_hourly_rate_hkd: number | null;
          min_hourly_rate_hkd: number | null;
          photo_url: string | null;
          pricing_tiers: Json;
          qualifications_summary: string | null;
          self_introduction: string | null;
          referral_code: string | null;
          referred_by: string | null;
          secondary_school: string | null;
          sen_categories: string[];
          sen_enabled: boolean;
          sen_experience: string | null;
          start_immediately: boolean;
          earliest_start_date: string | null;
          stations: string[];
          subjects: string[];
          target_students: string[];
          tutor_code: string;
          tutor_status: string | null;
          has_postgrad: boolean;
          undergrad_university: string | null;
          undergrad_degree: string | null;
          undergrad_graduation_year: string | null;
          postgrad_university: string | null;
          postgrad_degree: string | null;
          updated_at: string;
          user_id: string | null;
          remaining_student_slots: number;
          is_accepting_students: boolean;
          preferred_time_windows: string[];
          availability_grid: Json;
          availability_grid_hourly: Json;
          availability_grid_hourly_reviewed_at: string | null;
          deletion_requested_at: string | null;
          portfolio_images: string[];
          approved_grade_labels: string[];
          university_year_of_study: string | null;
          university_gpa: number | null;
          university_courses: Json;
          course_specific_grades: Json;
        };
        Insert: {
          scrc_ready?: boolean;
          achievements?: Json;
          academic_headline?: string | null;
          custom_headline_en?: string | null;
          custom_headline_zh?: string | null;
          badge?: string | null;
          card_hidden_by_ban?: boolean;
          owner_account_status?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: Database["public"]["Enums"]["supported_currency"];
          display_name: string;
          inperson_rate?: number | null;
          online_rate?: number | null;
          rate_note?: string | null;
          rate_rows?: Json;
          travel_note?: string | null;
          district?: string | null;
          experience_years?: number | null;
          exam_results?: Json;
          gender?: string | null;
          headline?: string | null;
          card_highlights?: string[];
          claimed_at?: string | null;
          hourly_rate?: number;
          ia_ee_tok_notes?: string | null;
          ia_ee_tok_support?: string[];
          id?: string;
          is_published?: boolean;
          languages?: string[];
          lesson_mode?: Database["public"]["Enums"]["case_mode"];
          max_hourly_rate_hkd?: number | null;
          min_hourly_rate_hkd?: number | null;
          photo_url?: string | null;
          pricing_tiers?: Json;
          qualifications_summary?: string | null;
          self_introduction?: string | null;
          referral_code?: string | null;
          referred_by?: string | null;
          secondary_school?: string | null;
          sen_categories?: string[];
          sen_enabled?: boolean;
          sen_experience?: string | null;
          start_immediately?: boolean;
          earliest_start_date?: string | null;
          stations?: string[];
          subjects?: string[];
          target_students?: string[];
          tutor_code: string;
          tutor_status?: string | null;
          has_postgrad?: boolean;
          undergrad_university?: string | null;
          undergrad_degree?: string | null;
          undergrad_graduation_year?: string | null;
          postgrad_university?: string | null;
          postgrad_degree?: string | null;
          updated_at?: string;
          user_id?: string | null;
          availability_grid?: Json;
          availability_grid_hourly?: Json;
          availability_grid_hourly_reviewed_at?: string | null;
          deletion_requested_at?: string | null;
          portfolio_images?: string[];
          approved_grade_labels?: string[];
          university_year_of_study?: string | null;
          university_gpa?: number | null;
          university_courses?: Json;
          course_specific_grades?: Json;
        };
        Update: {
          scrc_ready?: boolean;
          achievements?: Json;
          academic_headline?: string | null;
          custom_headline_en?: string | null;
          custom_headline_zh?: string | null;
          badge?: string | null;
          card_hidden_by_ban?: boolean;
          owner_account_status?: string;
          created_at?: string;
          created_by?: string | null;
          currency?: Database["public"]["Enums"]["supported_currency"];
          display_name?: string;
          inperson_rate?: number | null;
          online_rate?: number | null;
          rate_note?: string | null;
          rate_rows?: Json;
          travel_note?: string | null;
          district?: string | null;
          experience_years?: number | null;
          exam_results?: Json;
          gender?: string | null;
          headline?: string | null;
          card_highlights?: string[];
          claimed_at?: string | null;
          hourly_rate?: number;
          ia_ee_tok_notes?: string | null;
          ia_ee_tok_support?: string[];
          id?: string;
          is_published?: boolean;
          languages?: string[];
          lesson_mode?: Database["public"]["Enums"]["case_mode"];
          max_hourly_rate_hkd?: number | null;
          min_hourly_rate_hkd?: number | null;
          photo_url?: string | null;
          pricing_tiers?: Json;
          qualifications_summary?: string | null;
          self_introduction?: string | null;
          referral_code?: string | null;
          referred_by?: string | null;
          secondary_school?: string | null;
          sen_categories?: string[];
          sen_enabled?: boolean;
          sen_experience?: string | null;
          start_immediately?: boolean;
          earliest_start_date?: string | null;
          stations?: string[];
          subjects?: string[];
          target_students?: string[];
          tutor_code?: string;
          tutor_status?: string | null;
          has_postgrad?: boolean;
          undergrad_university?: string | null;
          undergrad_degree?: string | null;
          undergrad_graduation_year?: string | null;
          postgrad_university?: string | null;
          postgrad_degree?: string | null;
          updated_at?: string;
          user_id?: string | null;
          remaining_student_slots?: number;
          is_accepting_students?: boolean;
          preferred_time_windows?: string[];
          availability_grid?: Json;
          availability_grid_hourly?: Json;
          availability_grid_hourly_reviewed_at?: string | null;
          deletion_requested_at?: string | null;
          portfolio_images?: string[];
          approved_grade_labels?: string[];
          university_year_of_study?: string | null;
          university_gpa?: number | null;
          university_courses?: Json | null;
          course_specific_grades?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "tutors_referred_by_fkey";
            columns: ["referred_by"];
            isOneToOne: false;
            referencedRelation: "tutors";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tutors_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      // Issue #650 Safety lite (hand-added after migration 20261104120000):
      // ONE optional trusted contact per parent; SELECT-only for clients.
      trusted_contacts: {
        Row: {
          created_at: string;
          display_name: string;
          id: string;
          parent_id: string;
          phone: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          display_name: string;
          id?: string;
          parent_id: string;
          phone: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          id?: string;
          parent_id?: string;
          phone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      // Issue #650: per-case first-visit share lifecycle (prompt seen /
      // dismissed / shared); SELECT-only for clients.
      case_safety_shares: {
        Row: {
          case_id: string;
          created_at: string;
          dismissed_at: string | null;
          parent_id: string;
          prompt_seen_at: string | null;
          shared_at: string | null;
          updated_at: string;
        };
        Insert: {
          case_id: string;
          created_at?: string;
          dismissed_at?: string | null;
          parent_id: string;
          prompt_seen_at?: string | null;
          shared_at?: string | null;
          updated_at?: string;
        };
        Update: {
          case_id?: string;
          created_at?: string;
          dismissed_at?: string | null;
          parent_id?: string;
          prompt_seen_at?: string | null;
          shared_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_org_memberships: { Args: never; Returns: number };
      confirm_my_availability_fresh: { Args: never; Returns: undefined };
      confirm_my_availability_hourly_reviewed: { Args: never; Returns: undefined };
      get_trending_tutors: {
        Args: { p_candidate_limit?: number };
        Returns: {
          tutor_id: string;
          base_score: number;
          inquiries_7d: number;
          views_30d: number;
          requests_30d: number;
          saves_total: number;
          saves_30d: number;
        }[];
      };
      get_tutor_engagement: {
        Args: { p_tutor_ids: string[] };
        Returns: {
          tutor_id: string;
          inquiries_7d: number;
          views_30d: number;
          requests_30d: number;
          saves_total: number;
          saves_30d: number;
        }[];
      };
      get_tutor_public_stats: {
        Args: { p_tutor_ids: string[] };
        Returns: {
          tutor_id: string;
          active_cases: number;
          engagement_count: number;
          requests_14d: number;
          saves_14d: number;
        }[];
      };
      record_tutor_engagement: {
        Args: { p_tutor_id: string; p_event_type: string; p_viewer_key: string };
        Returns: undefined;
      };
      record_site_funnel_event: {
        Args: { p_event_type: string; p_viewer_key: string; p_locale: string; p_viewport: string };
        Returns: undefined;
      };
      admin_site_funnel: {
        Args: {
          p_from: string;
          p_to: string;
          p_locale?: string | null;
          p_viewport?: string | null;
        };
        Returns: { event_type: string; events: number; viewers: number }[];
      };
      admin_case_funnel: {
        Args: { p_from: string; p_to: string };
        Returns: { event_type: string; cases: number; ever_emitted: boolean }[];
      };
      complete_onboarding: {
        Args: { _choice: string | null; _display_name?: string | null; _handle?: string | null };
        Returns: undefined;
      };
      set_my_handle: { Args: { _handle: string }; Returns: undefined };
      confirm_tutor_claim: { Args: { p_tutor_id: string }; Returns: string };
      request_tutor_claim: { Args: { p_tutor_id: string }; Returns: string };
      split_tutor_status: {
        Args: { p_status: string };
        Returns: { split: boolean; tutor_status: string; updated: number };
      };
      publish_tutor_from_application: {
        Args: { p_application_id: string; p_card: Json };
        Returns: Json;
      };
      resolve_tutor_claim: {
        Args: { p_request_id: string; p_approve: boolean; p_note?: string | null };
        Returns: string;
      };
      find_user_id_by_email: { Args: { _email: string }; Returns: string };
      list_accounts_for_assignment: {
        Args: { _search: string };
        Returns: { id: string; email: string | null; display_name: string | null }[];
      };
      get_tutor_contact_details: {
        Args: { _tutor_id: string };
        Returns: {
          account_email: string | null;
          account_phone: string | null;
          account_display_name: string | null;
          application_name: string | null;
          application_phone: string | null;
          application_email: string | null;
          application_id: string | null;
          application_status: string | null;
          application_created_at: string | null;
        }[];
      };
      list_tutor_applications_for_linking: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          label: string;
          status: string | null;
          created_at: string;
        }[];
      };
      get_my_referral_dashboard: { Args: never; Returns: Json };
      update_my_availability: {
        Args: { _start_immediately: boolean; _earliest_start_date?: string | null };
        Returns: undefined;
      };
      update_my_capacity: {
        Args: {
          _remaining_student_slots: number;
          _is_accepting_students: boolean;
          _preferred_time_windows: string[];
        };
        Returns: undefined;
      };
      update_my_availability_grid: {
        Args: { _grid: Json };
        Returns: undefined;
      };
      update_my_availability_grid_hourly: {
        Args: { _grid: Json };
        Returns: undefined;
      };
      get_org_role: {
        Args: { _org_id: string; _user_id?: string };
        Returns: Database["public"]["Enums"]["org_member_role"];
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_org_admin: { Args: { _org_id: string }; Returns: boolean };
      is_org_owner: { Args: { _org_id: string }; Returns: boolean };
      is_platform_admin: { Args: never; Returns: boolean };
      get_similar_tutors: {
        Args: { seed_tutor_id: string; active_filters?: Json; limit_count?: number };
        Returns: { id: string; match_reason_key: string }[];
      };
      match_tutors_for_case: {
        Args: { _case_id: string; _limit?: number };
        Returns: {
          badge: string;
          display_name: string;
          district: string;
          experience_years: number;
          factor_background: number;
          factor_desk_track: number;
          factor_district: number;
          factor_experience: number;
          factor_gender: number;
          factor_language: number;
          factor_mode: number;
          factor_paid_fee: number;
          factor_rate: number;
          factor_subject: number;
          gender: string;
          headline: string;
          hourly_rate: number;
          id: string;
          languages: string[];
          photo_url: string;
          score: number;
          subjects: string[];
          tutor_code: string;
          why: string[] | null;
        }[];
      };
      org_is_active: { Args: { _org_id: string }; Returns: boolean };
      switch_role: {
        Args: { _role: Database["public"]["Enums"]["app_role"] };
        Returns: undefined;
      };
      tutor_card_highlights_valid: {
        Args: { highlight_values: string[] };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: "super_admin" | "admin" | "staff" | "tutor" | "parent";
      case_gender_pref: "any" | "male" | "female";
      case_mode: "online" | "in_person" | "either";
      case_request_status:
        | "new"
        | "contacted"
        | "compliance_hold"
        | "matched"
        | "failed_trial_pivot"
        | "released"
        | "closed"
        | "rejected";
      case_urgency: "low" | "normal" | "high";
      org_member_role: "owner" | "admin";
      org_member_status: "pending" | "active" | "revoked";
      org_plan: "business" | "enterprise";
      org_status: "pending" | "active" | "suspended";
      referral_bounty_status: "pending" | "ready_for_payout" | "paid";
      supported_currency: "AUD" | "CAD" | "CNY" | "EUR" | "GBP" | "HKD" | "SGD" | "USD";
      tutor_application_status: "pending" | "accepted" | "rejected";
      tutor_grade_status: "none" | "pending" | "approved" | "rejected";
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
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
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
      app_role: ["super_admin", "admin", "staff", "tutor", "parent"],
      case_gender_pref: ["any", "male", "female"],
      case_mode: ["online", "in_person", "either"],
      case_request_status: [
        "new",
        "contacted",
        "compliance_hold",
        "matched",
        "failed_trial_pivot",
        "released",
        "closed",
        "rejected",
      ],
      case_urgency: ["low", "normal", "high"],
      org_member_role: ["owner", "admin"],
      org_member_status: ["pending", "active", "revoked"],
      org_plan: ["business", "enterprise"],
      org_status: ["pending", "active", "suspended"],
      referral_bounty_status: ["pending", "ready_for_payout", "paid"],
      supported_currency: ["AUD", "CAD", "CNY", "EUR", "GBP", "HKD", "SGD", "USD"],
      tutor_application_status: ["pending", "accepted", "rejected"],
      tutor_grade_status: ["none", "pending", "approved", "rejected"],
    },
  },
} as const;
