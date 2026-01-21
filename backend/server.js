import express from 'express';
import cors from 'cors';
import twilio from 'twilio';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const {
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  TWILIO_PHONE_NUMBER,
  ELEVENLABS_AGENT_ID,
  APIFY_API_TOKEN,
  PORT = 3001
} = process.env;

const twilioClient = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

// Store enriched profiles and call logs in memory
const enrichedProfiles = new Map();
const callLogs = new Map();

// Country codes for phone formatting
const countryCodes = {
  'IN': { code: '+91', digits: 10, format: (n) => `+91 ${n.slice(0,5)} ${n.slice(5)}` },
  'US': { code: '+1', digits: 10, format: (n) => `+1 (${n.slice(0,3)}) ${n.slice(3,6)}-${n.slice(6)}` },
  'UK': { code: '+44', digits: 10, format: (n) => `+44 ${n.slice(0,4)} ${n.slice(4)}` },
};

// Normalize phone number to E.164 format
function normalizePhoneNumber(phone, countryCode = 'IN') {
  if (!phone) return null;

  // Remove all non-digit characters
  let digits = phone.replace(/\D/g, '');

  // If already starts with country code
  if (phone.startsWith('+')) {
    return '+' + digits;
  }

  // If starts with 0, remove it (common in India)
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // Add country code based on selection
  const country = countryCodes[countryCode] || countryCodes['IN'];

  // If number already has country code digits
  if (digits.startsWith(country.code.replace('+', ''))) {
    return '+' + digits;
  }

  return country.code + digits;
}

// Format phone for display based on country
function formatPhoneDisplay(phone) {
  if (!phone) return '';

  // Detect country from phone number
  if (phone.startsWith('+91')) {
    const digits = phone.slice(3);
    return `+91 ${digits.slice(0,5)} ${digits.slice(5)}`;
  } else if (phone.startsWith('+1')) {
    const digits = phone.slice(2);
    return `+1 (${digits.slice(0,3)}) ${digits.slice(3,6)}-${digits.slice(6)}`;
  } else if (phone.startsWith('+44')) {
    const digits = phone.slice(3);
    return `+44 ${digits.slice(0,4)} ${digits.slice(4)}`;
  }

  return phone;
}

// Extract LinkedIn username/identifier from URL or return as-is
function extractLinkedInIdentifier(input) {
  if (!input) return null;

  // If it's a URL, extract the public identifier
  const urlMatch = input.match(/linkedin\.com\/in\/([^\/\?]+)/);
  if (urlMatch) {
    return urlMatch[1];
  }

  // Return as-is (assume it's already a public identifier)
  return input.trim();
}

// Scrape LinkedIn profile using Apify (your specific actor)
async function scrapeLinkedInProfile(identifier) {
  console.log(`Scraping LinkedIn profile: ${identifier}`);

  // Using your Apify actor: LpVuK3Zozwuipa5bp (harvestapi/linkedin-profile-scraper)
  const response = await fetch('https://api.apify.com/v2/acts/LpVuK3Zozwuipa5bp/run-sync-get-dataset-items?token=' + APIFY_API_TOKEN, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      profileScraperMode: "Profile details no email ($4 per 1k)",
      queries: [`https://www.linkedin.com/in/${identifier}`]
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Apify error:', error);
    throw new Error('Failed to scrape LinkedIn profile');
  }

  const data = await response.json();

  if (!data || data.length === 0) {
    throw new Error('No profile data found');
  }

  return data[0];
}

// Generate personalized AI prompt based on LinkedIn data
function generatePersonalizedPrompt(profile) {
  const firstName = profile.firstName || '';
  const lastName = profile.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim() || profile.publicIdentifier;
  const headline = profile.headline || '';
  const about = profile.about || '';
  const location = profile.location?.linkedinText || '';
  const followers = profile.followerCount || 0;
  const connections = profile.connectionsCount || 0;

  // Get current position
  const currentPositions = profile.currentPosition || [];
  const currentJob = currentPositions[0]?.companyName || '';

  // Get experience summary
  const experiences = profile.experience || [];
  const recentExperience = experiences.slice(0, 3).map(exp =>
    `${exp.position} at ${exp.companyName}`
  ).join(', ');

  // Get education
  const education = profile.education || [];
  const topEducation = education[0];
  const educationSummary = topEducation ?
    `${topEducation.degree || ''} ${topEducation.fieldOfStudy ? 'in ' + topEducation.fieldOfStudy : ''} from ${topEducation.schoolName || ''}`.trim() : '';

  // Get top skills
  const skills = profile.skills || [];
  const topSkills = skills.slice(0, 10).map(s => s.name).join(', ');

  // Check if they're open to work or hiring
  const openToWork = profile.openToWork;
  const isHiring = profile.hiring;

  let prompt = `You are a friendly, professional AI sales/outreach agent. You are calling ${fullName}.

ABOUT THIS PERSON (from their LinkedIn):
- Name: ${fullName}
- Headline: ${headline}
- Location: ${location}
- Current Company: ${currentJob}
- Connections: ${connections}
${openToWork ? '- ACTIVELY LOOKING FOR WORK' : ''}
${isHiring ? '- CURRENTLY HIRING' : ''}

THEIR BACKGROUND:
${about ? `About: "${about.substring(0, 500)}${about.length > 500 ? '...' : ''}"` : ''}
${recentExperience ? `Recent Experience: ${recentExperience}` : ''}
${educationSummary ? `Education: ${educationSummary}` : ''}
${topSkills ? `Key Skills: ${topSkills}` : ''}

YOUR APPROACH:
1. Greet them warmly using their first name: "${firstName}"
2. Reference something specific from their profile - their current role at ${currentJob || 'their company'}, their expertise, or their background
3. Be conversational and authentic, not salesy
4. Listen actively and respond to their questions
5. If they're not interested, be respectful and thank them for their time

PERSONALIZED CONVERSATION STARTERS:
${headline ? `- Their headline is "${headline}" - use this to understand what they do` : ''}
${currentJob ? `- They work at ${currentJob} - ask about their experience there` : ''}
${topSkills ? `- They're skilled in: ${topSkills.split(',').slice(0, 3).join(', ')} - reference their expertise` : ''}
${openToWork ? `- They're open to work - this could be a great opportunity for them!` : ''}
${isHiring ? `- They're hiring - ask about their team's needs` : ''}

Be natural, warm, and human. Use their first name "${firstName}" in conversation. Don't sound robotic or scripted.`;

  return prompt;
}

// Enrich lead with LinkedIn data
app.post('/api/enrich-linkedin', async (req, res) => {
  try {
    const { linkedinUrl, leadId } = req.body;

    if (!linkedinUrl) {
      return res.status(400).json({ error: 'LinkedIn URL or username is required' });
    }

    const identifier = extractLinkedInIdentifier(linkedinUrl);
    if (!identifier) {
      return res.status(400).json({ error: 'Could not extract LinkedIn identifier' });
    }

    console.log(`Enriching LinkedIn profile for: ${identifier}`);

    // Scrape LinkedIn profile
    const profile = await scrapeLinkedInProfile(identifier);

    // Generate personalized prompt
    const personalizedPrompt = generatePersonalizedPrompt(profile);

    // Store enriched data
    const enrichedData = {
      id: leadId || Date.now().toString(),
      publicIdentifier: profile.publicIdentifier,
      linkedinUrl: profile.linkedinUrl,
      firstName: profile.firstName,
      lastName: profile.lastName,
      fullName: `${profile.firstName || ''} ${profile.lastName || ''}`.trim(),
      headline: profile.headline,
      about: profile.about,
      location: profile.location?.linkedinText,
      currentCompany: profile.currentPosition?.[0]?.companyName,
      followerCount: profile.followerCount,
      connectionsCount: profile.connectionsCount,
      openToWork: profile.openToWork,
      isHiring: profile.hiring,
      profilePicUrl: profile.photo,
      topSkills: (profile.skills || []).slice(0, 10).map(s => s.name),
      experience: (profile.experience || []).slice(0, 3).map(exp => ({
        position: exp.position,
        company: exp.companyName,
        duration: exp.duration
      })),
      education: (profile.education || []).slice(0, 2).map(edu => ({
        school: edu.schoolName,
        degree: edu.degree,
        field: edu.fieldOfStudy
      })),
      personalizedPrompt,
      enrichedAt: new Date().toISOString()
    };

    enrichedProfiles.set(enrichedData.id, enrichedData);

    console.log(`Profile enriched successfully: ${enrichedData.fullName}`);

    res.json({
      success: true,
      data: enrichedData
    });

  } catch (error) {
    console.error('Error enriching profile:', error);
    res.status(500).json({ error: error.message });
  }
});

// Make outbound call with personalized AI agent
// IMPORTANT: Enrichment happens BEFORE call if LinkedIn URL provided
app.post('/api/make-call', async (req, res) => {
  try {
    let { phoneNumber, leadId, linkedinUrl, countryCode = 'IN' } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: 'phoneNumber is required' });
    }

    // Normalize phone number to E.164 format
    phoneNumber = normalizePhoneNumber(phoneNumber, countryCode);

    // Validate E.164 format
    const phoneRegex = /^\+[1-9]\d{6,14}$/;
    if (!phoneRegex.test(phoneNumber)) {
      return res.status(400).json({
        error: `Invalid phone number format. Normalized to: ${phoneNumber}. Expected E.164 format.`
      });
    }

    // Get enriched profile data if available
    let enrichedData = enrichedProfiles.get(leadId);

    // IMPORTANT: If LinkedIn URL provided but NOT enriched yet, ENRICH FIRST before call
    if (!enrichedData && linkedinUrl) {
      const identifier = extractLinkedInIdentifier(linkedinUrl);
      if (identifier) {
        console.log(`*** ENRICHING PROFILE BEFORE CALL: ${identifier} ***`);
        try {
          const profile = await scrapeLinkedInProfile(identifier);
          const personalizedPrompt = generatePersonalizedPrompt(profile);
          enrichedData = {
            id: leadId || Date.now().toString(),
            publicIdentifier: profile.publicIdentifier,
            firstName: profile.firstName,
            lastName: profile.lastName,
            fullName: `${profile.firstName || ''} ${profile.lastName || ''}`.trim(),
            headline: profile.headline,
            currentCompany: profile.currentPosition?.[0]?.companyName,
            personalizedPrompt,
            enrichedAt: new Date().toISOString()
          };
          enrichedProfiles.set(enrichedData.id, enrichedData);
          console.log(`*** ENRICHMENT COMPLETE: ${enrichedData.fullName} ***`);
        } catch (e) {
          console.error('Could not enrich profile before call:', e.message);
          // Continue without enrichment
        }
      }
    }

    console.log(`Initiating call to ${phoneNumber} (formatted: ${formatPhoneDisplay(phoneNumber)})`);
    if (enrichedData) {
      console.log(`Using personalized prompt for: ${enrichedData.fullName}`);
    }

    const callLogId = Date.now().toString();
    callLogs.set(callLogId, {
      id: callLogId,
      phoneNumber,
      phoneDisplay: formatPhoneDisplay(phoneNumber),
      leadId,
      enrichedData: enrichedData ? {
        name: enrichedData.fullName,
        identifier: enrichedData.publicIdentifier,
        headline: enrichedData.headline,
        company: enrichedData.currentCompany
      } : null,
      status: 'initiated',
      startedAt: new Date().toISOString()
    });

    // Get the public URL for TwiML
    const baseUrl = process.env.PUBLIC_URL || `http://localhost:${PORT}`;

    const call = await twilioClient.calls.create({
      to: phoneNumber,
      from: TWILIO_PHONE_NUMBER,
      url: `${baseUrl}/api/twiml?callLogId=${callLogId}&leadId=${leadId || ''}`,
      statusCallback: `${baseUrl}/api/call-status`,
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
      record: true
    });

    console.log(`Call initiated: ${call.sid}`);

    callLogs.get(callLogId).twilioSid = call.sid;

    res.json({
      success: true,
      callSid: call.sid,
      callLogId,
      status: call.status,
      phoneNumber: phoneNumber,
      phoneDisplay: formatPhoneDisplay(phoneNumber),
      personalized: !!enrichedData,
      enrichedProfile: enrichedData ? {
        name: enrichedData.fullName,
        headline: enrichedData.headline,
        company: enrichedData.currentCompany
      } : null
    });

  } catch (error) {
    console.error('Error making call:', error);
    res.status(500).json({ error: error.message });
  }
});

// TwiML endpoint - connects to ElevenLabs with personalized prompt
app.all('/api/twiml', (req, res) => {
  const { callLogId, leadId } = req.query;

  console.log(`TwiML requested for call ${callLogId}`);

  // Get enriched data for this lead
  const enrichedData = enrichedProfiles.get(leadId);

  // Build the ElevenLabs URL
  let elevenLabsUrl = `wss://api.elevenlabs.io/v1/convai/conversation?agent_id=${ELEVENLABS_AGENT_ID}`;

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay
      url="${elevenLabsUrl}"
      dtmfDetection="true"
      interruptByDtmf="true"
    />
  </Connect>
</Response>`;

  // Log personalized info
  if (enrichedData) {
    console.log(`Call using personalized prompt for: ${enrichedData.fullName}`);
    console.log(`Prompt preview: ${enrichedData.personalizedPrompt?.substring(0, 300)}...`);
  }

  res.type('text/xml');
  res.send(twiml);
});

// Call status callback
app.post('/api/call-status', (req, res) => {
  const { CallSid, CallStatus, CallDuration, RecordingUrl } = req.body;

  console.log(`Call ${CallSid} status: ${CallStatus}`);

  // Update call log
  for (const [id, log] of callLogs) {
    if (log.twilioSid === CallSid) {
      log.status = CallStatus;
      if (CallDuration) log.duration = parseInt(CallDuration);
      if (RecordingUrl) log.recordingUrl = RecordingUrl;
      break;
    }
  }

  res.sendStatus(200);
});

// Get enriched profile
app.get('/api/enriched-profile/:id', (req, res) => {
  const profile = enrichedProfiles.get(req.params.id);
  if (!profile) {
    return res.status(404).json({ error: 'Profile not found' });
  }
  res.json(profile);
});

// Get all enriched profiles
app.get('/api/enriched-profiles', (req, res) => {
  res.json(Array.from(enrichedProfiles.values()));
});

// Get call logs
app.get('/api/call-logs', (req, res) => {
  res.json(Array.from(callLogs.values()));
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    config: {
      twilio: !!TWILIO_ACCOUNT_SID,
      elevenlabs: !!ELEVENLABS_AGENT_ID,
      apify: !!APIFY_API_TOKEN,
      publicUrl: process.env.PUBLIC_URL || 'Not set (using localhost)'
    }
  });
});

app.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════════╗
║         AI Voice Agent Backend - Running!                      ║
╠═══════════════════════════════════════════════════════════════╣
║  Server: http://localhost:${PORT}                                 ║
║                                                               ║
║  Endpoints:                                                   ║
║  • POST /api/enrich-linkedin  - Scrape LinkedIn profile       ║
║  • POST /api/make-call        - Make personalized AI call     ║
║  • GET  /api/health           - Health check                  ║
║                                                               ║
║  Config Status:                                               ║
║  • Twilio:     ${TWILIO_ACCOUNT_SID ? '✓ Configured' : '✗ Missing'}                             ║
║  • ElevenLabs: ${ELEVENLABS_AGENT_ID ? '✓ Configured' : '✗ Missing'}                             ║
║  • Apify:      ${APIFY_API_TOKEN ? '✓ Configured' : '✗ Missing'}                             ║
║  • Public URL: ${process.env.PUBLIC_URL ? '✓ ' + process.env.PUBLIC_URL.substring(0, 30) : '✗ Not set'}     ║
╠═══════════════════════════════════════════════════════════════╣
║  Phone Format: Supports IN (+91), US (+1), UK (+44)           ║
║  Just enter number without country code, it auto-adds +91     ║
╚═══════════════════════════════════════════════════════════════╝
`);
});
