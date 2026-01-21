// Supabase Edge Function: start-campaign
// Initiates bulk calling for a campaign

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface StartCampaignRequest {
  campaignId: string;
  batchSize?: number;
  delayBetweenCalls?: number; // milliseconds
}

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

    const { campaignId, batchSize = 10, delayBetweenCalls = 2000 }: StartCampaignRequest = await req.json();

    if (!campaignId) {
      return new Response(
        JSON.stringify({ error: "campaignId is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Starting campaign ${campaignId} with batch size ${batchSize}`);

    // Fetch campaign
    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .select("*")
      .eq("id", campaignId)
      .single();

    if (campaignError || !campaign) {
      return new Response(
        JSON.stringify({ error: "Campaign not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if campaign can be started
    if (campaign.status === "completed") {
      return new Response(
        JSON.stringify({ error: "Campaign is already completed" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch pending leads for this campaign
    const { data: campaignLeads, error: leadsError } = await supabase
      .from("campaign_leads")
      .select(`
        id,
        lead_id,
        call_status,
        leads (
          id,
          name,
          phone,
          company,
          status
        )
      `)
      .eq("campaign_id", campaignId)
      .eq("call_status", "pending")
      .limit(batchSize);

    if (leadsError) {
      console.error("Error fetching campaign leads:", leadsError);
      throw leadsError;
    }

    if (!campaignLeads || campaignLeads.length === 0) {
      // No more pending leads - mark campaign as completed
      await supabase
        .from("campaigns")
        .update({ status: "completed" })
        .eq("id", campaignId);

      return new Response(
        JSON.stringify({
          success: true,
          message: "No pending leads. Campaign marked as completed.",
          callsInitiated: 0,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update campaign status to active
    await supabase
      .from("campaigns")
      .update({ status: "active" })
      .eq("id", campaignId);

    console.log(`Found ${campaignLeads.length} pending leads to call`);

    const results: {
      leadId: string;
      leadName: string;
      phone: string;
      status: string;
      error?: string;
    }[] = [];

    // Process leads sequentially with delay between calls
    for (let i = 0; i < campaignLeads.length; i++) {
      const campaignLead = campaignLeads[i];
      const lead = campaignLead.leads as any;

      if (!lead || !lead.phone) {
        console.log(`Skipping lead ${campaignLead.lead_id}: no phone number`);
        results.push({
          leadId: campaignLead.lead_id,
          leadName: lead?.name || "Unknown",
          phone: lead?.phone || "N/A",
          status: "skipped",
          error: "No phone number",
        });
        continue;
      }

      try {
        console.log(`Initiating call to ${lead.name} (${lead.phone})`);

        // Call the make-outbound-call function
        const callResponse = await fetch(`${SUPABASE_URL}/functions/v1/make-outbound-call`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            phoneNumber: lead.phone,
            leadId: lead.id,
            campaignId: campaignId,
          }),
        });

        const callResult = await callResponse.json();

        if (callResponse.ok && callResult.success) {
          // Update campaign_leads status to 'called'
          await supabase
            .from("campaign_leads")
            .update({ call_status: "called" })
            .eq("id", campaignLead.id);

          results.push({
            leadId: lead.id,
            leadName: lead.name,
            phone: lead.phone,
            status: "initiated",
          });

          console.log(`Call initiated for ${lead.name}: ${callResult.callSid}`);
        } else {
          results.push({
            leadId: lead.id,
            leadName: lead.name,
            phone: lead.phone,
            status: "failed",
            error: callResult.error || "Unknown error",
          });

          console.error(`Failed to initiate call for ${lead.name}:`, callResult.error);
        }
      } catch (error) {
        console.error(`Error calling ${lead.name}:`, error);
        results.push({
          leadId: lead.id,
          leadName: lead.name,
          phone: lead.phone,
          status: "failed",
          error: error.message || "Internal error",
        });
      }

      // Add delay between calls (except for the last one)
      if (i < campaignLeads.length - 1 && delayBetweenCalls > 0) {
        console.log(`Waiting ${delayBetweenCalls}ms before next call...`);
        await new Promise((resolve) => setTimeout(resolve, delayBetweenCalls));
      }
    }

    const initiatedCount = results.filter((r) => r.status === "initiated").length;
    const failedCount = results.filter((r) => r.status === "failed").length;
    const skippedCount = results.filter((r) => r.status === "skipped").length;

    console.log(`Campaign batch complete: ${initiatedCount} initiated, ${failedCount} failed, ${skippedCount} skipped`);

    return new Response(
      JSON.stringify({
        success: true,
        campaignId,
        callsInitiated: initiatedCount,
        callsFailed: failedCount,
        callsSkipped: skippedCount,
        results,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in start-campaign function:", error);

    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
