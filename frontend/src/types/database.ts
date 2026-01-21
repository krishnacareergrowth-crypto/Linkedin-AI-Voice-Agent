// Database types for AI Voice Sales Agent

export interface Lead {
  id: string;
  name: string;
  company: string | null;
  phone: string;
  email: string | null;
  linkedin_url: string | null;
  linkedin_data: LinkedInData | null;
  status: 'new' | 'contacted' | 'qualified' | 'not_interested' | 'booked';
  score: number;
  notes: string | null;
  enrichment_status: 'pending' | 'enriching' | 'enriched' | 'failed';
  last_contact: string | null;
  created_at: string;
  updated_at: string;
}

export interface LinkedInData {
  fullName?: string;
  headline?: string;
  about?: string;
  companyName?: string;
  addressWithCountry?: string;
  currentJobDuration?: string;
  experience?: Array<{
    title?: string;
    companyName?: string;
    subtitle?: string;
    caption?: string;
    description?: string;
    duration?: string;
  }>;
  education?: Array<{
    title?: string;
    schoolName?: string;
    subtitle?: string;
    degree?: string;
  }>;
  skills?: string[];
  interests?: Array<{
    section_name?: string;
    items?: Array<{ titleV2?: string }>;
  }>;
}

export interface Campaign {
  id: string;
  name: string;
  pitch: string;
  qualifying_questions: string | null;
  status: 'draft' | 'active' | 'paused' | 'completed';
  total_leads: number;
  calls_made: number;
  meetings_booked: number;
  max_calls_per_day: number;
  scheduled_start: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignLead {
  id: string;
  campaign_id: string;
  lead_id: string;
  call_status: 'pending' | 'called' | 'completed';
  created_at: string;
  leads?: Lead;
}

export interface CallLog {
  id: string;
  lead_id: string | null;
  campaign_id: string | null;
  phone_number: string;
  twilio_call_sid: string | null;
  elevenlabs_conversation_id: string | null;
  status: 'initiated' | 'in_progress' | 'completed' | 'failed';
  outcome: 'qualified' | 'not_interested' | 'booked' | null;
  duration_seconds: number | null;
  transcript: string | null;
  ai_summary: string | null;
  lead_score: number | null;
  meeting_booked: boolean;
  recording_url: string | null;
  started_at: string;
  ended_at: string | null;
  created_at: string;
  // Joined data
  leads?: Lead;
  campaigns?: Campaign;
}

export interface AIConfig {
  id: string;
  company_name: string;
  agent_name: string;
  default_pitch: string;
  qualifying_criteria: string;
  elevenlabs_agent_id: string | null;
  elevenlabs_voice_id: string | null;
  conversation_style: string;
  instructions: string;
  call_recording_enabled: boolean;
  first_message: string;
  created_at: string;
  updated_at: string;
}

// API Response types
export interface MakeCallResponse {
  success: boolean;
  callSid?: string;
  callLogId?: string;
  status?: string;
  to?: string;
  from?: string;
  error?: string;
}

export interface EnrichLeadResponse {
  success: boolean;
  leadId?: string;
  enrichedData?: {
    name?: string;
    headline?: string;
    company?: string;
    location?: string;
    about?: string;
    experienceCount?: number;
    educationCount?: number;
  };
  error?: string;
}

export interface StartCampaignResponse {
  success: boolean;
  campaignId?: string;
  callsInitiated?: number;
  callsFailed?: number;
  callsSkipped?: number;
  results?: Array<{
    leadId: string;
    leadName: string;
    phone: string;
    status: string;
    error?: string;
  }>;
  error?: string;
  message?: string;
}

// Dashboard metrics
export interface DashboardMetrics {
  totalLeads: number;
  callsToday: number;
  meetingsBooked: number;
  conversionRate: number;
}

export interface CallHistoryMetrics {
  totalCalls: number;
  avgDuration: number;
  successRate: number;
  totalTalkTime: number;
}
