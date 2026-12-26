/**
 * Pixora AI — Centralized Provider Registry & Image Generation Service
 *
 * Single source of truth for all five providers:
 *   1. cloudflare  — Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell)
 *   2. flux        — FLUX via fal.ai Queue API
 *   3. leonardo    — Leonardo AI official REST API v1
 *   4. openai      — OpenAI GPT Image API (replaces retired DALL·E 3)
 *   5. midjourney  — Honestly marked Unsupported API (no official public API)
 *
 * Standardized honest connection states:
 *   - connected           : "Connected"
 *   - unverified          : "Unverified"
 *   - api_key_missing     : "Missing API Key"
 *   - auth_failed         : "Authentication Failed"
 *   - quota_exhausted     : "Quota Exhausted"
 *   - service_unavailable : "Service Unavailable"
 *   - unsupported_api     : "Unsupported API"
 */

const axios = require('axios');

const DEFAULT_CLOUDFLARE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const DEFAULT_FAL_MODEL = 'fal-ai/flux/dev';
const DEFAULT_LEONARDO_MODEL_ID = 'b24e16ff-06e3-43eb-8d33-4416c2d75876'; // Leonardo Lightning XL
const DEFAULT_OPENAI_MODEL = 'gpt-image-2.5-flare';

const HTTP_TIMEOUT_MS = 30000;
const AUTH_CHECK_TIMEOUT_MS = 10000;
const POLL_INTERVAL_MS = 2000;
const MAX_POLL_DURATION_MS = 120000;
const STATUS_CACHE_TTL_MS = 60 * 1000;

// In-memory verification cache (stores ONLY safe status metadata, never keys)
const verificationCache = new Map();

const ALLOWED_STYLES = {
  Realistic: 'photorealistic, ultra-detailed, natural lighting, sharp focus, crisp texture, DSLR photography',
  Cinematic: 'cinematic film still, dramatic atmospheric lighting, anamorphic lens depth of field, rich color grading',
  Anime: 'high-quality anime illustration, expressive linework, vibrant cel shading, studio-grade composition',
  'Digital Art': 'polished digital concept art, intricate brushwork, dynamic composition, rich atmosphere',
  '3D Render': 'octane 3D render, physically based materials, volumetric lighting, smooth global illumination',
  Fantasy: 'epic fantasy artwork, ethereal glowing atmosphere, ornate imaginative details, painterly depth',
  Minimalist: 'minimalist modern aesthetic, clean geometric composition, refined color palette, generous negative space',
  Watercolor: 'delicate watercolor painting, soft pigment washes, textured cold-press paper grain grain, organic edges',
  'Oil Painting': 'rich oil painting on canvas, expressive impasto brushstrokes, classical chiaroscuro lighting, painterly warmth',
  Cyberpunk: 'cyberpunk aesthetic, rain-slick neon reflections, holographic signage, moody nocturnal atmosphere',
  Portrait: 'editorial studio portrait, soft flattering key light, crisp eye detail, shallow depth of field',
  Architecture: 'architectural photography, balanced perspective, dramatic daylight and shadows, refined materials',
  Landscape: 'sweeping scenic landscape photography, golden hour atmosphere, rich depth layers, vivid natural detail',
  'Concept Art': 'AAA game and film concept art, bold visual storytelling, atmospheric perspective, refined silhouette'
};

// Fix tiny typo in Watercolor modifier cleanly below if needed
ALLOWED_STYLES.Watercolor = 'delicate watercolor painting, soft pigment washes, textured cold-press paper grain, organic edges';

const ASPECT_RATIO_CATALOG = [
  { value: '1:1', label: '1:1 Square', short: '1:1', sub: 'Square', w: 20, h: 20 },
  { value: '16:9', label: '16:9 Landscape', short: '16:9', sub: 'Landscape', w: 28, h: 16 },
  { value: '9:16', label: '9:16 Portrait', short: '9:16', sub: 'Portrait', w: 14, h: 24 },
  { value: '4:3', label: '4:3 Classic', short: '4:3', sub: 'Classic', w: 24, h: 18 },
  { value: '3:4', label: '3:4 Vertical', short: '3:4', sub: 'Vertical', w: 17, h: 23 }
];

const VALID_ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2'];

const CLOUDFLARE_QUALITY_STEPS = {
  fast: 4,
  balanced: 6,
  high: 8
};

const FAL_IMAGE_SIZES = {
  '1:1': 'square_hd',
  '16:9': 'landscape_16_9',
  '9:16': 'portrait_16_9',
  '4:3': 'landscape_4_3',
  '3:4': 'portrait_4_3',
  '3:2': { width: 1248, height: 832 }
};

const FAL_QUALITY_STEPS = {
  standard: { steps: 20 },
  balanced: { steps: 28 },
  high: { steps: 36 }
};

const LEONARDO_DIMENSIONS = {
  standard: {
    '1:1': { width: 1024, height: 1024 },
    '16:9': { width: 1152, height: 648 },
    '9:16': { width: 648, height: 1152 },
    '4:3': { width: 1024, height: 768 },
    '3:4': { width: 768, height: 1024 },
    '3:2': { width: 1080, height: 720 }
  },
  high: {
    '1:1': { width: 1024, height: 1024 },
    '16:9': { width: 1344, height: 768 },
    '9:16': { width: 768, height: 1344 },
    '4:3': { width: 1152, height: 896 },
    '3:4': { width: 896, height: 1152 },
    '3:2': { width: 1248, height: 832 }
  }
};

const OPENAI_IMAGE_SIZES = {
  '1:1': '1024x1024',
  '16:9': '1536x864',
  '9:16': '864x1536',
  '4:3': '1280x960',
  '3:4': '960x1280',
  '3:2': '1344x896'
};

const OPENAI_ALLOWED_QUALITIES = ['auto', 'low', 'medium', 'high'];

const STATUS_LABELS = {
  connected: 'Connected',
  unverified: 'Unverified',
  api_key_missing: 'Missing API Key',
  auth_failed: 'Authentication Failed',
  quota_exhausted: 'Quota Exhausted',
  service_unavailable: 'Service Unavailable',
  unsupported_api: 'Unsupported API'
};

class ProviderError extends Error {
  constructor(message, statusCode = 500, code = 'PROVIDER_ERROR', state = null) {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = statusCode;
    this.code = code;
    this.state = state;
  }
}

function hasEnvKey(envName) {
  const value = process.env[envName];
  return typeof value === 'string' && value.trim().length > 0;
}

function getEnvTrimmed(envName, fallback = '') {
  const value = process.env[envName];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function recordProviderState(providerId, state, message, source = 'live-check') {
  verificationCache.set(providerId, {
    state,
    statusLabel: STATUS_LABELS[state] || 'Service Unavailable',
    message,
    source,
    checkedAt: new Date().toISOString(),
    expiresAt: Date.now() + STATUS_CACHE_TTL_MS
  });
}

function getCachedState(providerId) {
  const entry = verificationCache.get(providerId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    verificationCache.delete(providerId);
    return null;
  }
  return entry;
}

/**
 * Centralized provider registry — single source of truth for both backend & frontend.
 */
function getProviderDefinitions() {
  const falEnvModel = getEnvTrimmed('FAL_FLUX_MODEL', DEFAULT_FAL_MODEL);
  const leoEnvModel = getEnvTrimmed('LEONARDO_MODEL_ID', DEFAULT_LEONARDO_MODEL_ID);
  const openaiEnvModel = getEnvTrimmed('OPENAI_IMAGE_MODEL', DEFAULT_OPENAI_MODEL);

  const falModels = [
    { id: 'fal-ai/flux/dev', label: 'FLUX.1 [dev] (Balanced)' },
    { id: 'fal-ai/flux/schnell', label: 'FLUX.1 [schnell] (Fast)' }
  ];
  if (falEnvModel && !falModels.some((m) => m.id === falEnvModel)) {
    falModels.unshift({ id: falEnvModel, label: falEnvModel });
  }

  const leoModels = [
    { id: 'b24e16ff-06e3-43eb-8d33-4416c2d75876', label: 'Leonardo Lightning XL (Fast)' },
    { id: 'aa77f04e-3eec-4034-9c07-d0f619684628', label: 'Leonardo Kino XL (Cinematic)' }
  ];
  if (leoEnvModel && !leoModels.some((m) => m.id === leoEnvModel)) {
    leoModels.unshift({ id: leoEnvModel, label: `Custom (${leoEnvModel.slice(0, 8)}…)` });
  }

  const openaiModels = [
    { id: 'gpt-image-2.5-flare', label: 'GPT Image 2.5 Flare (Fast)' },
    { id: 'gpt-image-2.5-sunburst', label: 'GPT Image 2.5 Sunburst (Precision)' }
  ];
  if (openaiEnvModel && !openaiModels.some((m) => m.id === openaiEnvModel)) {
    openaiModels.unshift({ id: openaiEnvModel, label: openaiEnvModel });
  }

  return [
    {
      id: 'cloudflare',
      name: 'Cloudflare Workers AI',
      vendor: 'Cloudflare · Black Forest Labs',
      model: DEFAULT_CLOUDFLARE_MODEL,
      defaultModel: DEFAULT_CLOUDFLARE_MODEL,
      models: [{ id: DEFAULT_CLOUDFLARE_MODEL, label: 'FLUX.1 [schnell] (Edge)' }],
      description: 'Ultra-fast edge inference running FLUX.1 [schnell] directly on Cloudflare Workers AI with validated Base64 JPEG output.',
      implemented: true,
      envVar: 'CLOUDFLARE_ACCOUNT_ID & CLOUDFLARE_API_TOKEN',
      requiredEnvVars: ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'],
      docsUrl: 'https://dash.cloudflare.com/',
      apiBadge: 'Workers AI REST',
      features: ['Fast Edge Inference', 'Steps Control (4–8)', 'Base64 Output'],
      supportsNegativePrompt: false,
      negativePromptNote: 'Cloudflare FLUX.1 [schnell] does not accept a native negative_prompt parameter.',
      supportsAspectRatio: false,
      aspectRatioNote: 'FLUX.1 [schnell] on Cloudflare Workers AI always outputs 1:1 square images (custom dimensions are not supported by this endpoint).',
      supportsQuality: true,
      qualityLabel: 'Generation Speed / Steps',
      qualityOptions: [
        { value: 'fast', label: 'Fast (4 steps)' },
        { value: 'balanced', label: 'Balanced (6 steps)' },
        { value: 'high', label: 'High Detail (8 steps)' }
      ],
      defaultQuality: 'fast',
      maxImages: 1,
      imageCountNote: 'This Cloudflare endpoint generates 1 image per request.',
      aspectRatios: ['1:1']
    },
    {
      id: 'flux',
      name: 'FLUX',
      vendor: 'Black Forest Labs via fal.ai',
      model: falEnvModel,
      defaultModel: falEnvModel,
      models: falModels,
      description: 'Photorealistic, prompt-faithful generation powered by fal.ai’s asynchronous persistent Queue API.',
      implemented: true,
      envVar: 'FAL_KEY',
      requiredEnvVars: ['FAL_KEY'],
      docsUrl: 'https://fal.ai/dashboard/keys',
      apiBadge: 'fal.ai Queue API',
      features: ['Async Queue', 'Multiple Aspect Ratios', 'Up to 4 Images'],
      supportsNegativePrompt: false,
      negativePromptNote: 'Base FLUX endpoints on fal.ai focus on positive prompting; negative prompts are not a native parameter.',
      supportsAspectRatio: true,
      aspectRatioNote: null,
      supportsQuality: true,
      qualityLabel: 'Inference Steps',
      qualityOptions: [
        { value: 'standard', label: 'Standard (20 steps)' },
        { value: 'balanced', label: 'Balanced (28 steps)' },
        { value: 'high', label: 'High Detail (36 steps)' }
      ],
      defaultQuality: 'balanced',
      maxImages: 4,
      imageCountNote: null,
      aspectRatios: VALID_ASPECT_RATIOS
    },
    {
      id: 'leonardo',
      name: 'Leonardo AI',
      vendor: 'Leonardo Interactive',
      model: leoModels.find((m) => m.id === leoEnvModel)?.label || 'Leonardo Lightning XL',
      defaultModel: leoEnvModel,
      models: leoModels,
      description: 'Official REST API v1 featuring native negative-prompt support, async job polling, and artistic models.',
      implemented: true,
      envVar: 'LEONARDO_API_KEY',
      requiredEnvVars: ['LEONARDO_API_KEY'],
      docsUrl: 'https://app.leonardo.ai/api-access',
      apiBadge: 'REST API v1',
      features: ['Native Negative Prompt', 'Async Polling', 'Up to 4 Images'],
      supportsNegativePrompt: true,
      negativePromptNote: 'Supported natively by Leonardo AI REST API v1.',
      supportsAspectRatio: true,
      aspectRatioNote: null,
      supportsQuality: true,
      qualityLabel: 'Resolution Tier',
      qualityOptions: [
        { value: 'standard', label: 'Standard Resolution' },
        { value: 'high', label: 'High Resolution' }
      ],
      defaultQuality: 'standard',
      maxImages: 4,
      imageCountNote: null,
      aspectRatios: VALID_ASPECT_RATIOS
    },
    {
      id: 'openai',
      name: 'OpenAI GPT Image',
      vendor: 'OpenAI (Replaces retired DALL·E 3)',
      model: openaiEnvModel,
      defaultModel: openaiEnvModel,
      models: openaiModels,
      description: 'OpenAI’s current GPT Image API replacing retired DALL·E 3 (May 12, 2026). Supports URL and Base64 PNG output.',
      implemented: true,
      replaces: 'DALL·E 3',
      billingNote: 'Note: A ChatGPT consumer subscription does not include OpenAI API access or credits. API usage requires separate billing on platform.openai.com.',
      envVar: 'OPENAI_API_KEY',
      requiredEnvVars: ['OPENAI_API_KEY'],
      docsUrl: 'https://platform.openai.com/api-keys',
      apiBadge: 'Images API',
      features: ['Quality Tiers', 'URL / Base64 PNG', 'Up to 4 Images'],
      supportsNegativePrompt: false,
      negativePromptNote: 'OpenAI’s GPT Image API does not expose a native negative_prompt field.',
      supportsAspectRatio: true,
      aspectRatioNote: null,
      supportsQuality: true,
      qualityLabel: 'Rendering Quality',
      qualityOptions: [
        { value: 'auto', label: 'Auto' },
        { value: 'low', label: 'Low (Fast)' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High Detail' }
      ],
      defaultQuality: 'medium',
      maxImages: 4,
      imageCountNote: null,
      aspectRatios: VALID_ASPECT_RATIOS
    },
    {
      id: 'midjourney',
      name: 'Midjourney',
      vendor: 'Midjourney Inc.',
      model: 'Not available',
      defaultModel: null,
      models: [],
      description: 'No supported API connection available. Midjourney does not provide an official public REST API and prohibits unofficial automation.',
      implemented: false,
      envVar: null,
      requiredEnvVars: [],
      docsUrl: null,
      apiBadge: 'Unsupported API',
      features: ['Status Only', 'No Official API'],
      unavailableReason: 'No supported API connection available. Midjourney does not offer an official public API, and its Terms of Service prohibit automated scraping or unofficial bot wrappers. Pixora AI never fakes Midjourney results.',
      supportsNegativePrompt: false,
      supportsAspectRatio: false,
      aspectRatioNote: null,
      supportsQuality: false,
      qualityLabel: 'Quality',
      qualityOptions: [],
      defaultQuality: null,
      maxImages: 0,
      imageCountNote: null,
      aspectRatios: []
    }
  ];
}

function getProviderDefinition(providerId) {
  return getProviderDefinitions().find((p) => p.id === providerId) || null;
}

/**
 * Extracts a short, sanitized error message without risking credential leakage.
 */
function extractSafeApiMessage(data) {
  if (!data || typeof data !== 'object') return null;
  let candidate = null;
  if (Array.isArray(data.errors) && data.errors[0]?.message) candidate = data.errors[0].message;
  else if (typeof data.error?.message === 'string') candidate = data.error.message;
  else if (typeof data.error === 'string') candidate = data.error;
  else if (typeof data.detail === 'string') candidate = data.detail;
  else if (typeof data.message === 'string') candidate = data.message;

  if (!candidate) return null;
  const accountId = getEnvTrimmed('CLOUDFLARE_ACCOUNT_ID');
  let cleaned = candidate
    .replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[redacted]')
    .replace(/cfat_[a-zA-Z0-9_-]{8,}/g, '[redacted]')
    .replace(/Key\s+[a-zA-Z0-9:_-]{8,}/gi, 'Key [redacted]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]{8,}/gi, 'Bearer [redacted]');
  if (accountId && accountId.length >= 8) {
    cleaned = cleaned.split(accountId).join('[account]');
  }
  return cleaned.trim().slice(0, 200) || null;
}

/**
 * Zero-cost, read-only authentication & model availability check.
 */
async function probeProviderAuth(providerId) {
  if (providerId === 'midjourney') {
    return {
      state: 'unsupported_api',
      statusLabel: STATUS_LABELS.unsupported_api,
      message: 'No supported API connection available.',
      source: 'policy',
      checkedAt: new Date().toISOString()
    };
  }

  if (providerId === 'cloudflare') {
    const accountId = getEnvTrimmed('CLOUDFLARE_ACCOUNT_ID');
    const apiToken = getEnvTrimmed('CLOUDFLARE_API_TOKEN');
    const missing = [];
    if (!accountId) missing.push('CLOUDFLARE_ACCOUNT_ID');
    if (!apiToken) missing.push('CLOUDFLARE_API_TOKEN');

    if (missing.length > 0) {
      verificationCache.delete('cloudflare');
      return {
        state: 'api_key_missing',
        statusLabel: STATUS_LABELS.api_key_missing,
        message: `Missing in backend .env: ${missing.join(', ')}.`,
        source: 'config',
        checkedAt: new Date().toISOString()
      };
    }

    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(accountId)) {
      recordProviderState('cloudflare', 'auth_failed', 'CLOUDFLARE_ACCOUNT_ID format appears invalid.', 'config');
      return verificationCache.get('cloudflare');
    }

    try {
      const res = await axios.get(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search?search=flux-1-schnell`,
        {
          headers: { Authorization: `Bearer ${apiToken}`, Accept: 'application/json' },
          timeout: AUTH_CHECK_TIMEOUT_MS,
          validateStatus: () => true
        }
      );

      if (res.status === 200 && res.data?.success === true && Array.isArray(res.data?.result)) {
        const hasModel = res.data.result.some((m) => m?.name === DEFAULT_CLOUDFLARE_MODEL);
        if (hasModel) {
          recordProviderState(
            'cloudflare',
            'connected',
            `Cloudflare accepted your token and confirmed ${DEFAULT_CLOUDFLARE_MODEL} is available.`,
            'auth-probe'
          );
        } else {
          recordProviderState(
            'cloudflare',
            'service_unavailable',
            `Cloudflare authenticated successfully, but ${DEFAULT_CLOUDFLARE_MODEL} was not listed for this account.`,
            'auth-probe'
          );
        }
      } else if (res.status === 400 || res.status === 401 || res.status === 403 || res.data?.success === false) {
        const safeErr = extractSafeApiMessage(res.data);
        recordProviderState(
          'cloudflare',
          'auth_failed',
          safeErr ? `Cloudflare authentication failed: ${safeErr}` : 'Cloudflare rejected your account ID or API token.',
          'auth-probe'
        );
      } else {
        recordProviderState('cloudflare', 'service_unavailable', `Cloudflare returned HTTP ${res.status}.`, 'auth-probe');
      }
      return verificationCache.get('cloudflare');
    } catch {
      recordProviderState('cloudflare', 'service_unavailable', 'Could not reach Cloudflare Workers AI (network/timeout).', 'auth-probe');
      return verificationCache.get('cloudflare');
    }
  }

  if (providerId === 'flux') {
    const apiKey = getEnvTrimmed('FAL_KEY');
    if (!apiKey) {
      verificationCache.delete('flux');
      return {
        state: 'api_key_missing',
        statusLabel: STATUS_LABELS.api_key_missing,
        message: 'Add FAL_KEY to backend .env and restart the server.',
        source: 'config',
        checkedAt: new Date().toISOString()
      };
    }

    try {
      const res = await axios.get('https://api.fal.ai/v1/models?limit=1', {
        headers: { Authorization: `Key ${apiKey}`, Accept: 'application/json' },
        timeout: AUTH_CHECK_TIMEOUT_MS,
        validateStatus: () => true
      });

      if (res.status === 200) {
        recordProviderState(
          'flux',
          'connected',
          'fal.ai accepted FAL_KEY via read-only check. Note: generation also requires active account balance.',
          'auth-probe'
        );
      } else if (res.status === 401 || res.status === 403) {
        recordProviderState('flux', 'auth_failed', 'fal.ai rejected FAL_KEY (unauthorized).', 'auth-probe');
      } else {
        recordProviderState('flux', 'service_unavailable', `fal.ai status check returned HTTP ${res.status}.`, 'auth-probe');
      }
      return verificationCache.get('flux');
    } catch {
      recordProviderState('flux', 'service_unavailable', 'Could not reach fal.ai (network/timeout).', 'auth-probe');
      return verificationCache.get('flux');
    }
  }

  if (providerId === 'leonardo') {
    const apiKey = getEnvTrimmed('LEONARDO_API_KEY');
    if (!apiKey) {
      verificationCache.delete('leonardo');
      return {
        state: 'api_key_missing',
        statusLabel: STATUS_LABELS.api_key_missing,
        message: 'Add LEONARDO_API_KEY to backend .env and restart the server.',
        source: 'config',
        checkedAt: new Date().toISOString()
      };
    }

    try {
      const res = await axios.get('https://cloud.leonardo.ai/api/rest/v1/me', {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        timeout: AUTH_CHECK_TIMEOUT_MS,
        validateStatus: () => true
      });

      if (res.status === 200 && res.data?.user_details) {
        const userDetail = res.data.user_details[0];
        const apiTokens = userDetail?.apiPaidTokens ?? userDetail?.apiSubscriptionTokens ?? null;
        if (typeof apiTokens === 'number' && apiTokens <= 0) {
          recordProviderState(
            'leonardo',
            'quota_exhausted',
            'Leonardo AI authenticated successfully, but reported 0 remaining API tokens.',
            'auth-probe'
          );
        } else {
          recordProviderState(
            'leonardo',
            'connected',
            typeof apiTokens === 'number'
              ? `Leonardo AI accepted LEONARDO_API_KEY (${apiTokens} API tokens available).`
              : 'Leonardo AI accepted LEONARDO_API_KEY.',
            'auth-probe'
          );
        }
      } else if (res.status === 401 || res.status === 403) {
        recordProviderState('leonardo', 'auth_failed', 'Leonardo AI rejected LEONARDO_API_KEY.', 'auth-probe');
      } else {
        recordProviderState('leonardo', 'service_unavailable', `Leonardo AI returned HTTP ${res.status}.`, 'auth-probe');
      }
      return verificationCache.get('leonardo');
    } catch {
      recordProviderState('leonardo', 'service_unavailable', 'Could not reach Leonardo AI (network/timeout).', 'auth-probe');
      return verificationCache.get('leonardo');
    }
  }

  if (providerId === 'openai') {
    const apiKey = getEnvTrimmed('OPENAI_API_KEY');
    if (!apiKey) {
      verificationCache.delete('openai');
      return {
        state: 'api_key_missing',
        statusLabel: STATUS_LABELS.api_key_missing,
        message: 'Add OPENAI_API_KEY to backend .env (separate API billing required; ChatGPT subscriptions do not include API credits).',
        source: 'config',
        checkedAt: new Date().toISOString()
      };
    }

    try {
      const res = await axios.get('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        timeout: AUTH_CHECK_TIMEOUT_MS,
        validateStatus: () => true
      });

      if (res.status === 200 && Array.isArray(res.data?.data)) {
        const targetModel = getEnvTrimmed('OPENAI_IMAGE_MODEL', DEFAULT_OPENAI_MODEL);
        const hasModel = res.data.data.some((m) => m.id === targetModel);
        recordProviderState(
          'openai',
          'connected',
          hasModel
            ? `OpenAI accepted OPENAI_API_KEY and confirmed model "${targetModel}".`
            : `OpenAI accepted OPENAI_API_KEY (model "${targetModel}" was not listed; verify project model access).`,
          'auth-probe'
        );
      } else if (res.status === 401 || res.status === 403) {
        recordProviderState('openai', 'auth_failed', 'OpenAI rejected OPENAI_API_KEY.', 'auth-probe');
      } else {
        recordProviderState('openai', 'service_unavailable', `OpenAI returned HTTP ${res.status}.`, 'auth-probe');
      }
      return verificationCache.get('openai');
    } catch {
      recordProviderState('openai', 'service_unavailable', 'Could not reach OpenAI (network/timeout).', 'auth-probe');
      return verificationCache.get('openai');
    }
  }

  return null;
}

/**
 * Returns dynamic catalog + honest connection states for all 5 providers.
 */
async function getProviderStatuses({ verify = false, force = false } = {}) {
  const definitions = getProviderDefinitions();

  return Promise.all(
    definitions.map(async (def) => {
      if (!def.implemented) {
        return {
          ...def,
          configured: false,
          connected: false,
          available: false,
          status: 'unsupported_api',
          statusLabel: STATUS_LABELS.unsupported_api,
          statusMessage: 'No supported API connection available.',
          verificationSource: 'policy',
          lastCheckedAt: null
        };
      }

      const requiredVars = Array.isArray(def.requiredEnvVars) ? def.requiredEnvVars : [def.envVar];
      const missingVars = requiredVars.filter((v) => !hasEnvKey(v));

      if (missingVars.length > 0) {
        verificationCache.delete(def.id);
        return {
          ...def,
          configured: false,
          connected: false,
          available: false,
          status: 'api_key_missing',
          statusLabel: STATUS_LABELS.api_key_missing,
          statusMessage: `Missing in backend .env: ${missingVars.join(', ')}.`,
          verificationSource: 'config',
          lastCheckedAt: null
        };
      }

      let probe = !force ? getCachedState(def.id) : null;
      if (verify && !probe) {
        probe = await probeProviderAuth(def.id);
      }

      if (probe) {
        return {
          ...def,
          configured: true,
          connected: probe.state === 'connected',
          available: probe.state === 'connected',
          status: probe.state,
          statusLabel: probe.statusLabel,
          statusMessage: probe.message,
          verificationSource: probe.source,
          lastCheckedAt: probe.checkedAt
        };
      }

      return {
        ...def,
        configured: true,
        connected: false,
        available: false,
        status: 'unverified',
        statusLabel: STATUS_LABELS.unverified,
        statusMessage: 'Key is present in backend .env, but live connectivity has not been verified yet.',
        verificationSource: 'config',
        lastCheckedAt: null
      };
    })
  );
}

/**
 * Validates that a returned image URL is safe (HTTPS public or strict base64 image data URI).
 */
function isValidImageUrl(urlString, { allowDataUri = false } = {}) {
  if (typeof urlString !== 'string' || !urlString.trim()) return false;
  const trimmed = urlString.trim();

  if (allowDataUri && /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowedFalQueueUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' && parsed.hostname === 'queue.fal.run';
  } catch {
    return false;
  }
}

function buildEnhancedPrompt(prompt, style) {
  const cleanPrompt = prompt.trim();
  const styleModifier = ALLOWED_STYLES[style];
  return styleModifier ? `${cleanPrompt}, ${styleModifier}` : cleanPrompt;
}

function createSafeProviderError(err, providerId, providerLabel) {
  if (err instanceof ProviderError) return err;

  const status = err?.response?.status;
  const code = err?.code;

  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
    const msg = `${providerLabel} timed out before finishing. Please try again.`;
    recordProviderState(providerId, 'service_unavailable', msg, 'generation');
    return new ProviderError(msg, 504, 'TIMEOUT', 'service_unavailable');
  }

  if (code === 'ENOTFOUND' || code === 'ECONNREFUSED' || code === 'EAI_AGAIN') {
    const msg = `${providerLabel} is unreachable due to a network or DNS error.`;
    recordProviderState(providerId, 'service_unavailable', msg, 'generation');
    return new ProviderError(msg, 503, 'NETWORK_ERROR', 'service_unavailable');
  }

  if (status === 401 || status === 403) {
    const apiMsg = extractSafeApiMessage(err?.response?.data) || '';
    const isQuotaOrBilling = /exhausted balance|insufficient|credit|billing|quota|user is locked/i.test(apiMsg);
    if (isQuotaOrBilling) {
      const msg = `${providerLabel} key is valid, but quota/balance is exhausted: ${apiMsg}`;
      recordProviderState(providerId, 'quota_exhausted', msg, 'generation');
      return new ProviderError(msg, 402, 'QUOTA_EXHAUSTED', 'quota_exhausted');
    }
    const msg = `${providerLabel} authentication failed. Verify your API key and permissions in backend .env.`;
    recordProviderState(providerId, 'auth_failed', msg, 'generation');
    return new ProviderError(msg, 502, 'AUTH_FAILED', 'auth_failed');
  }

  if (status === 402) {
    const apiMsg = extractSafeApiMessage(err?.response?.data);
    const msg = apiMsg
      ? `${providerLabel} quota/balance exhausted: ${apiMsg}`
      : `${providerLabel} reported insufficient credits or billing required.`;
    recordProviderState(providerId, 'quota_exhausted', msg, 'generation');
    return new ProviderError(msg, 402, 'QUOTA_EXHAUSTED', 'quota_exhausted');
  }

  if (status === 404) {
    const msg = `${providerLabel} could not find the requested model or endpoint.`;
    recordProviderState(providerId, 'service_unavailable', msg, 'generation');
    return new ProviderError(msg, 502, 'MODEL_UNAVAILABLE', 'service_unavailable');
  }

  if (status === 400 || status === 422) {
    const apiMsg = extractSafeApiMessage(err?.response?.data);
    const msg = apiMsg
      ? `${providerLabel} rejected the request: ${apiMsg}`
      : `${providerLabel} rejected the request parameters.`;
    return new ProviderError(msg, 400, 'BAD_REQUEST');
  }

  if (status === 429) {
    const apiMsg = extractSafeApiMessage(err?.response?.data);
    const msg = apiMsg
      ? `${providerLabel} rate limit reached: ${apiMsg}`
      : `${providerLabel} rate limit reached. Please wait a few seconds and retry.`;
    return new ProviderError(msg, 429, 'RATE_LIMITED');
  }

  if (status && status >= 500) {
    const msg = `${providerLabel} is temporarily unavailable (HTTP ${status}).`;
    recordProviderState(providerId, 'service_unavailable', msg, 'generation');
    return new ProviderError(msg, 502, 'UPSTREAM_ERROR', 'service_unavailable');
  }

  return new ProviderError(
    `Unable to complete image generation with ${providerLabel}. Verify your network and API settings.`,
    502,
    'PROVIDER_ERROR'
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveAllowedModel(def, requestedModel) {
  if (!requestedModel) return def.defaultModel;
  const allowed = def.models.map((m) => m.id);
  if (!allowed.includes(requestedModel)) {
    throw new ProviderError(
      `Model "${requestedModel}" is not supported for ${def.name}.`,
      400,
      'INVALID_MODEL'
    );
  }
  return requestedModel;
}

/* ============================================================================
   1. Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell)
   ============================================================================ */
async function generateWithCloudflare({ prompt, style, aspectRatio, negativePrompt, quality, count }) {
  const accountId = getEnvTrimmed('CLOUDFLARE_ACCOUNT_ID');
  const apiToken = getEnvTrimmed('CLOUDFLARE_API_TOKEN');
  const missing = [];
  if (!accountId) missing.push('CLOUDFLARE_ACCOUNT_ID');
  if (!apiToken) missing.push('CLOUDFLARE_API_TOKEN');

  if (missing.length > 0) {
    throw new ProviderError(
      `Cloudflare Workers AI Missing API Key: Add ${missing.join(' and ')} to backend .env and restart the server.`,
      503,
      'API_KEY_MISSING',
      'api_key_missing'
    );
  }

  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(accountId)) {
    recordProviderState('cloudflare', 'auth_failed', 'CLOUDFLARE_ACCOUNT_ID format is invalid.', 'config');
    throw new ProviderError('CLOUDFLARE_ACCOUNT_ID format appears invalid.', 400, 'INVALID_CONFIG', 'auth_failed');
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${DEFAULT_CLOUDFLARE_MODEL}`;
  const enhancedPrompt = buildEnhancedPrompt(prompt, style).slice(0, 2048);
  const steps = CLOUDFLARE_QUALITY_STEPS[quality] || CLOUDFLARE_QUALITY_STEPS.fast;

  try {
    const response = await axios.post(
      endpoint,
      { prompt: enhancedPrompt, steps },
      {
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        timeout: MAX_POLL_DURATION_MS,
        validateStatus: () => true
      }
    );

    const status = response.status;
    const data = response.data;

    if (status === 401 || status === 403) {
      const apiMsg = extractSafeApiMessage(data);
      const msg = apiMsg
        ? `Cloudflare Workers AI authentication failed: ${apiMsg}`
        : 'Cloudflare Workers AI rejected your token or permissions.';
      recordProviderState('cloudflare', 'auth_failed', msg, 'generation');
      throw new ProviderError(msg, 502, 'AUTH_FAILED', 'auth_failed');
    }

    if (status === 404) {
      const msg = `Model ${DEFAULT_CLOUDFLARE_MODEL} is unavailable for your Cloudflare account.`;
      recordProviderState('cloudflare', 'service_unavailable', msg, 'generation');
      throw new ProviderError(msg, 502, 'MODEL_UNAVAILABLE', 'service_unavailable');
    }

    if (status === 429) {
      const apiMsg = extractSafeApiMessage(data);
      const msg = apiMsg
        ? `Cloudflare Workers AI rate/quota limit reached: ${apiMsg}`
        : 'Cloudflare Workers AI rate limit or daily free-tier neuron quota reached.';
      recordProviderState('cloudflare', 'quota_exhausted', msg, 'generation');
      throw new ProviderError(msg, 429, 'QUOTA_EXHAUSTED', 'quota_exhausted');
    }

    if (status >= 500) {
      const msg = `Cloudflare Workers AI is temporarily unavailable (HTTP ${status}).`;
      recordProviderState('cloudflare', 'service_unavailable', msg, 'generation');
      throw new ProviderError(msg, 502, 'UPSTREAM_ERROR', 'service_unavailable');
    }

    if (status !== 200 || !data || data.success === false) {
      const errCode = data?.errors?.[0]?.code;
      const apiMsg = extractSafeApiMessage(data);

      if ([10000, 9103, 9109, 6003, 6111].includes(errCode) || /authentication error|invalid access token/i.test(apiMsg || '')) {
        const msg = apiMsg
          ? `Cloudflare Workers AI authentication failed: ${apiMsg}`
          : 'Cloudflare Workers AI authentication failed.';
        recordProviderState('cloudflare', 'auth_failed', msg, 'generation');
        throw new ProviderError(msg, 502, 'AUTH_FAILED', 'auth_failed');
      }

      if ([3036, 4006].includes(errCode) || /quota|neuron|limit|exceeded/i.test(apiMsg || '')) {
        const msg = apiMsg
          ? `Cloudflare Workers AI quota exhausted: ${apiMsg}`
          : 'Cloudflare Workers AI daily quota limit has been reached.';
        recordProviderState('cloudflare', 'quota_exhausted', msg, 'generation');
        throw new ProviderError(msg, 402, 'QUOTA_EXHAUSTED', 'quota_exhausted');
      }

      if (/model.*not found|no such model|unavailable/i.test(apiMsg || '')) {
        const msg = `Model ${DEFAULT_CLOUDFLARE_MODEL} is unavailable: ${apiMsg}`;
        recordProviderState('cloudflare', 'service_unavailable', msg, 'generation');
        throw new ProviderError(msg, 502, 'MODEL_UNAVAILABLE', 'service_unavailable');
      }

      throw new ProviderError(
        apiMsg ? `Cloudflare Workers AI error: ${apiMsg}` : 'Cloudflare Workers AI returned an unsuccessful response.',
        502,
        'PROVIDER_ERROR'
      );
    }

    const rawBase64 = typeof data.result?.image === 'string' ? data.result.image.replace(/\s+/g, '') : '';
    if (!rawBase64) {
      throw new ProviderError('Cloudflare Workers AI succeeded without returning image data.', 502);
    }

    const isPng = rawBase64.startsWith('iVBORw0KGgo');
    const contentType = isPng ? 'image/png' : 'image/jpeg';
    const imageUrl = `data:${contentType};base64,${rawBase64}`;

    if (!isValidImageUrl(imageUrl, { allowDataUri: true })) {
      throw new ProviderError('Cloudflare Workers AI returned invalid image data.', 502);
    }

    recordProviderState(
      'cloudflare',
      'connected',
      `Verified by live ${DEFAULT_CLOUDFLARE_MODEL} image generation.`,
      'generation'
    );

    const notes = [];
    if (aspectRatio && aspectRatio !== '1:1') {
      notes.push(`${DEFAULT_CLOUDFLARE_MODEL} outputs 1:1 square images (requested ${aspectRatio} ratio is not configurable on this endpoint).`);
    }
    if (negativePrompt && negativePrompt.trim()) {
      notes.push('Negative prompts are not supported natively on this Cloudflare endpoint.');
    }
    if (count && count > 1) {
      notes.push('Cloudflare FLUX.1 [schnell] generates 1 image per request.');
    }

    return {
      provider: 'cloudflare',
      providerLabel: 'Cloudflare Workers AI',
      model: DEFAULT_CLOUDFLARE_MODEL,
      imageUrl,
      images: [{ url: imageUrl, contentType }],
      contentType,
      enhancedPrompt,
      aspectRatio: '1:1',
      quality: `${steps} steps`,
      note: notes.length ? notes.join(' ') : null,
      message: `Image generated successfully via Cloudflare Workers AI (${DEFAULT_CLOUDFLARE_MODEL}).`
    };
  } catch (err) {
    throw createSafeProviderError(err, 'cloudflare', 'Cloudflare Workers AI');
  }
}

/* ============================================================================
   2. FLUX via fal.ai Queue API
   ============================================================================ */
async function generateWithFlux({ prompt, style, aspectRatio, negativePrompt, quality, model, count }) {
  const apiKey = getEnvTrimmed('FAL_KEY');
  if (!apiKey) {
    throw new ProviderError(
      'FLUX Missing API Key: Add your FAL_KEY to backend .env and restart the server.',
      503,
      'API_KEY_MISSING',
      'api_key_missing'
    );
  }

  const def = getProviderDefinition('flux');
  const selectedModel = resolveAllowedModel(def, model);
  const endpoint = `https://queue.fal.run/${selectedModel}`;
  const enhancedPrompt = buildEnhancedPrompt(prompt, style);
  const imageSize = FAL_IMAGE_SIZES[aspectRatio] || 'square_hd';
  const qualityConfig = FAL_QUALITY_STEPS[quality] || FAL_QUALITY_STEPS.balanced;
  const numImages = Math.min(Math.max(Number(count) || 1, 1), def.maxImages);
  const steps = selectedModel.includes('schnell') ? Math.min(qualityConfig.steps, 12) : qualityConfig.steps;

  const headers = {
    Authorization: `Key ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  try {
    const submitResponse = await axios.post(
      endpoint,
      {
        prompt: enhancedPrompt,
        image_size: imageSize,
        num_inference_steps: steps,
        guidance_scale: 3.5,
        num_images: numImages,
        enable_safety_checker: true,
        output_format: 'png'
      },
      { headers, timeout: HTTP_TIMEOUT_MS }
    );

    const jobData = submitResponse.data || {};
    const statusUrl = jobData.status_url;
    const responseUrl = jobData.response_url;

    const extractImages = (arr) =>
      (arr || [])
        .map((img) => ({
          url: img?.url,
          contentType: img?.content_type || 'image/png'
        }))
        .filter((img) => isValidImageUrl(img.url));

    if (Array.isArray(jobData.images) && jobData.images.length > 0) {
      const images = extractImages(jobData.images);
      if (!images.length) throw new ProviderError('FLUX returned invalid image URLs.', 502);
      recordProviderState('flux', 'connected', 'Verified by live FLUX generation.', 'generation');
      return buildFluxResult({ images, model: selectedModel, enhancedPrompt, aspectRatio, quality, negativePrompt });
    }

    if (!statusUrl || !responseUrl || !isAllowedFalQueueUrl(statusUrl) || !isAllowedFalQueueUrl(responseUrl)) {
      throw new ProviderError('fal.ai did not return valid queue tracking URLs.', 502, 'UPSTREAM_ERROR', 'service_unavailable');
    }

    const deadline = Date.now() + MAX_POLL_DURATION_MS;
    let completed = false;
    while (Date.now() < deadline) {
      await sleep(POLL_INTERVAL_MS);
      const statusRes = await axios.get(statusUrl, {
        headers: { Authorization: `Key ${apiKey}`, Accept: 'application/json' },
        timeout: HTTP_TIMEOUT_MS
      });
      const jobStatus = statusRes.data?.status;
      if (jobStatus === 'COMPLETED') {
        completed = true;
        break;
      }
      if (jobStatus === 'FAILED' || jobStatus === 'CANCELLED') {
        throw new ProviderError(`fal.ai generation job ended with status "${jobStatus}".`, 502);
      }
    }

    if (!completed) {
      throw new ProviderError('FLUX generation timed out in the queue.', 504, 'TIMEOUT', 'service_unavailable');
    }

    const resultRes = await axios.get(responseUrl, {
      headers: { Authorization: `Key ${apiKey}`, Accept: 'application/json' },
      timeout: HTTP_TIMEOUT_MS
    });

    const images = extractImages(resultRes.data?.images);
    if (!images.length) {
      throw new ProviderError('FLUX completed without returning valid image URLs.', 502);
    }

    recordProviderState('flux', 'connected', 'Verified by live FLUX generation.', 'generation');
    return buildFluxResult({ images, model: selectedModel, enhancedPrompt, aspectRatio, quality, negativePrompt });
  } catch (err) {
    throw createSafeProviderError(err, 'flux', 'FLUX (fal.ai)');
  }
}

function buildFluxResult({ images, model, enhancedPrompt, aspectRatio, quality, negativePrompt }) {
  const notes = [];
  if (negativePrompt && negativePrompt.trim()) {
    notes.push('Base FLUX models on fal.ai do not accept a native negative_prompt field.');
  }
  return {
    provider: 'flux',
    providerLabel: 'FLUX (fal.ai)',
    model,
    imageUrl: images[0].url,
    images,
    contentType: images[0].contentType || 'image/png',
    enhancedPrompt,
    aspectRatio,
    quality: quality || 'balanced',
    note: notes.length ? notes.join(' ') : null,
    message: `Generated ${images.length} ${images.length === 1 ? 'image' : 'images'} via FLUX (fal.ai).`
  };
}

/* ============================================================================
   3. Leonardo AI Official REST API v1
   ============================================================================ */
async function generateWithLeonardo({ prompt, style, aspectRatio, negativePrompt, quality, model, count }) {
  const apiKey = getEnvTrimmed('LEONARDO_API_KEY');
  if (!apiKey) {
    throw new ProviderError(
      'Leonardo AI Missing API Key: Add your LEONARDO_API_KEY to backend .env and restart the server.',
      503,
      'API_KEY_MISSING',
      'api_key_missing'
    );
  }

  const def = getProviderDefinition('leonardo');
  const modelId = resolveAllowedModel(def, model);
  const enhancedPrompt = buildEnhancedPrompt(prompt, style);
  const tier = quality === 'high' ? 'high' : 'standard';
  const dims = LEONARDO_DIMENSIONS[tier][aspectRatio] || LEONARDO_DIMENSIONS.standard['1:1'];
  const numImages = Math.min(Math.max(Number(count) || 1, 1), def.maxImages);

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };

  const payload = {
    prompt: enhancedPrompt,
    modelId,
    width: dims.width,
    height: dims.height,
    num_images: numImages,
    alchemy: false
  };

  if (negativePrompt && negativePrompt.trim()) {
    payload.negative_prompt = negativePrompt.trim();
  }

  try {
    const createRes = await axios.post(
      'https://cloud.leonardo.ai/api/rest/v1/generations',
      payload,
      { headers, timeout: HTTP_TIMEOUT_MS }
    );

    const generationId = createRes.data?.sdGenerationJob?.generationId;
    if (!generationId || !/^[a-zA-Z0-9-]+$/.test(generationId)) {
      throw new ProviderError('Leonardo AI did not return a valid generation ID.', 502);
    }

    const pollUrl = `https://cloud.leonardo.ai/api/rest/v1/generations/${generationId}`;
    const deadline = Date.now() + MAX_POLL_DURATION_MS;

    while (Date.now() < deadline) {
      await sleep(POLL_INTERVAL_MS);
      const statusRes = await axios.get(pollUrl, { headers, timeout: HTTP_TIMEOUT_MS });
      const genRecord = statusRes.data?.generations_by_pk;
      const jobStatus = genRecord?.status;

      if (jobStatus === 'COMPLETE') {
        const rawImages = Array.isArray(genRecord?.generated_images) ? genRecord.generated_images : [];
        const images = rawImages
          .filter((img) => img?.url && isValidImageUrl(img.url))
          .map((img) => ({
            url: img.url,
            contentType: img.url.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
          }));

        if (!images.length) {
          throw new ProviderError('Leonardo AI completed without returning valid image URLs.', 502);
        }

        const nsfwFlagged = rawImages.some((img) => img?.nsfw);
        const modelLabel = def.models.find((m) => m.id === modelId)?.label || modelId;

        recordProviderState('leonardo', 'connected', 'Verified by live Leonardo AI generation.', 'generation');
        return {
          provider: 'leonardo',
          providerLabel: 'Leonardo AI',
          model: modelLabel,
          imageUrl: images[0].url,
          images,
          contentType: images[0].contentType,
          enhancedPrompt,
          aspectRatio,
          quality: tier,
          note: nsfwFlagged ? 'Safety notice: Leonardo flagged one or more images for review.' : null,
          message: `Generated ${images.length} ${images.length === 1 ? 'image' : 'images'} via Leonardo AI.`
        };
      }

      if (jobStatus === 'FAILED') {
        throw new ProviderError('Leonardo AI reported that this generation job failed.', 502);
      }
    }

    throw new ProviderError('Leonardo AI generation timed out.', 504, 'TIMEOUT', 'service_unavailable');
  } catch (err) {
    throw createSafeProviderError(err, 'leonardo', 'Leonardo AI');
  }
}

/* ============================================================================
   4. OpenAI GPT Image API (Replaces retired DALL·E 3)
   ============================================================================ */
async function generateWithOpenAI({ prompt, style, aspectRatio, negativePrompt, quality, model, count }) {
  const apiKey = getEnvTrimmed('OPENAI_API_KEY');
  if (!apiKey) {
    throw new ProviderError(
      'OpenAI GPT Image Missing API Key: Add your OPENAI_API_KEY to backend .env (separate API billing required; ChatGPT subscriptions do not include API credits).',
      503,
      'API_KEY_MISSING',
      'api_key_missing'
    );
  }

  const def = getProviderDefinition('openai');
  const selectedModel = resolveAllowedModel(def, model);
  const enhancedPrompt = buildEnhancedPrompt(prompt, style);
  const size = OPENAI_IMAGE_SIZES[aspectRatio] || '1024x1024';
  const safeQuality = OPENAI_ALLOWED_QUALITIES.includes(quality) ? quality : 'medium';
  const n = Math.min(Math.max(Number(count) || 1, 1), def.maxImages);

  try {
    const response = await axios.post(
      'https://api.openai.com/v1/images/generations',
      {
        model: selectedModel,
        prompt: enhancedPrompt,
        size,
        quality: safeQuality,
        n
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: MAX_POLL_DURATION_MS
      }
    );

    const dataArr = Array.isArray(response.data?.data) ? response.data.data : [];
    const images = [];

    for (const entry of dataArr) {
      if (entry?.url && isValidImageUrl(entry.url)) {
        images.push({ url: entry.url, contentType: 'image/png' });
      } else if (entry?.b64_json && typeof entry.b64_json === 'string') {
        const candidate = `data:image/png;base64,${entry.b64_json}`;
        if (isValidImageUrl(candidate, { allowDataUri: true })) {
          images.push({ url: candidate, contentType: 'image/png' });
        }
      }
    }

    if (!images.length) {
      throw new ProviderError('OpenAI GPT Image API returned an unexpected response format.', 502);
    }

    recordProviderState('openai', 'connected', `Verified by live OpenAI GPT Image (${selectedModel}) generation.`, 'generation');

    const notes = [];
    if (negativePrompt && negativePrompt.trim()) {
      notes.push('OpenAI GPT Image API does not expose a native negative_prompt field.');
    }

    return {
      provider: 'openai',
      providerLabel: 'OpenAI GPT Image',
      model: selectedModel,
      imageUrl: images[0].url,
      images,
      contentType: 'image/png',
      enhancedPrompt,
      aspectRatio,
      quality: safeQuality,
      note: notes.length ? notes.join(' ') : null,
      message: `Generated ${images.length} ${images.length === 1 ? 'image' : 'images'} via OpenAI GPT Image (${selectedModel}).`
    };
  } catch (err) {
    throw createSafeProviderError(err, 'openai', 'OpenAI GPT Image');
  }
}

async function generateImage(params) {
  switch (params.provider) {
    case 'cloudflare':
      return generateWithCloudflare(params);
    case 'flux':
      return generateWithFlux(params);
    case 'leonardo':
      return generateWithLeonardo(params);
    case 'openai':
      return generateWithOpenAI(params);
    case 'midjourney':
      throw new ProviderError(
        'No supported API connection available for Midjourney. Midjourney does not provide an official public API and prohibits unofficial automation.',
        501,
        'UNSUPPORTED_API',
        'unsupported_api'
      );
    default:
      throw new ProviderError(
        'Unsupported AI provider selected. Choose from: cloudflare, flux, leonardo, openai, or midjourney.',
        400,
        'INVALID_PROVIDER'
      );
  }
}

module.exports = {
  ALLOWED_STYLES,
  ASPECT_RATIO_CATALOG,
  VALID_ASPECT_RATIOS,
  STATUS_LABELS,
  ProviderError,
  getProviderDefinitions,
  getProviderStatuses,
  probeProviderAuth,
  isValidImageUrl,
  generateImage
};
