// Supabase Edge Function: enrich-lead
// Enriches lead data using LinkedIn profile via Apify

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface EnrichLeadRequest {
  leadId: string;
  linkedinUrl: string;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const APIFY_API_KEY = Deno.env.get("APIFY_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!APIFY_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Missing required environment variables");
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { leadId, linkedinUrl }: EnrichLeadRequest = await req.json();

    if (!leadId || !linkedinUrl) {
      return new Response(
        JSON.stringify({ error: "leadId and linkedinUrl are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate LinkedIn URL
    if (!linkedinUrl.includes("linkedin.com/in/")) {
      return new Response(
        JSON.stringify({ error: "Invalid LinkedIn URL format" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update lead status to 'enriching'
    await supabase
      .from("leads")
      .update({ enrichment_status: "enriching" })
      .eq("id", leadId);

    console.log(`Starting LinkedIn enrichment for lead ${leadId}: ${linkedinUrl}`);

    // Start Apify actor run
    // Actor ID: 2SyF0bVxmgGr8IVCZ (LinkedIn Profile Scraper)
    const actorRunResponse = await fetch(
      `https://api.apify.com/v2/acts/2SyF0bVxmgGr8IVCZ/runs?token=${APIFY_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileUrls: [linkedinUrl],
        }),
      }
    );

    if (!actorRunResponse.ok) {
      const errorText = await actorRunResponse.text();
      console.error("Apify actor start failed:", errorText);

      await supabase
        .from("leads")
        .update({ enrichment_status: "failed" })
        .eq("id", leadId);

      return new Response(
        JSON.stringify({ error: "Failed to start LinkedIn scraper", details: errorText }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const runData = await actorRunResponse.json();
    const runId = runData.data.id;
    const datasetId = runData.data.defaultDatasetId;

    console.log(`Apify run started: ${runId}, dataset: ${datasetId}`);

    // Poll for completion (max 30 attempts, 1 second apart)
    let attempts = 0;
    let runStatus = "RUNNING";

    while (attempts < 30 && runStatus === "RUNNING") {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      attempts++;

      const statusResponse = await fetch(
        `https://api.apify.com/v2/actor-runs/${runId}?token=${APIFY_API_KEY}`
      );
      const statusData = await statusResponse.json();
      runStatus = statusData.data.status;

      console.log(`Poll attempt ${attempts}: status = ${runStatus}`);
    }

    if (runStatus !== "SUCCEEDED") {
      console.error(`Apify run did not succeed. Final status: ${runStatus}`);

      await supabase
        .from("leads")
        .update({ enrichment_status: "failed" })
        .eq("id", leadId);

      return new Response(
        JSON.stringify({ error: "LinkedIn scraper did not complete successfully", status: runStatus }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch results from dataset
    const datasetResponse = await fetch(
      `https://api.apify.com/v2/datasets/${datasetId}/items?token=${APIFY_API_KEY}`
    );
    const datasetItems = await datasetResponse.json();

    if (!datasetItems || datasetItems.length === 0) {
      console.error("No data returned from LinkedIn scraper");

      await supabase
        .from("leads")
        .update({ enrichment_status: "failed" })
        .eq("id", leadId);

      return new Response(
        JSON.stringify({ error: "No LinkedIn data found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const linkedinData = datasetItems[0];
    console.log("LinkedIn data retrieved successfully");

    // Prepare update data
    const updateData: Record<string, unknown> = {
      linkedin_data: linkedinData,
      enrichment_status: "enriched",
    };

    // Extract company name if available
    if (linkedinData.companyName) {
      updateData.company = linkedinData.companyName;
    } else if (linkedinData.experience && linkedinData.experience.length > 0) {
      // Try to get company from first experience entry
      const currentJob = linkedinData.experience[0];
      if (currentJob.companyName) {
        updateData.company = currentJob.companyName;
      }
    }

    // Update lead with enriched data
    const { error: updateError } = await supabase
      .from("leads")
      .update(updateData)
      .eq("id", leadId);

    if (updateError) {
      console.error("Failed to update lead:", updateError);
      throw updateError;
    }

    console.log(`Lead ${leadId} enriched successfully`);

    return new Response(
      JSON.stringify({
        success: true,
        leadId,
        enrichedData: {
          name: linkedinData.fullName,
          headline: linkedinData.headline,
          company: updateData.company || null,
          location: linkedinData.addressWithCountry,
          about: linkedinData.about,
          experienceCount: linkedinData.experience?.length || 0,
          educationCount: linkedinData.education?.length || 0,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in enrich-lead function:", error);

    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
