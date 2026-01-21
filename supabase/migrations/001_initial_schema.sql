-- =====================================================
-- AI Voice Sales Representative - Database Schema
-- =====================================================

-- Table 1: leads
-- Stores all lead/prospect information including LinkedIn enrichment data
CREATE TABLE leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  company TEXT,
  phone TEXT NOT NULL,
  email TEXT,
  linkedin_url TEXT,
  linkedin_data JSONB,
  status TEXT DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'qualified', 'not_interested', 'booked')),
  score INTEGER DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  notes TEXT,
  enrichment_status TEXT DEFAULT 'pending' CHECK (enrichment_status IN ('pending', 'enriching', 'enriched', 'failed')),
  last_contact TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Table 2: campaigns
-- Stores sales campaign configurations and metrics
CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  pitch TEXT NOT NULL,
  qualifying_questions TEXT,
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'completed')),
  total_leads INTEGER DEFAULT 0,
  calls_made INTEGER DEFAULT 0,
  meetings_booked INTEGER DEFAULT 0,
  max_calls_per_day INTEGER DEFAULT 100,
  scheduled_start TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Table 3: campaign_leads (Junction Table)
-- Links leads to campaigns for tracking call status
CREATE TABLE campaign_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  call_status TEXT DEFAULT 'pending' CHECK (call_status IN ('pending', 'called', 'completed')),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(campaign_id, lead_id)
);

-- Table 4: call_logs
-- Stores all call records with transcripts, outcomes, and metrics
CREATE TABLE call_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  phone_number TEXT NOT NULL,
  twilio_call_sid TEXT,
  elevenlabs_conversation_id TEXT,
  status TEXT DEFAULT 'initiated' CHECK (status IN ('initiated', 'in_progress', 'completed', 'failed')),
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('qualified', 'not_interested', 'booked')),
  duration_seconds INTEGER,
  transcript TEXT,
  ai_summary TEXT,
  lead_score INTEGER,
  meeting_booked BOOLEAN DEFAULT false,
  recording_url TEXT,
  started_at TIMESTAMPTZ DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Table 5: ai_config (Single Row Configuration)
-- Stores AI agent configuration and ElevenLabs settings
CREATE TABLE ai_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT DEFAULT 'Your Company',
  agent_name TEXT DEFAULT 'Alex',
  default_pitch TEXT DEFAULT 'Hi, this is Alex calling from [Company]. I wanted to reach out about...',
  qualifying_criteria TEXT DEFAULT 'Budget available, Decision maker, Timeline within 3 months',
  elevenlabs_agent_id TEXT,
  elevenlabs_voice_id TEXT,
  conversation_style TEXT DEFAULT 'professional',
  instructions TEXT DEFAULT 'You are a professional sales representative. Be helpful, friendly, and focused on understanding the prospect''s needs.',
  call_recording_enabled BOOLEAN DEFAULT true,
  first_message TEXT DEFAULT 'Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- =====================================================
-- Database Functions
-- =====================================================

-- Function: Increment calls made counter for a campaign
CREATE OR REPLACE FUNCTION increment_calls_made(p_campaign_id UUID)
RETURNS void AS $$
BEGIN
  UPDATE campaigns
  SET calls_made = calls_made + 1,
      updated_at = now()
  WHERE id = p_campaign_id;
END;
$$ LANGUAGE plpgsql;

-- Function: Increment meetings booked counter for a campaign
CREATE OR REPLACE FUNCTION increment_meetings_booked(p_campaign_id UUID)
RETURNS void AS $$
BEGIN
  UPDATE campaigns
  SET meetings_booked = meetings_booked + 1,
      updated_at = now()
  WHERE id = p_campaign_id;
END;
$$ LANGUAGE plpgsql;

-- Function: Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- Triggers
-- =====================================================

-- Trigger: Auto-update leads.updated_at
CREATE TRIGGER leads_updated_at
  BEFORE UPDATE ON leads
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- Trigger: Auto-update campaigns.updated_at
CREATE TRIGGER campaigns_updated_at
  BEFORE UPDATE ON campaigns
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- Trigger: Auto-update ai_config.updated_at
CREATE TRIGGER ai_config_updated_at
  BEFORE UPDATE ON ai_config
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- =====================================================
-- Row Level Security (RLS) - Public Access
-- =====================================================

-- Enable RLS on all tables
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_config ENABLE ROW LEVEL SECURITY;

-- Public access policies (no authentication required)
CREATE POLICY "Public access" ON leads FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON campaigns FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON campaign_leads FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON call_logs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON ai_config FOR ALL USING (true) WITH CHECK (true);

-- =====================================================
-- Indexes for Performance
-- =====================================================

-- Leads indexes
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_enrichment_status ON leads(enrichment_status);
CREATE INDEX idx_leads_phone ON leads(phone);

-- Campaigns indexes
CREATE INDEX idx_campaigns_status ON campaigns(status);

-- Campaign leads indexes
CREATE INDEX idx_campaign_leads_campaign_id ON campaign_leads(campaign_id);
CREATE INDEX idx_campaign_leads_lead_id ON campaign_leads(lead_id);
CREATE INDEX idx_campaign_leads_call_status ON campaign_leads(call_status);

-- Call logs indexes
CREATE INDEX idx_call_logs_lead_id ON call_logs(lead_id);
CREATE INDEX idx_call_logs_campaign_id ON call_logs(campaign_id);
CREATE INDEX idx_call_logs_status ON call_logs(status);
CREATE INDEX idx_call_logs_started_at ON call_logs(started_at);
CREATE INDEX idx_call_logs_twilio_call_sid ON call_logs(twilio_call_sid);

-- =====================================================
-- Insert default AI config row
-- =====================================================

INSERT INTO ai_config (
  company_name,
  agent_name,
  default_pitch,
  qualifying_criteria,
  conversation_style,
  instructions,
  first_message
) VALUES (
  'Your Company',
  'Alex',
  'I help companies like yours streamline their sales process and increase revenue. We''ve helped similar businesses achieve 30% more meetings booked.',
  'Budget available, Decision maker, Timeline within 3 months, Pain point identified',
  'professional',
  'You are a professional sales representative. Be helpful, friendly, and focused on understanding the prospect''s needs. Use the cold calling framework to guide the conversation.',
  'Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?'
);
