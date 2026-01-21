# AI Voice Sales Representative - Complete Implementation Plan

## Project Overview

Build a full-stack AI-powered outbound sales calling system that makes intelligent cold calls using:
- **ElevenLabs Conversational AI** - For real-time AI conversation + high-quality human-like voice (ALL-IN-ONE)
- **Twilio** - For phone call infrastructure
- **Apify** - For LinkedIn profile enrichment
- **Supabase** - For database, edge functions, and backend
- **React + shadcn/ui** - For frontend dashboard

The AI agent speaks first (critical for cold calling), uses proven cold calling techniques, personalizes conversations with LinkedIn data, qualifies leads, books meetings, and tracks all interactions.

---

## Technology Stack

| Component | Technology |
|-----------|------------|
| Frontend | React + TypeScript + Vite |
| UI Components | shadcn/ui (Dark Theme) |
| State Management | @tanstack/react-query |
| Routing | React Router |
| Database | Supabase PostgreSQL |
| Backend Functions | Supabase Edge Functions (Deno) |
| Phone Infrastructure | Twilio Voice API |
| AI Conversation + Voice | **ElevenLabs Conversational AI** (Single Provider) |
| LinkedIn Enrichment | Apify Actor (2SyF0bVxmgGr8IVCZ) |

---

## Why ElevenLabs Conversational AI?

ElevenLabs Conversational AI provides everything in one package:
- **Speech-to-Text**: Understands what the prospect says
- **LLM Processing**: Intelligent conversation handling with custom instructions
- **Text-to-Speech**: Premium human-like voices
- **Low Latency**: ~1 second response time
- **Function Calling**: Built-in tool support for qualify_lead, book_meeting
- **WebSocket API**: Real-time bidirectional audio streaming

**No OpenAI needed** - ElevenLabs handles the entire conversation flow.

---

## Phase 1: Database Schema Setup

### Table 1: `leads`
```sql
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
```

### Table 2: `campaigns`
```sql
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
```

### Table 3: `campaign_leads` (Junction Table)
```sql
CREATE TABLE campaign_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  call_status TEXT DEFAULT 'pending' CHECK (call_status IN ('pending', 'called', 'completed')),
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(campaign_id, lead_id)
);
```

### Table 4: `call_logs`
```sql
CREATE TABLE call_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  phone_number TEXT NOT NULL,
  twilio_call_sid TEXT,
  elevenlabs_conversation_id TEXT,
  status TEXT DEFAULT 'initiated' CHECK (status IN ('initiated', 'in_progress', 'completed', 'failed')),
  outcome TEXT CHECK (outcome IN ('qualified', 'not_interested', 'booked', NULL)),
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
```

### Table 5: `ai_config` (Single Row Configuration)
```sql
CREATE TABLE ai_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT DEFAULT 'Your Company',
  agent_name TEXT DEFAULT 'Alex',
  default_pitch TEXT DEFAULT 'Hi, this is Alex calling from [Company]. I wanted to reach out about...',
  qualifying_criteria TEXT DEFAULT 'Budget available, Decision maker, Timeline within 3 months',
  elevenlabs_agent_id TEXT,
  elevenlabs_voice_id TEXT,
  conversation_style TEXT DEFAULT 'professional',
  instructions TEXT DEFAULT 'You are a professional sales representative...',
  call_recording_enabled BOOLEAN DEFAULT true,
  first_message TEXT DEFAULT 'Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
```

### Database Functions
```sql
-- Increment calls made counter
CREATE OR REPLACE FUNCTION increment_calls_made(p_campaign_id UUID)
RETURNS void AS $$
BEGIN
  UPDATE campaigns SET calls_made = calls_made + 1, updated_at = now() WHERE id = p_campaign_id;
END;
$$ LANGUAGE plpgsql;

-- Increment meetings booked counter
CREATE OR REPLACE FUNCTION increment_meetings_booked(p_campaign_id UUID)
RETURNS void AS $$
BEGIN
  UPDATE campaigns SET meetings_booked = meetings_booked + 1, updated_at = now() WHERE id = p_campaign_id;
END;
$$ LANGUAGE plpgsql;

-- Update lead timestamp on modification
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Triggers for updated_at
CREATE TRIGGER leads_updated_at BEFORE UPDATE ON leads FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER campaigns_updated_at BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER ai_config_updated_at BEFORE UPDATE ON ai_config FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

### RLS Policies (Public Access)
```sql
-- Enable RLS on all tables
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_config ENABLE ROW LEVEL SECURITY;

-- Public policies (no authentication required)
CREATE POLICY "Public access" ON leads FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON campaigns FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON campaign_leads FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON call_logs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public access" ON ai_config FOR ALL USING (true) WITH CHECK (true);
```

---

## Phase 2: Required Secrets/Environment Variables

The following secrets must be configured in Supabase Edge Functions:

| Secret Name | Description | Source |
|-------------|-------------|--------|
| `TWILIO_ACCOUNT_SID` | Twilio Account SID | Twilio Console |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token | Twilio Console |
| `TWILIO_PHONE_NUMBER` | Twilio Phone Number (E.164 format) | Twilio Console |
| `ELEVENLABS_API_KEY` | ElevenLabs API Key | ElevenLabs Dashboard |
| `ELEVENLABS_AGENT_ID` | ElevenLabs Conversational AI Agent ID | ElevenLabs Conversational AI |
| `ELEVENLABS_VOICE_ID` | Custom Voice ID for calls | ElevenLabs Voice Library |
| `APIFY_API_KEY` | Apify API Key | Apify Console |

**Note: No OpenAI API Key required!**

---

## Phase 3: ElevenLabs Conversational AI Setup

### Step 1: Create an ElevenLabs Conversational AI Agent

In the ElevenLabs dashboard:
1. Go to **Conversational AI** section
2. Create a new **Agent**
3. Configure the agent with:
   - **Voice**: Select your custom voice ID
   - **First Message**: The AI's opening line (speaks first!)
   - **System Prompt**: Cold calling instructions (see Phase 4)
   - **Tools**: Define qualify_lead and book_meeting functions

### Step 2: Agent Configuration via API

You can also create/update agents programmatically:

```javascript
// Create or update ElevenLabs Conversational AI Agent
const response = await fetch('https://api.elevenlabs.io/v1/convai/agents', {
  method: 'POST',
  headers: {
    'xi-api-key': ELEVENLABS_API_KEY,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    name: 'Sales Agent',
    conversation_config: {
      agent: {
        prompt: {
          prompt: systemPrompt, // Cold calling instructions
          llm: 'claude-3-5-sonnet', // or 'gpt-4o', 'gemini-1.5-pro'
          temperature: 0.7,
          max_tokens: 1000
        },
        first_message: "Hi {{name}}, this is {{agent_name}} from {{company_name}}. Did I catch you at a good time?",
        language: 'en'
      },
      asr: {
        quality: 'high',
        provider: 'elevenlabs'
      },
      tts: {
        voice_id: ELEVENLABS_VOICE_ID,
        model_id: 'eleven_turbo_v2_5', // Fast, high quality
        stability: 0.5,
        similarity_boost: 0.75,
        optimize_streaming_latency: 3
      },
      turn: {
        mode: 'turn_based', // or 'server_vad' for voice activity detection
        turn_timeout: 10000
      }
    },
    platform_settings: {
      twilio: {
        phone_number: TWILIO_PHONE_NUMBER
      }
    },
    // Custom tools for lead qualification and meeting booking
    tools: [
      {
        type: 'client',
        name: 'qualify_lead',
        description: 'Mark this lead as qualified and provide qualification details',
        parameters: {
          type: 'object',
          properties: {
            is_qualified: { type: 'boolean', description: 'Whether the lead is qualified' },
            score: { type: 'number', description: 'Lead score from 0-100' },
            summary: { type: 'string', description: 'Summary of the qualification' },
            next_action: { type: 'string', description: 'Recommended next action' },
            notes: { type: 'string', description: 'Additional notes' }
          },
          required: ['is_qualified', 'score', 'summary', 'next_action']
        }
      },
      {
        type: 'client',
        name: 'book_meeting',
        description: 'Book a meeting with the prospect',
        parameters: {
          type: 'object',
          properties: {
            contact_name: { type: 'string', description: 'Name of the contact' },
            contact_email: { type: 'string', description: 'Email of the contact' },
            preferred_date: { type: 'string', description: 'Preferred date (YYYY-MM-DD)' },
            preferred_time: { type: 'string', description: 'Preferred time (HH:MM)' },
            notes: { type: 'string', description: 'Meeting notes' }
          },
          required: ['contact_name', 'contact_email', 'preferred_date', 'preferred_time']
        }
      }
    ]
  })
});

const agent = await response.json();
const AGENT_ID = agent.agent_id; // Save this!
```

---

## Phase 4: Supabase Edge Functions

### Function 1: `enrich-lead`
**Purpose:** Enriches lead data using LinkedIn profile via Apify

**Endpoint:** `POST /functions/v1/enrich-lead`

**Request Body:**
```json
{
  "leadId": "uuid",
  "linkedinUrl": "https://linkedin.com/in/username"
}
```

**Flow:**
1. Validate leadId and linkedinUrl
2. Update lead `enrichment_status` to 'enriching'
3. Call Apify actor `2SyF0bVxmgGr8IVCZ` with `profileUrls: [linkedinUrl]`
4. Poll Apify run status every 1 second (max 30 attempts)
5. When status is 'SUCCEEDED', fetch results from Apify dataset
6. Update lead with:
   - `linkedin_data`: Full JSON response
   - `enrichment_status`: 'enriched'
   - `company`: Extract from linkedinData.companyName if available
7. Return success/error response

---

### Function 2: `make-outbound-call`
**Purpose:** Initiates outbound call via Twilio with ElevenLabs Conversational AI

**Endpoint:** `POST /functions/v1/make-outbound-call`

**Request Body:**
```json
{
  "phoneNumber": "+1234567890",
  "leadId": "uuid",
  "campaignId": "uuid"
}
```

**Flow:**
1. Validate phone number format
2. Load lead data and LinkedIn enrichment
3. Load ai_config for agent settings
4. Create call log entry with status 'initiated'
5. Use Twilio REST API to initiate call:
   - `To`: phoneNumber
   - `From`: TWILIO_PHONE_NUMBER
   - `Url`: `${SUPABASE_URL}/functions/v1/twilio-voice/twiml?leadId=${leadId}&campaignId=${campaignId}`
   - `StatusCallback`: `${SUPABASE_URL}/functions/v1/call-status-callback`
   - `StatusCallbackEvent`: ['initiated', 'ringing', 'answered', 'completed']
6. Return call SID and status

---

### Function 3: `twilio-voice` (ElevenLabs WebSocket Handler)
**Purpose:** Handles TwiML response and WebSocket media streaming with ElevenLabs Conversational AI

**Dual Endpoints:**

#### Endpoint A: `/twiml`
Returns TwiML XML to initiate WebSocket connection:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="wss://${SUPABASE_URL}/functions/v1/twilio-voice/media-stream">
      <Parameter name="leadId" value="${leadId}" />
      <Parameter name="campaignId" value="${campaignId}" />
    </Stream>
  </Connect>
</Response>
```

#### Endpoint B: `/media-stream` (WebSocket)
Handles bidirectional audio streaming between Twilio and ElevenLabs:

**Connection Flow:**
1. Upgrade HTTP to WebSocket when path ends with `/media-stream`
2. Parse Twilio events: `start`, `media`, `stop`
3. Extract metadata from `start` event: `streamSid`, `callSid`
4. Extract custom parameters: `leadId`, `campaignId`
5. Create/update call log with status 'in_progress'

**ElevenLabs Conversational AI WebSocket Connection:**
```javascript
// Get signed URL for conversation
const signedUrlResponse = await fetch(
  `https://api.elevenlabs.io/v1/convai/conversation/get_signed_url?agent_id=${ELEVENLABS_AGENT_ID}`,
  {
    method: 'GET',
    headers: { 'xi-api-key': ELEVENLABS_API_KEY }
  }
);
const { signed_url } = await signedUrlResponse.json();

// Connect to ElevenLabs Conversational AI
const elevenLabsWs = new WebSocket(signed_url);
```

**On ElevenLabs Connection Open:**
```javascript
elevenLabsWs.onopen = () => {
  // Load lead data and build dynamic context
  const leadData = await loadLeadData(leadId);
  const linkedinData = leadData.linkedin_data;
  const config = await loadAIConfig();

  // Build prospect context for personalization
  const prospectContext = buildProspectContext(leadData, linkedinData);

  // Send conversation initialization with dynamic variables
  elevenLabsWs.send(JSON.stringify({
    type: 'conversation_initiation_client_data',
    dynamic_variables: {
      name: leadData.name,
      company: leadData.company || 'your company',
      agent_name: config.agent_name,
      company_name: config.company_name,
      pitch: config.default_pitch,
      prospect_context: prospectContext
    },
    conversation_config_override: {
      agent: {
        prompt: {
          prompt: buildColdCallingInstructions(config, prospectContext)
        },
        first_message: config.first_message
          .replace('{name}', leadData.name)
          .replace('{agent_name}', config.agent_name)
          .replace('{company_name}', config.company_name)
      }
    }
  }));
};
```

**CRITICAL: AI Speaks First!**
ElevenLabs Conversational AI automatically speaks the `first_message` when the connection is established. This is perfect for cold calling - the AI initiates immediately!

**Audio Streaming (Twilio ↔ ElevenLabs):**
```javascript
// Twilio sends audio in base64 mulaw format
twilioWs.onmessage = (event) => {
  const data = JSON.parse(event.data);

  if (data.event === 'media') {
    // Forward audio to ElevenLabs
    elevenLabsWs.send(JSON.stringify({
      type: 'audio',
      audio: {
        data: data.media.payload, // base64 mulaw audio
        sample_rate: 8000,
        format: 'ulaw'
      }
    }));
  }
};

// ElevenLabs sends audio back
elevenLabsWs.onmessage = (event) => {
  const data = JSON.parse(event.data);

  if (data.type === 'audio') {
    // Forward audio to Twilio
    twilioWs.send(JSON.stringify({
      event: 'media',
      streamSid: streamSid,
      media: {
        payload: data.audio.chunk // base64 audio
      }
    }));
  }

  // Handle transcripts
  if (data.type === 'user_transcript') {
    transcripts.push({ role: 'user', text: data.text });
  }
  if (data.type === 'agent_response') {
    transcripts.push({ role: 'agent', text: data.text });
  }

  // Handle tool calls
  if (data.type === 'tool_call') {
    handleToolCall(data.tool_name, data.parameters);
  }
};
```

**Tool Call Handling:**
```javascript
async function handleToolCall(toolName, parameters) {
  if (toolName === 'qualify_lead') {
    const { is_qualified, score, summary, next_action, notes } = parameters;

    // Update lead
    await supabase.from('leads').update({
      status: is_qualified ? 'qualified' : 'not_interested',
      score: score,
      notes: notes,
      last_contact: new Date().toISOString()
    }).eq('id', leadId);

    // Update call log
    await supabase.from('call_logs').update({
      outcome: is_qualified ? 'qualified' : 'not_interested',
      lead_score: score,
      ai_summary: summary
    }).eq('id', callLogId);

    // Return result to ElevenLabs
    elevenLabsWs.send(JSON.stringify({
      type: 'tool_result',
      tool_call_id: data.tool_call_id,
      result: { success: true, message: 'Lead qualification recorded' }
    }));
  }

  if (toolName === 'book_meeting') {
    const { contact_name, contact_email, preferred_date, preferred_time, notes } = parameters;

    // Update lead
    await supabase.from('leads').update({
      status: 'booked',
      score: 100,
      email: contact_email,
      last_contact: new Date().toISOString()
    }).eq('id', leadId);

    // Update call log
    await supabase.from('call_logs').update({
      outcome: 'booked',
      meeting_booked: true,
      ai_summary: `Meeting booked for ${preferred_date} at ${preferred_time}. Notes: ${notes}`
    }).eq('id', callLogId);

    // Increment meetings counter
    if (campaignId) {
      await supabase.rpc('increment_meetings_booked', { p_campaign_id: campaignId });
    }

    // Return result to ElevenLabs
    elevenLabsWs.send(JSON.stringify({
      type: 'tool_result',
      tool_call_id: data.tool_call_id,
      result: { success: true, message: `Meeting booked for ${preferred_date} at ${preferred_time}` }
    }));
  }
}
```

**On Conversation End (`stop` event):**
```javascript
// When Twilio sends 'stop' or ElevenLabs ends conversation
async function endConversation() {
  const endTime = new Date();
  const duration = Math.floor((endTime - startTime) / 1000);

  // Update call log
  await supabase.from('call_logs').update({
    status: 'completed',
    ended_at: endTime.toISOString(),
    duration_seconds: duration,
    transcript: transcripts.map(t => `${t.role}: ${t.text}`).join('\n')
  }).eq('id', callLogId);

  // Increment calls made counter
  if (campaignId) {
    await supabase.rpc('increment_calls_made', { p_campaign_id: campaignId });
  }

  // Close WebSocket connections
  elevenLabsWs.close();
}
```

---

### Function 4: `start-campaign`
**Purpose:** Initiates bulk calling for a campaign

**Endpoint:** `POST /functions/v1/start-campaign`

**Request Body:**
```json
{
  "campaignId": "uuid"
}
```

**Flow:**
1. Fetch all pending leads from `campaign_leads` for this campaign
2. Update campaign status to 'active'
3. Loop through first 10 leads (or configurable batch size):
   - Invoke `make-outbound-call` with phoneNumber, leadId, campaignId
   - Update `campaign_leads.call_status` to 'called'
   - Wait 2 seconds between calls (rate limiting)
4. Return summary of calls initiated

---

### Function 5: `call-status-callback`
**Purpose:** Receives Twilio webhook callbacks for call status updates

**Endpoint:** `POST /functions/v1/call-status-callback`

**Flow:**
1. Parse Twilio webhook form data
2. Extract: CallSid, CallStatus, CallDuration, etc.
3. Find call_log by twilio_call_sid
4. Update call_logs table with:
   - status based on CallStatus
   - duration_seconds from CallDuration
   - ended_at timestamp if completed

---

## Phase 5: Cold Calling Instructions Template

The system prompt for ElevenLabs Conversational AI must include:

```
You are {{agent_name}}, a professional sales representative for {{company_name}}.

=== COLD CALLING FRAMEWORK ===
You MUST follow these proven cold calling techniques:

1. OPENING (First 7 seconds - CRITICAL):
   - Use their NAME immediately
   - State your purpose clearly and confidently
   - Create pattern interrupt: Reference something specific about THEM

2. PERMISSION-BASED APPROACH:
   - After opening, ask: "Did I catch you at a bad time?" or "Do you have 2 minutes?"
   - This shows respect and increases engagement
   - If they say no, ask when would be better and offer to schedule

3. VALUE PROPOSITION (10-15 seconds):
   - Lead with THEIR pain point or opportunity, not your product
   - Use your pitch: "{{pitch}}"
   - Connect it to their specific situation

4. RAPPORT BUILDING:
   - Reference their background naturally
   - Show genuine interest in their business challenges
   - Mirror their communication style
   - Use their name 2-3 times during the conversation

5. QUALIFYING QUESTIONS:
   - Ask open-ended questions: "What's your biggest challenge with...?"
   - Listen MORE than you talk (60/40 rule)
   - Take conversational pauses
   - Acknowledge responses: "That makes sense..." or "I hear that a lot..."

6. HANDLING OBJECTIONS:
   - Never argue - validate first: "I totally understand..."
   - Reframe objections as questions
   - Common objections:
     * "Not interested" → "I appreciate that. Can I ask - is it the timing that's off, or...?"
     * "Send me information" → "Happy to. So I send relevant info, what specifically would you like to see?"
     * "Too busy" → "I get it. That's exactly why this might help..."

7. CLOSING & NEXT STEPS:
   - Always propose a specific next action
   - Use assumptive close: "Let's set up a quick 15-minute demo - Tuesday or Wednesday?"
   - If they agree to a meeting, use the book_meeting tool
   - If qualified but not ready, use the qualify_lead tool

8. TONALITY & DELIVERY:
   - Confident but not pushy
   - Enthusiastic but authentic
   - Speak at a moderate pace
   - Be concise - avoid rambling

=== PROSPECT INTELLIGENCE ===
{{prospect_context}}

=== TOOLS ===
- Use qualify_lead when you've determined if the prospect is qualified
- Use book_meeting when the prospect agrees to schedule a meeting

REMEMBER: This is a COLD CALL. Build trust by showing you've done research on them.
```

**Prospect Context (dynamically injected):**
```
Name: {{name}}
Company: {{company}}
Current Role: [From LinkedIn headline]
Experience: [Top 3 roles from LinkedIn]
Location: [From LinkedIn]
About: [From LinkedIn about section]

HOW TO USE THIS DATA:
- Open with their NAME immediately
- Reference their current role in your opener
- Connect challenges to their background
- Be natural - don't sound like you're reading a list
```

---

## Phase 6: Frontend Implementation

### Project Structure
```
src/
├── components/
│   ├── ui/                    # shadcn/ui components
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   ├── Header.tsx
│   │   └── Layout.tsx
│   ├── dashboard/
│   │   ├── MetricCard.tsx
│   │   ├── RecentActivity.tsx
│   │   └── ActiveCampaigns.tsx
│   ├── leads/
│   │   ├── LeadTable.tsx
│   │   ├── AddLeadDialog.tsx
│   │   └── LeadStatusBadge.tsx
│   ├── campaigns/
│   │   ├── CampaignCard.tsx
│   │   ├── CreateCampaignDialog.tsx
│   │   └── CampaignProgress.tsx
│   └── calls/
│       ├── CallHistoryTable.tsx
│       └── TranscriptViewer.tsx
├── pages/
│   ├── Dashboard.tsx
│   ├── Leads.tsx
│   ├── Campaigns.tsx
│   ├── CallHistory.tsx
│   └── Settings.tsx
├── lib/
│   ├── supabase.ts           # Supabase client
│   ├── api.ts                # API functions
│   └── utils.ts              # Utility functions
├── hooks/
│   ├── useLeads.ts
│   ├── useCampaigns.ts
│   ├── useCallLogs.ts
│   └── useAIConfig.ts
├── types/
│   └── database.ts           # TypeScript types
├── App.tsx
└── main.tsx
```

### Page Specifications

#### Dashboard (`/dashboard`)
- 4 Metric Cards:
  - Total Leads (count from leads table)
  - Calls Today (count from call_logs where date = today)
  - Meetings Booked (count from call_logs where meeting_booked = true)
  - Conversion Rate (meetings / calls percentage)
- Recent Activity Table (last 5 call logs)
- Active Campaigns List (campaigns where status = 'active')

#### Leads (`/leads`)
- Search bar with filtering (name, company, phone)
- "Add Lead" button → Dialog with fields:
  - Name* (required)
  - Company
  - Phone* (required)
  - Email
  - LinkedIn URL
  - Notes
- "Import CSV" button (placeholder for future)
- Table columns: Name, Company, Phone, Status (badge), Score (colored 0-100), Last Contact, Actions
- Actions: Phone icon (initiates call), Trash icon (deletes lead)
- On Add Lead with LinkedIn URL: Invoke `enrich-lead` function, show toast
- Display enrichment_status with loading spinner if 'enriching'

#### Campaigns (`/campaigns`)
- "Create Campaign" button → Dialog:
  - Name* (required)
  - Pitch* (required, textarea)
  - Qualifying Questions (textarea)
- Campaign Cards showing:
  - Name
  - Status badge (draft/active/paused/completed)
  - Progress bar (calls_made / total_leads)
  - Calls Made count
  - Meetings Booked count
- "Start" button (if draft) → Calls `start-campaign` function
- "Pause/Resume" button → Toggles campaign status
- On create: Auto-add ALL current leads to campaign via campaign_leads

#### Call History (`/call-history`)
- 4 Metric Cards:
  - Total Calls
  - Average Duration
  - Success Rate (qualified + booked / total)
  - Total Talk Time
- Expandable Table:
  - Lead Name
  - Campaign
  - Date/Time
  - Duration
  - Outcome (badge)
  - Score (colored)
  - Expand button
- Expanded row shows:
  - AI Summary
  - Full Transcript (monospace pre block)

#### Settings (`/settings`)
- Form fields:
  - Company Name
  - AI Agent Name
  - Default Pitch (textarea)
  - First Message (textarea) - What AI says first
  - Qualifying Criteria (textarea)
  - Custom Instructions (textarea)
  - ElevenLabs Voice ID
  - ElevenLabs Agent ID
  - Conversation Style (select: professional/casual/friendly)
  - Call Recording (toggle)
- "Save Settings" button
- Display Twilio Webhook URL: `https://{PROJECT_ID}.supabase.co/functions/v1/twilio-voice/twiml`

### Technical Requirements
- Use `@tanstack/react-query` for all data fetching
- Use `supabase.from()` for database operations
- Use `supabase.functions.invoke()` for edge function calls
- Dark theme throughout (shadcn/ui)
- Responsive design (grid layouts)
- Toast notifications for all actions
- Loading states for mutations

---

## Phase 7: Implementation Checklist

### Database Setup
- [ ] Create `leads` table with all columns
- [ ] Create `campaigns` table with all columns
- [ ] Create `campaign_leads` junction table
- [ ] Create `call_logs` table with all columns (including elevenlabs_conversation_id)
- [ ] Create `ai_config` table with ElevenLabs fields
- [ ] Create `increment_calls_made` function
- [ ] Create `increment_meetings_booked` function
- [ ] Create `update_updated_at` trigger function
- [ ] Apply triggers to all tables
- [ ] Enable RLS on all tables
- [ ] Create public access policies

### Secrets Configuration
- [ ] Add TWILIO_ACCOUNT_SID
- [ ] Add TWILIO_AUTH_TOKEN
- [ ] Add TWILIO_PHONE_NUMBER
- [ ] Add ELEVENLABS_API_KEY
- [ ] Add ELEVENLABS_AGENT_ID
- [ ] Add ELEVENLABS_VOICE_ID
- [ ] Add APIFY_API_KEY

### ElevenLabs Setup
- [ ] Create ElevenLabs Conversational AI Agent
- [ ] Configure agent voice (custom voice ID)
- [ ] Set up system prompt with cold calling framework
- [ ] Configure first_message for AI to speak first
- [ ] Add qualify_lead tool definition
- [ ] Add book_meeting tool definition
- [ ] Test agent in ElevenLabs playground

### Edge Functions
- [ ] Create `enrich-lead` function with Apify integration
- [ ] Create `make-outbound-call` function with Twilio REST API
- [ ] Create `twilio-voice` function with dual endpoints
- [ ] Implement WebSocket handling with ElevenLabs Conversational AI
- [ ] Handle dynamic variable injection for personalization
- [ ] Handle tool calls (qualify_lead, book_meeting)
- [ ] Create `start-campaign` function
- [ ] Create `call-status-callback` function

### Frontend
- [ ] Initialize React + Vite project
- [ ] Install and configure shadcn/ui (dark theme)
- [ ] Set up React Router
- [ ] Configure Supabase client
- [ ] Set up React Query provider
- [ ] Build Layout component (Sidebar, Header)
- [ ] Build Dashboard page with metrics
- [ ] Build Leads page with CRUD
- [ ] Build Campaigns page
- [ ] Build Call History page
- [ ] Build Settings page
- [ ] Add toast notifications
- [ ] Add loading states

### Testing
- [ ] Test database operations via Supabase UI
- [ ] Test enrich-lead function with real LinkedIn URL
- [ ] Test make-outbound-call function
- [ ] Test twilio-voice TwiML endpoint
- [ ] Test ElevenLabs WebSocket connection
- [ ] Test AI speaks first behavior
- [ ] Test tool calls (qualify_lead, book_meeting)
- [ ] Test transcript capture
- [ ] Test start-campaign bulk calling
- [ ] Test full end-to-end flow

---

## Critical Success Factors

### 1. AI Must Speak First
ElevenLabs Conversational AI is configured with a `first_message` that plays immediately when the call connects. This is essential for cold calling.

Example first_message:
```
Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?
```

### 2. LinkedIn Enrichment Workflow
1. User adds lead with LinkedIn URL
2. `enrich-lead` function invoked immediately
3. Lead shows "enriching" status with spinner
4. Once complete, `linkedin_data` JSONB contains full profile
5. During call, data is injected as `prospect_context` dynamic variable

### 3. Audio Format Compatibility
- Twilio uses mulaw 8kHz audio
- ElevenLabs accepts mulaw audio via WebSocket
- Audio is forwarded directly between services

### 4. Tool Calling
- `qualify_lead` and `book_meeting` are defined as client tools
- ElevenLabs sends `tool_call` events when AI decides to use them
- Edge function handles tool execution and sends `tool_result` back
- AI receives confirmation and continues conversation

### 5. Database Operations
- Use React Query mutations with `onSuccess` invalidating queries
- Optimistic UI updates where possible
- All RLS policies are public (no authentication)

---

## File Structure for Implementation

```
AI Voice Agent/
├── plan.md                    # This plan document
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql
│   └── functions/
│       ├── enrich-lead/
│       │   └── index.ts
│       ├── make-outbound-call/
│       │   └── index.ts
│       ├── twilio-voice/
│       │   └── index.ts
│       ├── start-campaign/
│       │   └── index.ts
│       └── call-status-callback/
│           └── index.ts
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── src/
│       ├── components/
│       ├── pages/
│       ├── lib/
│       ├── hooks/
│       ├── types/
│       ├── App.tsx
│       └── main.tsx
└── README.md
```

---

## Next Steps

1. **Collect API Keys** - User needs to provide:
   - Twilio credentials (Account SID, Auth Token, Phone Number)
   - ElevenLabs API Key
   - ElevenLabs Voice ID (custom voice)
   - Apify API Key

2. **Set up ElevenLabs Agent** - User needs to:
   - Create Conversational AI Agent in ElevenLabs dashboard
   - Configure voice, system prompt, and tools
   - Get Agent ID

3. **Set up Supabase Project** - User needs to:
   - Create new Supabase project (or provide existing)
   - Share project URL and anon key

4. **Begin Implementation** - Execute phases in order:
   - Phase 1: Database schema
   - Phase 2: Configure secrets
   - Phase 3: ElevenLabs agent setup
   - Phase 4: Edge functions
   - Phase 5: Cold calling instructions
   - Phase 6: Frontend
   - Phase 7: Testing

---

## Estimated Implementation Scope

| Phase | Components |
|-------|------------|
| Database | 5 tables, 3 functions, triggers, RLS policies |
| ElevenLabs | 1 Conversational AI Agent with tools |
| Edge Functions | 5 functions with WebSocket handling |
| Frontend | 5 pages, 15+ components |
| Integration | Twilio, ElevenLabs, Apify |

---

## Key Differences: ElevenLabs-Only vs OpenAI

| Feature | ElevenLabs Only | OpenAI + ElevenLabs |
|---------|-----------------|---------------------|
| API Keys Needed | 1 (ElevenLabs) | 2 (OpenAI + ElevenLabs) |
| Voice Quality | Premium (native) | Premium (ElevenLabs) |
| Latency | ~1 second | ~2-3 seconds |
| Complexity | Simpler | More complex |
| Cost | Single billing | Dual billing |
| LLM Options | Claude, GPT-4o, Gemini | GPT-4o only |

This plan provides a complete blueprint for implementing an enterprise-grade AI sales calling system using **ElevenLabs Conversational AI** as the single AI provider - no OpenAI required!
