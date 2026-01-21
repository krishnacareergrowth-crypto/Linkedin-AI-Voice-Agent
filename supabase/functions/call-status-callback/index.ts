// Supabase Edge Function: call-status-callback
// Receives Twilio webhook callbacks for call status updates

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Missing Supabase environment variables");
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Parse form data from Twilio webhook
    const formData = await req.formData();
    const params: Record<string, string> = {};

    for (const [key, value] of formData.entries()) {
      params[key] = value.toString();
    }

    console.log("Twilio callback received:", params);

    const {
      CallSid,
      CallStatus,
      CallDuration,
      RecordingUrl,
      RecordingSid,
      RecordingStatus,
      To,
      From,
    } = params;

    if (!CallSid) {
      console.log("No CallSid provided, skipping");
      return new Response("OK", { status: 200 });
    }

    // Handle recording status callback
    if (RecordingSid && RecordingStatus) {
      console.log(`Recording ${RecordingSid} status: ${RecordingStatus}`);

      if (RecordingStatus === "completed" && RecordingUrl) {
        // Update call log with recording URL
        const { error } = await supabase
          .from("call_logs")
          .update({ recording_url: RecordingUrl })
          .eq("twilio_call_sid", CallSid);

        if (error) {
          console.error("Error updating recording URL:", error);
        } else {
          console.log(`Recording URL updated for call ${CallSid}`);
        }
      }

      return new Response("OK", { status: 200 });
    }

    // Handle call status callback
    if (CallStatus) {
      console.log(`Call ${CallSid} status: ${CallStatus}`);

      // Map Twilio status to our status
      let dbStatus: string;
      switch (CallStatus) {
        case "queued":
        case "ringing":
        case "initiated":
          dbStatus = "initiated";
          break;
        case "in-progress":
          dbStatus = "in_progress";
          break;
        case "completed":
          dbStatus = "completed";
          break;
        case "busy":
        case "no-answer":
        case "canceled":
        case "failed":
          dbStatus = "failed";
          break;
        default:
          dbStatus = "initiated";
      }

      const updateData: Record<string, unknown> = {
        status: dbStatus,
      };

      // Add duration if call is completed
      if (CallStatus === "completed" && CallDuration) {
        updateData.duration_seconds = parseInt(CallDuration, 10);
        updateData.ended_at = new Date().toISOString();
      }

      // Add ended_at for failed/canceled calls
      if (["busy", "no-answer", "canceled", "failed"].includes(CallStatus)) {
        updateData.ended_at = new Date().toISOString();
      }

      // Update call log
      const { data: callLog, error } = await supabase
        .from("call_logs")
        .update(updateData)
        .eq("twilio_call_sid", CallSid)
        .select()
        .single();

      if (error) {
        // Try finding by phone number if CallSid match failed
        console.log(`CallSid match failed, trying phone number: ${To}`);

        if (To) {
          const { error: phoneError } = await supabase
            .from("call_logs")
            .update(updateData)
            .eq("phone_number", To)
            .is("twilio_call_sid", null)
            .order("created_at", { ascending: false })
            .limit(1);

          if (phoneError) {
            console.error("Error updating call log by phone:", phoneError);
          }
        }
      } else {
        console.log(`Call log updated for ${CallSid}: ${dbStatus}`);

        // If call failed, update campaign_leads status
        if (dbStatus === "failed" && callLog?.campaign_id && callLog?.lead_id) {
          await supabase
            .from("campaign_leads")
            .update({ call_status: "completed" })
            .eq("campaign_id", callLog.campaign_id)
            .eq("lead_id", callLog.lead_id);
        }
      }
    }

    // Twilio expects a 200 response
    return new Response("OK", { status: 200 });
  } catch (error) {
    console.error("Error in call-status-callback function:", error);

    // Still return 200 to prevent Twilio from retrying
    return new Response("OK", { status: 200 });
  }
});
