export type Json =
    | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[]

// Column names were checked against the deployed API during the audit.
// Optional posts.tags/featured describe the reviewed, unapplied metadata migration.
export type Database = {
    // Allows to automatically instantiate createClient with right options
    // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
    __InternalSupabase: {
        PostgrestVersion: "14.18"
    }
    public: {
        Tables: {
            contact_messages: {
                Row: {
                    budget: string | null
                    company: string | null
                    created_at: string
                    email: string
                    id: string
                    message: string
                    name: string
                    notification_failure_code: string | null
                    notification_provider_id: string | null
                    notification_status: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed" | null
                    project_type: string | null
                    status: string
                    timeline: string | null
                }
                Insert: {
                    budget?: string | null
                    company?: string | null
                    created_at?: string
                    email: string
                    id?: string
                    message: string
                    name: string
                    notification_failure_code?: string | null
                    notification_provider_id?: string | null
                    notification_status?: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed" | null
                    project_type?: string | null
                    status?: string
                    timeline?: string | null
                }
                Update: {
                    budget?: string | null
                    company?: string | null
                    created_at?: string
                    email?: string
                    id?: string
                    message?: string
                    name?: string
                    notification_failure_code?: string | null
                    notification_provider_id?: string | null
                    notification_status?: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed" | null
                    project_type?: string | null
                    status?: string
                    timeline?: string | null
                }
                Relationships: []
            }
            contact_message_replies: {
                Row: {
                    accepted_at: string | null
                    body: string
                    contact_message_id: string
                    created_at: string
                    failure_code: string | null
                    id: string
                    idempotency_key: string
                    provider_message_id: string | null
                    provider_message_header_id: string | null
                    recipient: string
                    sent_by: string
                    status: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed"
                    subject: string
                }
                Insert: {
                    accepted_at?: string | null
                    body: string
                    contact_message_id: string
                    created_at?: string
                    failure_code?: string | null
                    id?: string
                    idempotency_key: string
                    provider_message_id?: string | null
                    provider_message_header_id?: string | null
                    recipient: string
                    sent_by: string
                    status?: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed"
                    subject: string
                }
                Update: {
                    accepted_at?: string | null
                    body?: string
                    contact_message_id?: string
                    created_at?: string
                    failure_code?: string | null
                    id?: string
                    idempotency_key?: string
                    provider_message_id?: string | null
                    provider_message_header_id?: string | null
                    recipient?: string
                    sent_by?: string
                    status?: "pending" | "accepted" | "delayed" | "delivered" | "bounced" | "complained" | "failed" | "suppressed"
                    subject?: string
                }
                Relationships: [
                    {
                        foreignKeyName: "contact_message_replies_contact_message_id_fkey"
                        columns: ["contact_message_id"]
                        isOneToOne: false
                        referencedRelation: "contact_messages"
                        referencedColumns: ["id"]
                    },
                ]
            }
            analytics_events: {
                Row: {
                    created_at: string
                    content_slug: string | null
                    content_type: "project" | "article" | null
                    event_type: "page_view" | "outbound_click" | "contact_submit"
                    id: string
                    path: string
                    referrer_domain: string | null
                    session_id: string
                    target_type: "github" | "live" | "external" | null
                    visitor_id: string
                }
                Insert: {
                    created_at?: string
                    content_slug?: string | null
                    content_type?: "project" | "article" | null
                    event_type?: "page_view" | "outbound_click" | "contact_submit"
                    id?: string
                    path: string
                    referrer_domain?: string | null
                    session_id: string
                    target_type?: "github" | "live" | "external" | null
                    visitor_id: string
                }
                Update: {
                    created_at?: string
                    content_slug?: string | null
                    content_type?: "project" | "article" | null
                    event_type?: "page_view" | "outbound_click" | "contact_submit"
                    id?: string
                    path?: string
                    referrer_domain?: string | null
                    session_id?: string
                    target_type?: "github" | "live" | "external" | null
                    visitor_id?: string
                }
                Relationships: []
            }
            contact_message_inbound_replies: {
                Row: {
                    body: string
                    contact_message_id: string
                    created_at: string
                    from_email: string
                    id: string
                    provider_email_id: string
                    received_at: string
                    subject: string
                }
                Insert: {
                    body: string
                    contact_message_id: string
                    created_at?: string
                    from_email: string
                    id?: string
                    provider_email_id: string
                    received_at: string
                    subject: string
                }
                Update: {
                    body?: string
                    contact_message_id?: string
                    created_at?: string
                    from_email?: string
                    id?: string
                    provider_email_id?: string
                    received_at?: string
                    subject?: string
                }
                Relationships: [
                    {
                        foreignKeyName: "contact_message_inbound_replies_contact_message_id_fkey"
                        columns: ["contact_message_id"]
                        isOneToOne: false
                        referencedRelation: "contact_messages"
                        referencedColumns: ["id"]
                    },
                ]
            }
            resend_webhook_events: {
                Row: { event_type: string; processed_at: string; provider_email_id: string | null; svix_id: string }
                Insert: { event_type: string; processed_at?: string; provider_email_id?: string | null; svix_id: string }
                Update: { event_type?: string; processed_at?: string; provider_email_id?: string | null; svix_id?: string }
                Relationships: []
            }
            experiences: {
                Row: {
                    achievements: string[]
                    company: string
                    created_at: string
                    description: string | null
                    end_label: string | null
                    id: string
                    kind: string
                    location: string | null
                    role: string
                    sort_order: number
                    start_label: string | null
                    is_published: boolean
                }
                Insert: {
                    achievements?: string[]
                    company: string
                    created_at?: string
                    description?: string | null
                    end_label?: string | null
                    id?: string
                    kind?: string
                    location?: string | null
                    role: string
                    sort_order?: number
                    start_label?: string | null
                    is_published?: boolean
                }
                Update: {
                    achievements?: string[]
                    company?: string
                    created_at?: string
                    description?: string | null
                    end_label?: string | null
                    id?: string
                    kind?: string
                    location?: string | null
                    role?: string
                    sort_order?: number
                    start_label?: string | null
                    is_published?: boolean
                }
                Relationships: []
            }
            posts: {
                Row: {
                    body: string | null
                    category: string | null
                    created_at: string
                    excerpt: string | null
                    featured?: boolean
                    published_at: string | null
                    read_time: string | null
                    seo_description: string | null
                    seo_title: string | null
                    slug: string
                    status: string
                    tags?: string[]
                    title: string
                    updated_at: string
                }
                Insert: {
                    body?: string | null
                    category?: string | null
                    created_at?: string
                    excerpt?: string | null
                    featured?: boolean
                    published_at?: string | null
                    read_time?: string | null
                    seo_description?: string | null
                    seo_title?: string | null
                    slug: string
                    status?: string
                    tags?: string[]
                    title: string
                    updated_at?: string
                }
                Update: {
                    body?: string | null
                    category?: string | null
                    created_at?: string
                    excerpt?: string | null
                    featured?: boolean
                    published_at?: string | null
                    read_time?: string | null
                    seo_description?: string | null
                    seo_title?: string | null
                    slug?: string
                    status?: string
                    tags?: string[]
                    title?: string
                    updated_at?: string
                }
                Relationships: []
            }
            projects: {
                Row: {
                    created_at: string;
                    current_build: boolean;
                    data: Json;
                    featured: boolean;
                    featured_order: number;
                    kind: string;
                    slug: string;
                    sort_order: number;
                    state: string;
                    title: string;
                    updated_at: string;
                };
                Insert: {
                    created_at?: string;
                    current_build?: boolean;
                    data?: Json;
                    featured?: boolean;
                    featured_order?: number;
                    kind?: string;
                    slug: string;
                    sort_order?: number;
                    state?: string;
                    title: string;
                    updated_at?: string;
                };
                Update: {
                    created_at?: string;
                    current_build?: boolean;
                    data?: Json;
                    featured?: boolean;
                    featured_order?: number;
                    kind?: string;
                    slug?: string;
                    sort_order?: number;
                    state?: string;
                    title?: string;
                    updated_at?: string;
                };
                Relationships: []
            }
            site_settings: {
                Row: {
                    created_at: string
                    data: Json
                    key: string
                    updated_at: string
                }
                Insert: {
                    created_at?: string
                    data?: Json
                    key: string
                    updated_at?: string
                }
                Update: {
                    created_at?: string
                    data?: Json
                    key?: string
                    updated_at?: string
                }
                Relationships: []
            }
            skills: {
                Row: {
                    category: string
                    created_at: string
                    evidence: string
                    id: string
                    level: string
                    name: string
                    sort_order: number
                    is_published: boolean
                }
                Insert: {
                    category: string
                    created_at?: string
                    evidence?: string
                    id?: string
                    level: string
                    name: string
                    sort_order?: number
                    is_published?: boolean
                }
                Update: {
                    category?: string
                    created_at?: string
                    evidence?: string
                    id?: string
                    level?: string
                    name?: string
                    sort_order?: number
                    is_published?: boolean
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
        }
        Views: {
            [_ in never]: never
        }
        Functions: {
            has_role: {
                Args: {
                    _role: Database["public"]["Enums"]["app_role"]
                    _user_id: string
                }
                Returns: boolean
            }
        }
        Enums: {
            app_role: "admin" | "user"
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
            app_role: ["admin", "user"],
        },
    },
} as const
