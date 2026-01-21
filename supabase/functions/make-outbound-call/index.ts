// Supabase Edge Function: make-outbound-call
// Initiates outbound call via Twilio with ElevenLabs Conversational AI

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface MakeCallRequest {
  phoneNumber: string;
  leadId?: string;
  campaignId?: string;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID");
    const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN");
    const TWILIO_PHONE_NUMBER = Deno.env.get("TWILIO_PHONE_NUMBER");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
      throw new Error("Missing Twilio environment variables");
    }

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Missing Supabase environment variables");
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { phoneNumber, leadId, campaignId }: MakeCallRequest = await req.json();

    if (!phoneNumber) {
      return new Response(
        JSON.stringify({ error: "phoneNumber is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate phone number format (basic E.164 validation)
    const phoneRegex = /^\+[1-9]\d{1,14}$/;
    if (!phoneRegex.test(phoneNumber)) {
      return new Response(
        JSON.stringify({ error: "Invalid phone number format. Use E.164 format (e.g., +14155551234)" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Initiating call to ${phoneNumber}, leadId: ${leadId}, campaignId: ${campaignId}`);

    // Create call log entry
    const { data: callLog, error: callLogError } = await supabase
      .from("call_logs")
      .insert({
        phone_number: phoneNumber,
        lead_id: leadId || null,
        campaign_id: campaignId || null,
        status: "initiated",
        started_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (callLogError) {
      console.error("Failed to create call log:", callLogError);
      throw callLogError;
    }

    console.log(`Call log created: ${callLog.id}`);

    // Update lead status to 'contacted' if leadId provided
    if (leadId) {
      await supabase
        .from("leads")
        .update({
          status: "contacted",
          last_contact: new Date().toISOString()
        })
        .eq("id", leadId);
    }

    // Build TwiML URL with parameters
    const twimlUrl = new URL(`${SUPABASE_URL}/functions/v1/twilio-voice/twiml`);
    if (leadId) twimlUrl.searchParams.set("leadId", leadId);
    if (campaignId) twimlUrl.searchParams.set("campaignId", campaignId);
    twimlUrl.searchParams.set("callLogId", callLog.id);

    // Build status callback URL
    const statusCallbackUrl = `${SUPABASE_URL}/functions/v1/call-status-callback`;

    // Initiate Twilio call
    const twilioAuth = base64Encode(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);

    const formData = new URLSearchParams();
    formData.append("To", phoneNumber);
    formData.append("From", TWILIO_PHONE_NUMBER);
    formData.append("Url", twimlUrl.toString());
    formData.append("StatusCallback", statusCallbackUrl);
    formData.append("StatusCallbackEvent", "initiated");
    formData.append("StatusCallbackEvent", "ringing");
    formData.append("StatusCallbackEvent", "answered");
    formData.append("StatusCallbackEvent", "completed");
    formData.append("StatusCallbackMethod", "POST");
    formData.append("Record", "true");
    formData.append("RecordingStatusCallback", statusCallbackUrl);

    const twilioResponse = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Calls.json`,
      {
        method: "POST",
        headers: {
          "Authorization": `Basic ${twilioAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: formData.toString(),
      }
    );

    if (!twilioResponse.ok) {
      const errorText = await twilioResponse.text();
      console.error("Twilio call initiation failed:", errorText);

      // Update call log with failure
      await supabase
        .from("call_logs")
        .update({ status: "failed" })
        .eq("id", callLog.id);

      return new Response(
        JSON.stringify({ error: "Failed to initiate call", details: errorText }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const twilioCall = await twilioResponse.json();
    console.log(`Twilio call initiated: ${twilioCall.sid}`);

    // Update call log with Twilio SID
    await supabase
      .from("call_logs")
      .update({ twilio_call_sid: twilioCall.sid })
      .eq("id", callLog.id);

    return new Response(
      JSON.stringify({
        success: true,
        callSid: twilioCall.sid,
        callLogId: callLog.id,
        status: twilioCall.status,
        to: phoneNumber,
        from: TWILIO_PHONE_NUMBER,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in make-outbound-call function:", error);

    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
