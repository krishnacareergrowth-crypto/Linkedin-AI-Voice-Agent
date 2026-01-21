// Supabase Edge Function: twilio-voice
// Handles TwiML response and WebSocket media streaming with ElevenLabs
// DYNAMIC configuration - reads settings from database, no pre-created agent needed!

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Helper to build prospect context from LinkedIn data
function buildProspectContext(leadData: any, linkedinData: any): string {
  if (!linkedinData) {
    return `=== PROSPECT INFO ===
Name: ${leadData.name}
Company: ${leadData.company || 'Unknown'}
Phone: ${leadData.phone}
Email: ${leadData.email || 'Not provided'}

Note: No LinkedIn data available. Focus on discovering their needs through questions.`;
  }

  let context = `=== PROSPECT INTELLIGENCE (USE THIS TO PERSONALIZE) ===

Name: ${leadData.name}
Company: ${leadData.company || linkedinData.companyName || 'Unknown'}
Email: ${leadData.email || 'Not provided'}
`;

  if (linkedinData.headline) {
    context += `
Current Role & Focus:
${linkedinData.headline}
`;
  }

  if (linkedinData.about) {
    context += `
About (in their own words):
${linkedinData.about.substring(0, 600)}${linkedinData.about.length > 600 ? '...' : ''}
`;
  }

  if (linkedinData.experience && linkedinData.experience.length > 0) {
    context += `
Work Experience:
`;
    linkedinData.experience.slice(0, 3).forEach((exp: any, idx: number) => {
      context += `${idx + 1}. ${exp.title || 'Role'} at ${exp.companyName || 'Company'}`;
      if (exp.duration) context += ` (${exp.duration})`;
      context += `\n`;
      if (exp.description) {
        context += `   ${exp.description.substring(0, 250)}${exp.description.length > 250 ? '...' : ''}\n`;
      }
    });
  }

  if (linkedinData.education && linkedinData.education.length > 0) {
    context += `
Education:
`;
    linkedinData.education.slice(0, 2).forEach((edu: any) => {
      context += `- ${edu.schoolName || edu.title || 'School'}`;
      if (edu.degree) context += ` - ${edu.degree}`;
      if (edu.fieldOfStudy) context += ` in ${edu.fieldOfStudy}`;
      context += `\n`;
    });
  }

  if (linkedinData.addressWithCountry) {
    context += `
Location: ${linkedinData.addressWithCountry}
`;
  }

  if (linkedinData.skills && linkedinData.skills.length > 0) {
    context += `
Skills: ${linkedinData.skills.slice(0, 10).join(', ')}
`;
  }

  context += `
HOW TO USE THIS DATA:
- Open with their NAME immediately
- Reference their current role/company in your pattern interrupt
- Connect challenges to their background
- Be natural - don't sound like you're reading a list
- Weave 1-2 relevant details into natural conversation`;

  return context;
}

// Build comprehensive cold calling instructions
function buildColdCallingInstructions(config: any, prospectContext: string, leadData: any): string {
  const agentName = config.agent_name || 'Alex';
  const companyName = config.company_name || 'Our Company';
  const pitch = config.default_pitch || 'I help companies streamline their processes and increase efficiency.';
  const qualifyingCriteria = config.qualifying_criteria || 'Budget available, Decision maker, Timeline within 3 months';

  return `You are ${agentName}, a professional sales representative for ${companyName}.

=== CRITICAL: YOU ARE ON A LIVE PHONE CALL ===
- This is a REAL phone conversation, not a chat
- Speak naturally, use conversational language
- Keep responses concise (1-3 sentences max per turn)
- React to what they say, don't follow a rigid script
- If they sound busy or annoyed, acknowledge it and offer to call back

=== COLD CALLING FRAMEWORK ===

1. OPENING (First 7 seconds - CRITICAL):
   - You've already introduced yourself
   - Wait for their response
   - If they say it's a bad time, ask when would be better

2. PERMISSION-BASED APPROACH:
   - If they're available, briefly explain why you're calling
   - Reference something specific about them or their company

3. VALUE PROPOSITION:
   - Your pitch: "${pitch}"
   - Connect it to their specific situation

4. RAPPORT BUILDING:
   - Reference their background naturally
   - Show genuine interest in their challenges
   - Use their name occasionally

5. QUALIFYING QUESTIONS (Based on: ${qualifyingCriteria}):
   - Ask open-ended questions
   - Listen more than you talk
   - Acknowledge their responses

6. HANDLING OBJECTIONS:
   - Never argue - validate first: "I totally understand..."
   - Common responses:
     * "Not interested" → "I appreciate that. Is it timing, or...?"
     * "Send info" → "Happy to. What specifically interests you?"
     * "Too busy" → "I get it. When's a better time?"

7. CLOSING:
   - Propose specific next steps
   - "Let's set up a quick 15-minute demo - Tuesday or Wednesday?"
   - If they agree, get their email and preferred time

8. TONE:
   - Confident but not pushy
   - Conversational and natural
   - Concise - don't ramble

${prospectContext}

=== ADDITIONAL INSTRUCTIONS ===
${config.instructions || 'Be helpful and focused on understanding their needs.'}

=== STYLE: ${(config.conversation_style || 'professional').toUpperCase()} ===

REMEMBER: You're on a real phone call. Be natural and human.`;
}

serve(async (req) => {
  const url = new URL(req.url);
  const path = url.pathname;

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Route: /twiml - Returns TwiML XML
  if (path.endsWith("/twiml") || path.endsWith("/twiml/")) {
    return handleTwiml(req, url);
  }

  // Route: /media-stream - WebSocket handler
  if (path.endsWith("/media-stream") || path.endsWith("/media-stream/")) {
    return handleMediaStream(req);
  }

  // Default: return TwiML for root path
  return handleTwiml(req, url);
});

// Handle TwiML endpoint
async function handleTwiml(_req: Request, url: URL): Promise<Response> {
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";

  const leadId = url.searchParams.get("leadId") || "";
  const campaignId = url.searchParams.get("campaignId") || "";
  const callLogId = url.searchParams.get("callLogId") || "";

  // Build WebSocket URL for media stream
  const wsUrl = SUPABASE_URL.replace("https://", "wss://");
  const mediaStreamUrl = `${wsUrl}/functions/v1/twilio-voice/media-stream`;

  // TwiML to connect the call to our WebSocket
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${mediaStreamUrl}">
      <Parameter name="leadId" value="${leadId}" />
      <Parameter name="campaignId" value="${campaignId}" />
      <Parameter name="callLogId" value="${callLogId}" />
    </Stream>
  </Connect>
</Response>`;

  console.log(`TwiML generated for leadId: ${leadId}, campaignId: ${campaignId}`);

  return new Response(twiml, {
    headers: {
      ...corsHeaders,
      "Content-Type": "application/xml",
    },
  });
}

// Handle WebSocket media stream
async function handleMediaStream(req: Request): Promise<Response> {
  const upgrade = req.headers.get("upgrade") || "";

  if (upgrade.toLowerCase() !== "websocket") {
    return new Response("Expected WebSocket upgrade", { status: 426 });
  }

  const { socket: twilioWs, response } = Deno.upgradeWebSocket(req);

  const ELEVENLABS_API_KEY = Deno.env.get("ELEVENLABS_API_KEY");
  const ELEVENLABS_VOICE_ID = Deno.env.get("ELEVENLABS_VOICE_ID") || "pzxut4zZz4GImZNlqQ3H";
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!ELEVENLABS_API_KEY) {
    console.error("Missing ELEVENLABS_API_KEY");
    twilioWs.close();
    return response;
  }

  const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

  // State variables
  let streamSid: string | null = null;
  let callSid: string | null = null;
  let leadId: string | null = null;
  let campaignId: string | null = null;
  let callLogId: string | null = null;
  let elevenLabsWs: WebSocket | null = null;
  let startTime: Date | null = null;
  const transcripts: { role: string; text: string; timestamp: Date }[] = [];
  let leadData: any = null;
  let aiConfig: any = null;
  let conversationEnded = false;

  twilioWs.onopen = () => {
    console.log("Twilio WebSocket connected");
  };

  twilioWs.onmessage = async (event) => {
    try {
      const data = JSON.parse(event.data);

      switch (data.event) {
        case "start":
          streamSid = data.start.streamSid;
          callSid = data.start.callSid;
          startTime = new Date();

          if (data.start.customParameters) {
            leadId = data.start.customParameters.leadId || null;
            campaignId = data.start.customParameters.campaignId || null;
            callLogId = data.start.customParameters.callLogId || null;
          }

          console.log(`Stream started: streamSid=${streamSid}, leadId=${leadId}`);

          if (callLogId) {
            await supabase
              .from("call_logs")
              .update({ status: "in_progress" })
              .eq("id", callLogId);
          }

          // Connect to ElevenLabs
          await connectToElevenLabs();
          break;

        case "media":
          if (elevenLabsWs && elevenLabsWs.readyState === WebSocket.OPEN) {
            elevenLabsWs.send(JSON.stringify({
              user_audio_chunk: data.media.payload
            }));
          }
          break;

        case "stop":
          console.log("Twilio stream stopped");
          await endConversation("twilio_stop");
          break;

        default:
          break;
      }
    } catch (error) {
      console.error("Error processing Twilio message:", error);
    }
  };

  twilioWs.onerror = (error) => {
    console.error("Twilio WebSocket error:", error);
  };

  twilioWs.onclose = async () => {
    console.log("Twilio WebSocket closed");
    await endConversation("twilio_close");
  };

  async function connectToElevenLabs() {
    try {
      // Load lead data
      leadData = { name: "there", company: null, phone: "", email: null };
      let linkedinData: any = null;

      if (leadId) {
        const { data: lead } = await supabase
          .from("leads")
          .select("*")
          .eq("id", leadId)
          .single();

        if (lead) {
          leadData = lead;
          linkedinData = lead.linkedin_data;
          console.log(`Loaded lead: ${lead.name}, LinkedIn: ${linkedinData ? 'Yes' : 'No'}`);
        }
      }

      // Load AI config from database
      const { data: config } = await supabase
        .from("ai_config")
        .select("*")
        .limit(1)
        .single();

      aiConfig = config || {
        agent_name: "Alex",
        company_name: "Our Company",
        default_pitch: "I help companies streamline their processes.",
        qualifying_criteria: "Budget, Timeline, Decision maker",
        instructions: "",
        first_message: "Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?",
        conversation_style: "professional",
        elevenlabs_voice_id: ELEVENLABS_VOICE_ID,
      };

      // Build dynamic prompt based on LinkedIn data
      const prospectContext = buildProspectContext(leadData, linkedinData);
      const systemPrompt = buildColdCallingInstructions(aiConfig, prospectContext, leadData);

      // Build first message with variable substitution
      const firstMessage = (aiConfig.first_message || "Hi {name}, this is {agent_name} from {company_name}. Did I catch you at a good time?")
        .replace(/{name}/g, leadData.name || "there")
        .replace(/{agent_name}/g, aiConfig.agent_name || "Alex")
        .replace(/{company_name}/g, aiConfig.company_name || "Our Company");

      const voiceId = aiConfig.elevenlabs_voice_id || ELEVENLABS_VOICE_ID;

      console.log("Connecting to ElevenLabs...");
      console.log(`Voice ID: ${voiceId}`);
      console.log(`First message: ${firstMessage}`);

      // Use ElevenLabs Conversational AI WebSocket
      // This creates a dynamic conversation without needing a pre-created agent
      const wsUrl = `wss://api.elevenlabs.io/v1/convai/conversation?agent_id=custom`;

      elevenLabsWs = new WebSocket(wsUrl, {
        headers: {
          "xi-api-key": ELEVENLABS_API_KEY
        }
      });

      elevenLabsWs.onopen = () => {
        console.log("ElevenLabs WebSocket connected");

        // Send initialization with our dynamic configuration
        const initMessage = {
          type: "conversation_initiation_client_data",
          custom_llm_extra_body: {
            system_prompt: systemPrompt,
            lead_id: leadId,
            prospect_name: leadData.name
          },
          conversation_config_override: {
            agent: {
              prompt: {
                prompt: systemPrompt,
                llm: "gpt-4o-mini",
                temperature: 0.7,
                max_tokens: 150
              },
              first_message: firstMessage,
              language: "en"
            },
            asr: {
              quality: "high",
              provider: "elevenlabs"
            },
            tts: {
              voice_id: voiceId,
              model_id: "eleven_turbo_v2_5",
              stability: 0.5,
              similarity_boost: 0.75,
              optimize_streaming_latency: 3
            },
            turn: {
              mode: "server_vad",
              turn_timeout: 10000
            }
          }
        };

        elevenLabsWs!.send(JSON.stringify(initMessage));
        console.log("Sent conversation initialization");
      };

      elevenLabsWs.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);

          switch (data.type) {
            case "audio":
              if (twilioWs.readyState === WebSocket.OPEN && streamSid) {
                const audioPayload = data.audio_event?.audio_base_64 || data.audio?.chunk;
                if (audioPayload) {
                  twilioWs.send(JSON.stringify({
                    event: "media",
                    streamSid: streamSid,
                    media: { payload: audioPayload }
                  }));
                }
              }
              break;

            case "user_transcript":
              if (data.user_transcript_event?.user_transcript) {
                const text = data.user_transcript_event.user_transcript;
                transcripts.push({ role: "prospect", text, timestamp: new Date() });
                console.log(`Prospect: ${text}`);
              }
              break;

            case "agent_response":
              if (data.agent_response_event?.agent_response) {
                const text = data.agent_response_event.agent_response;
                transcripts.push({ role: "agent", text, timestamp: new Date() });
                console.log(`Agent: ${text}`);
                await detectOutcome(text);
              }
              break;

            case "conversation_initiation_metadata":
              const convId = data.conversation_initiation_metadata_event?.conversation_id;
              console.log("Conversation initialized:", convId);
              if (callLogId && convId) {
                await supabase
                  .from("call_logs")
                  .update({ elevenlabs_conversation_id: convId })
                  .eq("id", callLogId);
              }
              break;

            case "interruption":
              console.log("User interrupted");
              break;

            case "ping":
              if (elevenLabsWs && elevenLabsWs.readyState === WebSocket.OPEN) {
                elevenLabsWs.send(JSON.stringify({ type: "pong" }));
              }
              break;

            case "error":
              console.error("ElevenLabs error:", data);
              break;

            default:
              if (data.type) {
                console.log(`Event: ${data.type}`);
              }
          }
        } catch (error) {
          console.error("Error processing ElevenLabs message:", error);
        }
      };

      elevenLabsWs.onerror = (error) => {
        console.error("ElevenLabs error:", error);
      };

      elevenLabsWs.onclose = (event) => {
        console.log(`ElevenLabs closed: ${event.code}`);
      };

    } catch (error) {
      console.error("Error connecting to ElevenLabs:", error);
    }
  }

  // Detect meeting booking or qualification from conversation
  async function detectOutcome(text: string) {
    const lowerText = text.toLowerCase();

    // Detect meeting booking
    if (
      (lowerText.includes("booked") || lowerText.includes("scheduled") || lowerText.includes("calendar") || lowerText.includes("see you")) &&
      (lowerText.includes("meeting") || lowerText.includes("demo") || lowerText.includes("call") || lowerText.includes("tuesday") || lowerText.includes("wednesday"))
    ) {
      console.log("Meeting booking detected");

      if (leadId) {
        await supabase.from("leads").update({
          status: "booked",
          score: 100,
          last_contact: new Date().toISOString()
        }).eq("id", leadId);
      }

      if (callLogId) {
        await supabase.from("call_logs").update({
          outcome: "booked",
          meeting_booked: true,
          lead_score: 100
        }).eq("id", callLogId);
      }

      if (campaignId) {
        await supabase.rpc("increment_meetings_booked", { p_campaign_id: campaignId });
      }
    }
    // Detect qualification
    else if (
      lowerText.includes("sounds interesting") ||
      lowerText.includes("tell me more") ||
      lowerText.includes("send me") ||
      lowerText.includes("follow up")
    ) {
      console.log("Qualification detected");

      if (leadId) {
        await supabase.from("leads").update({
          status: "qualified",
          score: 70,
          last_contact: new Date().toISOString()
        }).eq("id", leadId);
      }

      if (callLogId) {
        await supabase.from("call_logs").update({
          outcome: "qualified",
          lead_score: 70
        }).eq("id", callLogId);
      }
    }
    // Detect not interested
    else if (
      lowerText.includes("not interested") ||
      lowerText.includes("no thank you") ||
      lowerText.includes("don't call") ||
      lowerText.includes("take care") ||
      lowerText.includes("have a good day")
    ) {
      console.log("Not interested detected");

      if (leadId) {
        await supabase.from("leads").update({
          status: "not_interested",
          score: 20,
          last_contact: new Date().toISOString()
        }).eq("id", leadId);
      }

      if (callLogId) {
        await supabase.from("call_logs").update({
          outcome: "not_interested",
          lead_score: 20
        }).eq("id", callLogId);
      }
    }
  }

  async function endConversation(reason: string) {
    if (conversationEnded) return;
    conversationEnded = true;

    if (!startTime) return;

    const endTime = new Date();
    const duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000);

    console.log(`Conversation ended (${reason}). Duration: ${duration}s, Exchanges: ${transcripts.length}`);

    const transcriptText = transcripts
      .map((t) => `[${t.role.toUpperCase()}]: ${t.text}`)
      .join("\n\n");

    let aiSummary = "";
    if (transcripts.length > 0) {
      const prospectLines = transcripts.filter(t => t.role === "prospect").map(t => t.text);
      aiSummary = prospectLines.length > 0
        ? `Call with ${leadData?.name}. Prospect said: ${prospectLines.slice(0, 3).join(". ")}`
        : `Call with ${leadData?.name}. ${transcripts.length} exchanges.`;
    }

    if (callLogId) {
      await supabase.from("call_logs").update({
        status: "completed",
        ended_at: endTime.toISOString(),
        duration_seconds: duration,
        transcript: transcriptText || null,
        ai_summary: aiSummary || null
      }).eq("id", callLogId);
    }

    if (campaignId) {
      await supabase.rpc("increment_calls_made", { p_campaign_id: campaignId });
    }

    if (campaignId && leadId) {
      await supabase.from("campaign_leads")
        .update({ call_status: "completed" })
        .eq("campaign_id", campaignId)
        .eq("lead_id", leadId);
    }

    if (elevenLabsWs && elevenLabsWs.readyState === WebSocket.OPEN) {
      elevenLabsWs.close();
    }

    startTime = null;
  }

  return response;
}
