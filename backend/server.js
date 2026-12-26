/**
 * Pixora AI — Express Backend Server
 *
 * Serves the frontend from /public, exposes centralized provider registry &
 * live status endpoints, protects API credentials strictly server-side,
 * validates all inputs, and enforces security headers & rate limiting.
 */

const path = require('path');
const express = require('express');
const dotenv = require('dotenv');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const axios = require('axios');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const {
  ALLOWED_STYLES,
  ASPECT_RATIO_CATALOG,
  VALID_ASPECT_RATIOS,
  ProviderError,
  getProviderDefinitions,
  getProviderStatuses,
  isValidImageUrl,
  generateImage
} = require('./generate');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const VALID_PROVIDERS = getProviderDefinitions().map((p) => p.id);

const ALLOWED_DOWNLOAD_HOSTS = [
  'fal.media',
  'storage.googleapis.com',
  'cdn.leonardo.ai',
  'oaidalleapiprodscus.blob.core.windows.net',
  'oaiusercontent.com'
];

// Security headers with CSP tuned for Pixora AI
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'https:', 'data:', 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

app.use(express.json({ limit: '100kb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests from this IP. Please slow down and try again shortly.'
  }
});

const statusVerifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Status check rate limit reached. Please wait a moment before re-checking.'
  }
});

const generateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Generation rate limit reached. Please wait a minute before submitting another prompt.'
  }
});

app.use('/api/', apiLimiter);
app.use(express.static(PUBLIC_DIR));

/**
 * GET /api/health
 */
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    service: 'Pixora AI',
    status: 'ok',
    providerCount: VALID_PROVIDERS.length,
    timestamp: new Date().toISOString()
  });
});

/**
 * GET /api/providers
 * Returns centralized provider catalog, art styles, aspect ratios, and config status.
 * Pass ?verify=true to perform live read-only auth checks.
 */
app.get('/api/providers', async (req, res, next) => {
  try {
    const verify = req.query.verify === 'true' || req.query.verify === '1';
    const force = req.query.force === 'true' || req.query.force === '1';
    const providers = await getProviderStatuses({ verify, force });

    res.json({
      success: true,
      verified: verify,
      checkedAt: new Date().toISOString(),
      providers,
      styles: Object.keys(ALLOWED_STYLES),
      aspectRatios: ASPECT_RATIO_CATALOG
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/providers/status
 * Dedicated endpoint verifying real provider status across all 7 states.
 */
app.get('/api/providers/status', statusVerifyLimiter, async (req, res, next) => {
  try {
    const skipLive = req.query.live === 'false' || req.query.live === '0';
    const force = req.query.force === 'true' || req.query.force === '1';
    const providers = await getProviderStatuses({ verify: !skipLive, force });

    const summary = {
      connected: providers.filter((p) => p.status === 'connected').length,
      unverified: providers.filter((p) => p.status === 'unverified').length,
      apiKeyMissing: providers.filter((p) => p.status === 'api_key_missing').length,
      authFailed: providers.filter((p) => p.status === 'auth_failed').length,
      quotaExhausted: providers.filter((p) => p.status === 'quota_exhausted').length,
      serviceUnavailable: providers.filter((p) => p.status === 'service_unavailable').length,
      unsupportedApi: providers.filter((p) => p.status === 'unsupported_api').length
    };

    res.json({
      success: true,
      liveVerified: !skipLive,
      checkedAt: new Date().toISOString(),
      summary,
      providers,
      styles: Object.keys(ALLOWED_STYLES),
      aspectRatios: ASPECT_RATIO_CATALOG
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/generate
 */
app.post('/api/generate', generateLimiter, async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({
        success: false,
        provider: null,
        message: 'Invalid request body.',
        error: 'Request payload must be a valid JSON object.'
      });
    }

    const provider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const style = typeof body.style === 'string' ? body.style.trim() : 'Cinematic';
    const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio.trim() : '1:1';
    const negativePrompt = typeof body.negativePrompt === 'string' ? body.negativePrompt.trim() : '';
    const quality = typeof body.quality === 'string' ? body.quality.trim().toLowerCase() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    const rawCount = body.count !== undefined ? Number(body.count) : 1;

    if (!VALID_PROVIDERS.includes(provider)) {
      return res.status(400).json({
        success: false,
        provider: provider || null,
        message: 'Validation failed.',
        error: `Please select a valid AI provider (${VALID_PROVIDERS.join(', ')}).`
      });
    }

    if (!prompt || prompt.length < 3) {
      return res.status(400).json({
        success: false,
        provider,
        message: 'Validation failed.',
        error: 'Please enter a descriptive prompt of at least 3 characters.'
      });
    }

    if (prompt.length > 1000) {
      return res.status(400).json({
        success: false,
        provider,
        message: 'Validation failed.',
        error: 'Prompt must be 1,000 characters or fewer.'
      });
    }

    if (negativePrompt.length > 500) {
      return res.status(400).json({
        success: false,
        provider,
        message: 'Validation failed.',
        error: 'Negative prompt must be 500 characters or fewer.'
      });
    }

    if (!Object.prototype.hasOwnProperty.call(ALLOWED_STYLES, style)) {
      return res.status(400).json({
        success: false,
        provider,
        message: 'Validation failed.',
        error: `Unsupported art style "${style}".`
      });
    }

    if (!VALID_ASPECT_RATIOS.includes(aspectRatio)) {
      return res.status(400).json({
        success: false,
        provider,
        message: 'Validation failed.',
        error: `Unsupported aspect ratio "${aspectRatio}". Choose from: ${VALID_ASPECT_RATIOS.join(', ')}.`
      });
    }

    const count = Number.isInteger(rawCount) && rawCount >= 1 && rawCount <= 4 ? rawCount : 1;

    const result = await generateImage({
      provider,
      prompt,
      style,
      aspectRatio,
      negativePrompt,
      quality,
      model,
      count
    });

    const allowDataUri = provider === 'openai' || provider === 'cloudflare';
    if (!isValidImageUrl(result.imageUrl, { allowDataUri })) {
      return res.status(502).json({
        success: false,
        provider,
        message: 'Image validation failed.',
        error: 'The provider returned an invalid or unsafe image URL.'
      });
    }

    return res.json({
      success: true,
      provider: result.provider,
      providerLabel: result.providerLabel,
      model: result.model,
      providerStatus: 'connected',
      imageUrl: result.imageUrl,
      images: result.images || [{ url: result.imageUrl, contentType: result.contentType || 'image/png' }],
      contentType: result.contentType || 'image/png',
      prompt,
      enhancedPrompt: result.enhancedPrompt,
      style,
      aspectRatio: result.aspectRatio,
      quality: result.quality,
      note: result.note || null,
      message: result.message
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/download?url=<encoded>&filename=<optional>
 * CORS-safe HTTPS image download proxy for approved provider CDNs.
 */
app.get('/api/download', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const requestedName = typeof req.query.filename === 'string' ? req.query.filename : 'pixora-ai-image.png';

  if (!rawUrl || !isValidImageUrl(rawUrl)) {
    return res.status(400).json({ success: false, error: 'A valid HTTPS image URL is required.' });
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ success: false, error: 'Malformed image URL.' });
  }

  const hostname = parsed.hostname.toLowerCase();
  const isAllowedHost = ALLOWED_DOWNLOAD_HOSTS.some(
    (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`)
  );

  if (!isAllowedHost) {
    return res.status(403).json({
      success: false,
      error: 'Download proxy only permits approved AI provider image hosts.'
    });
  }

  const safeFilename = requestedName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'pixora-ai-image.png';

  try {
    const upstream = await axios.get(parsed.toString(), {
      responseType: 'arraybuffer',
      timeout: 25000,
      maxContentLength: 20 * 1024 * 1024,
      maxRedirects: 2
    });

    const contentType = String(upstream.headers['content-type'] || '').toLowerCase();
    if (!contentType.startsWith('image/')) {
      return res.status(502).json({ success: false, error: 'Upstream resource did not return an image.' });
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(Buffer.from(upstream.data));
  } catch {
    return res.status(502).json({
      success: false,
      error: 'Unable to download the generated image from the provider CDN.'
    });
  }
});

// Unknown API route handler
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint not found.',
    error: `API route ${req.method} ${req.originalUrl} does not exist.`
  });
});

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Safe error-handling middleware (no stack traces or secrets)
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON.',
      error: 'Request body must contain valid JSON.'
    });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'Request too large.',
      error: 'Request payload exceeds the maximum allowed size.'
    });
  }

  if (err instanceof ProviderError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      providerStatus: err.state || null,
      message: 'Image generation could not be completed.',
      error: err.message
    });
  }

  console.error(`[Pixora AI] Unexpected error: ${err?.name || 'Error'}`);
  return res.status(500).json({
    success: false,
    message: 'Internal server error.',
    error: 'Something unexpected went wrong on the server.'
  });
});

if (require.main === module) {
  app.listen(PORT, async () => {
    const statuses = await getProviderStatuses({ verify: false });
    console.log('');
    console.log('==============================================');
    console.log(`  Pixora AI Studio running at http://localhost:${PORT}`);
    console.log('==============================================');
    console.log('Registered providers:');
    statuses.forEach((p) => {
      console.log(`  - ${p.name.padEnd(22)} : ${p.statusLabel}`);
    });
    console.log('Live status check: GET /api/providers/status');
    console.log('==============================================');
    console.log('');
  });
}

module.exports = app;
