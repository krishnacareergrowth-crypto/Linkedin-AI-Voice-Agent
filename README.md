# AI Voice Sales Agent

An AI-powered outbound sales calling system that makes intelligent cold calls using ElevenLabs Conversational AI, Twilio, and LinkedIn enrichment via Apify.

## Features

- **AI-Powered Cold Calling**: Uses ElevenLabs Conversational AI for natural, human-like conversations
- **LinkedIn Enrichment**: Automatically enriches leads with LinkedIn profile data via Apify
- **Lead Management**: Full CRUD operations for managing prospects
- **Campaign Automation**: Create campaigns and batch-call leads automatically
- **Real-time Transcripts**: Full conversation transcripts and AI summaries
- **Intelligent Qualification**: AI automatically qualifies leads and books meetings
- **Dashboard Analytics**: Track calls, meetings, and conversion rates

## Technology Stack

| Component | Technology |
|-----------|------------|
| Frontend | React + TypeScript + Vite |
| UI | shadcn/ui (Dark Theme) |
| State | @tanstack/react-query |
| Database | Supabase PostgreSQL |
| Backend | Supabase Edge Functions (Deno) |
| Phone | Twilio Voice API |
| AI | ElevenLabs Conversational AI |
| Enrichment | Apify LinkedIn Scraper |

## Project Structure

```
AI Voice Agent/
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql    # Database schema
│   └── functions/
│       ├── enrich-lead/              # LinkedIn enrichment
│       ├── make-outbound-call/       # Initiate calls
│       ├── twilio-voice/             # WebSocket handler
│       ├── start-campaign/           # Batch calling
│       └── call-status-callback/     # Twilio webhooks
├── frontend/
│   ├── src/
│   │   ├── components/               # UI components
│   │   ├── pages/                    # Page components
│   │   ├── hooks/                    # React hooks
│   │   ├── lib/                      # Utilities
│   │   └── types/                    # TypeScript types
│   └── ...
└── plan.md                           # Implementation plan
```

## Setup Instructions

### 1. Create Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a new project
2. Get your project URL and anon key from Settings > API
3. Run the migration SQL in `supabase/migrations/001_initial_schema.sql`

### 2. Configure Secrets

In Supabase Dashboard > Edge Functions > Secrets, add:

| Secret | Description |
|--------|-------------|
| `TWILIO_ACCOUNT_SID` | From Twilio Console |
| `TWILIO_AUTH_TOKEN` | From Twilio Console |
| `TWILIO_PHONE_NUMBER` | Your Twilio number (E.164 format) |
| `ELEVENLABS_API_KEY` | From ElevenLabs Dashboard |
| `ELEVENLABS_AGENT_ID` | From ElevenLabs Conversational AI |
| `ELEVENLABS_VOICE_ID` | Your custom voice ID |
| `APIFY_API_KEY` | From Apify Console |

### 3. Deploy Edge Functions

```bash
# Install Supabase CLI
npm install -g supabase

# Login
supabase login

# Link to your project
supabase link --project-ref your-project-ref

# Deploy functions
supabase functions deploy enrich-lead
supabase functions deploy make-outbound-call
supabase functions deploy twilio-voice
supabase functions deploy start-campaign
supabase functions deploy call-status-callback
```

### 4. Configure ElevenLabs Agent

In ElevenLabs Conversational AI:

1. Create a new Agent
2. Set your custom voice
3. Configure the system prompt (see `plan.md` for template)
4. Add the `qualify_lead` and `book_meeting` tools
5. Copy the Agent ID to your secrets

### 5. Configure Twilio

1. Get a phone number in Twilio Console
2. Set the Voice webhook URL to:
   ```
   https://your-project.supabase.co/functions/v1/twilio-voice/twiml
   ```

### 6. Run Frontend

```bash
cd frontend

# Install dependencies
npm install

# Create .env file
cp .env.example .env
# Edit .env with your Supabase credentials

# Start development server
npm run dev
```

## Usage

### Adding Leads

1. Go to **Leads** page
2. Click **Add Lead**
3. Enter name, phone (E.164 format), and optionally LinkedIn URL
4. If LinkedIn URL is provided, the lead is automatically enriched

### Making Calls

1. Click the phone icon next to any lead to call them directly
2. Or create a **Campaign** and click **Start** to batch-call all leads

### Viewing Results

- **Dashboard**: Overview of metrics and recent activity
- **Call History**: View transcripts, summaries, and recordings
- **Settings**: Configure AI agent behavior and voice

## API Keys Required

| Service | Purpose | Get From |
|---------|---------|----------|
| Twilio | Phone calls | [twilio.com/console](https://twilio.com/console) |
| ElevenLabs | AI voice + conversation | [elevenlabs.io](https://elevenlabs.io) |
| Apify | LinkedIn scraping | [apify.com](https://apify.com) |
| Supabase | Database + backend | [supabase.com](https://supabase.com) |

## Cold Calling Framework

The AI uses a proven cold calling framework:

1. **Opening** (7 seconds): Use their name, state purpose, pattern interrupt
2. **Permission**: "Did I catch you at a bad time?"
3. **Value Proposition**: Lead with their pain point
4. **Rapport Building**: Reference their background naturally
5. **Qualifying Questions**: Open-ended questions, listen 60%
6. **Objection Handling**: Validate first, reframe as questions
7. **Closing**: Assumptive close with specific next action

## License

MIT
