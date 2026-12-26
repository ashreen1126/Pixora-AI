/**
 * Pixora AI — Frontend Application Logic
 *
 * Dynamically obtains the provider registry, art styles, aspect ratios, and
 * live connection states from the Express backend — zero hardcoded provider
 * lists or fake outputs.
 */

(() => {
  'use strict';

  const GALLERY_STORAGE_KEY = 'pixora_ai_gallery_v1';
  const MAX_GALLERY_ITEMS = 30;

  const EXAMPLE_PROMPTS = [
    {
      label: 'Cyberpunk Observatory',
      style: 'Cinematic',
      ratio: '16:9',
      prompt: 'A futuristic glass astronomical observatory atop a misty mountain peak under electric violet auroras, reflective wet stone terrace, dramatic cinematic lighting'
    },
    {
      label: 'Bioluminescent Forest',
      style: 'Fantasy',
      ratio: '4:3',
      prompt: 'An enchanted twilight forest filled with glowing cyan and amethyst mushrooms, gentle fireflies drifting through ancient mossy arches, rich painterly atmosphere'
    },
    {
      label: 'Minimalist Ceramic Studio',
      style: 'Minimalist',
      ratio: '1:1',
      prompt: 'Sculptural matte porcelain vases arranged on a warm travertine plinth, soft morning window shadows across a calm cream wall, editorial product composition'
    },
    {
      label: 'Kyoto Rainy Alley',
      style: 'Anime',
      ratio: '9:16',
      prompt: 'A serene narrow street in Kyoto during evening rain, glowing paper lanterns reflecting on cobblestones, cherry blossoms drifting past wooden storefronts'
    },
    {
      label: 'Modern Floating Villa',
      style: 'Architecture',
      ratio: '16:9',
      prompt: 'Cantilevered concrete and warm cedar modern villa overlooking a calm fjord at blue hour, floor-to-ceiling windows glowing with soft interior light'
    },
    {
      label: 'Neon Rain Market',
      style: 'Cyberpunk',
      ratio: '16:9',
      prompt: 'Bustling nocturnal cyberpunk street market in heavy rain, glowing holographic signs mirrored on dark asphalt, atmospheric volumetric fog'
    },
    {
      label: 'Golden Alpine Valley',
      style: 'Landscape',
      ratio: '16:9',
      prompt: 'Sweeping alpine mountain valley at golden sunrise, emerald pine forest, winding turquoise river reflecting sunlit snow-capped peaks'
    },
    {
      label: 'Sunlit Harbor Oil',
      style: 'Oil Painting',
      ratio: '4:3',
      prompt: 'Classic coastal harbor with wooden sailboats at sunset, expressive impasto oil brushstrokes, shimmering amber reflections across gentle waves'
    }
  ];

  const PROVIDER_LOGOS = {
    cloudflare: `<svg viewBox="0 0 24 24" fill="none"><path d="M6.8 18H17.5C19.4 18 21 16.4 21 14.5C21 12.7 19.7 11.3 18 11C17.6 8.2 15.2 6 12.3 6C9.6 6 7.3 7.9 6.7 10.5C4.6 10.8 3 12.5 3 14.6C3 16.5 4.7 18 6.8 18Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
    flux: `<svg viewBox="0 0 24 24" fill="none"><path d="M4 17L10 6L14 13L17.5 8L21 17H4Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="17.5" cy="5" r="1.4" fill="currentColor"/></svg>`,
    leonardo: `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3L19.5 7.5V16.5L12 21L4.5 16.5V7.5L12 3Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.5 9V15H15" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    openai: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.7"/><path d="M12 4.5V12L17.2 15.2M12 12L6.8 15.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    midjourney: `<svg viewBox="0 0 24 24" fill="none"><path d="M5 17C8.5 12 10 8.5 10.5 5C13 8.5 14.5 12.5 15.5 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 18.5C6.5 17.2 10 19.5 13.5 18C16 17 18.5 17.6 21 18.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`
  };

  const STATUS_LABELS = {
    connected: 'Connected',
    unverified: 'Unverified',
    api_key_missing: 'Missing API Key',
    auth_failed: 'Authentication Failed',
    quota_exhausted: 'Quota Exhausted',
    service_unavailable: 'Service Unavailable',
    unsupported_api: 'Unsupported API'
  };

  const state = {
    providers: [],
    styles: [],
    aspectRatios: [],
    selectedProviderId: null,
    currentResult: null,
    isGenerating: false,
    timerInterval: null,
    stageInterval: null,
    gallery: [],
    lightboxItem: null
  };

  const el = {};

  function cacheElements() {
    const ids = [
      'navbar', 'navLinks', 'hamburgerBtn', 'heroReadyCount', 'heroStyleCount',
      'backendStatusBadge', 'explorePrompts', 'exploreStyles', 'providersGrid',
      'lastCheckedLabel', 'recheckStatusBtn', 'recheckStatusText', 'workspace',
      'workspaceProviderTabs', 'workspaceTitleProvider', 'workspaceSubtitle',
      'providerNoticeBanner', 'unavailablePanel', 'unavailableReasonText',
      'workspaceGrid', 'generateForm', 'providerSelect', 'providerSelectMeta',
      'modelSelect', 'modelSupportMeta', 'promptInput', 'randomPromptBtn',
      'promptCounter', 'workspaceSuggestions', 'styleInput', 'selectedStyleLabel',
      'styleChips', 'aspectRatioInput', 'selectedRatioLabel', 'ratioGrid',
      'aspectRatioHint', 'qualitySelect', 'qualityFieldLabel', 'qualitySupportMeta',
      'countSelect', 'countSupportMeta', 'countHint', 'negativePromptInput',
      'negativeCounter', 'negativePromptHint', 'formError', 'generateBtn',
      'generateBtnText', 'clearFormBtn', 'resultStatusPill', 'resultIdle',
      'resultLoading', 'loadingStageTitle', 'loadingStageText', 'elapsedTimer',
      'resultError', 'resultErrorText', 'retryBtn', 'resultSuccess',
      'resultSingleWrap', 'resultImage', 'resultMultiGrid', 'openLightboxBtn',
      'resultProviderBadge', 'resultModelBadge', 'resultStyleBadge',
      'resultRatioBadge', 'resultPromptText', 'resultNote', 'downloadResultBtn',
      'copyPromptBtn', 'generateAgainBtn', 'fullSizeBtn', 'galleryCount',
      'clearGalleryBtn', 'galleryToolbar', 'gallerySearch', 'galleryProviderFilter',
      'galleryStyleFilter', 'galleryNoMatch', 'resetGalleryFiltersBtn',
      'galleryEmpty', 'galleryGrid', 'lightboxModal', 'lightboxBackdrop',
      'lightboxCloseBtn', 'lightboxImage', 'lightboxTitle', 'lightboxPrompt',
      'lightboxMeta', 'lightboxCopyBtn', 'lightboxDownloadBtn', 'toastContainer',
      'currentYear'
    ];

    ids.forEach((id) => {
      el[id] = document.getElementById(id);
    });
  }

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3400);
  }

  function getProviderById(id) {
    return state.providers.find((p) => p.id === id) || null;
  }

  function getBadgeClass(status) {
    switch (status) {
      case 'connected': return 'badge-connected';
      case 'unverified': return 'badge-unverified';
      case 'api_key_missing': return 'badge-missing';
      case 'auth_failed': return 'badge-auth-failed';
      case 'quota_exhausted': return 'badge-quota';
      case 'unsupported_api': return 'badge-unsupported';
      case 'service_unavailable':
      default: return 'badge-unavailable';
    }
  }

  function formatCheckedTime(iso) {
    if (!iso) return 'Not verified yet';

    try {
      return `Verified ${new Date(iso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })}`;
    } catch {
      return 'Status checked';
    }
  }

  function formatDate(iso) {
    if (!iso) return '';

    try {
      return new Date(iso).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  }

  function buildDownloadFilename(providerId, style, item = null) {
    const cleanStyle = String(style || 'art')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');

    const stamp = Date.now().toString().slice(-6);

    const isJpeg =
      item?.contentType === 'image/jpeg' ||
      (typeof item?.imageUrl === 'string' &&
        item.imageUrl.startsWith('data:image/jpeg'));

    return `pixora-${providerId || 'ai'}-${cleanStyle}-${stamp}.${isJpeg ? 'jpg' : 'png'}`;
  }

  async function copyText(text) {
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      showToast('Prompt copied to clipboard!', 'success');
    } catch {
      showToast('Could not access clipboard automatically.', 'error');
    }
  }

  /* --------------------------------------------------------------------------
     Gallery
     -------------------------------------------------------------------------- */

  function loadGallery() {
    try {
      const raw = localStorage.getItem(GALLERY_STORAGE_KEY);
      if (!raw) return [];

      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.slice(0, MAX_GALLERY_ITEMS)
        : [];
    } catch {
      return [];
    }
  }

  function saveGallery() {
    try {
      localStorage.setItem(
        GALLERY_STORAGE_KEY,
        JSON.stringify(state.gallery.slice(0, MAX_GALLERY_ITEMS))
      );

      return true;
    } catch {
      showToast(
        'Browser gallery storage is full. Delete older items to keep saving new images.',
        'error'
      );

      return false;
    }
  }

  function addToGallery(item, urlOverride = null, contentTypeOverride = null) {
    const record = {
      id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      imageUrl: urlOverride || item.imageUrl,
      contentType: contentTypeOverride || item.contentType || null,
      provider: item.provider,
      providerLabel: item.providerLabel || item.provider,
      model: item.model || '',
      prompt: item.prompt,
      style: item.style,
      aspectRatio: item.aspectRatio,
      createdAt: new Date().toISOString()
    };

    state.gallery.unshift(record);

    if (state.gallery.length > MAX_GALLERY_ITEMS) {
      state.gallery = state.gallery.slice(0, MAX_GALLERY_ITEMS);
    }

    const persisted = saveGallery();
    renderGallery();

    return persisted;
  }

  function removeFromGallery(id) {
    state.gallery = state.gallery.filter((item) => item.id !== id);
    saveGallery();
    renderGallery();
    showToast('Image deleted from gallery.');
  }

  function populateGalleryFilters() {
    const prevProv = el.galleryProviderFilter.value || 'all';
    const prevStyle = el.galleryStyleFilter.value || 'all';

    el.galleryProviderFilter.textContent = '';

    const allP = document.createElement('option');
    allP.value = 'all';
    allP.textContent = 'All Providers';
    el.galleryProviderFilter.appendChild(allP);

    state.providers.forEach((p) => {
      if (!p.implemented) return;

      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      el.galleryProviderFilter.appendChild(opt);
    });

    el.galleryProviderFilter.value = prevProv;

    el.galleryStyleFilter.textContent = '';

    const allS = document.createElement('option');
    allS.value = 'all';
    allS.textContent = 'All Styles';
    el.galleryStyleFilter.appendChild(allS);

    state.styles.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      el.galleryStyleFilter.appendChild(opt);
    });

    el.galleryStyleFilter.value = prevStyle;
  }

  function renderGallery() {
    const totalCount = state.gallery.length;

    el.clearGalleryBtn.hidden = totalCount === 0;
    el.galleryToolbar.hidden = totalCount === 0;
    el.galleryEmpty.hidden = totalCount > 0;

    if (totalCount === 0) {
      el.galleryCount.textContent = '0 images';
      el.galleryGrid.hidden = true;
      el.galleryNoMatch.hidden = true;
      return;
    }

    const query = el.gallerySearch.value.trim().toLowerCase();
    const provFilter = el.galleryProviderFilter.value || 'all';
    const styleFilter = el.galleryStyleFilter.value || 'all';

    const filtered = state.gallery.filter((item) => {
      if (provFilter !== 'all' && item.provider !== provFilter) return false;
      if (styleFilter !== 'all' && item.style !== styleFilter) return false;

      if (query) {
        const hay = `${item.prompt} ${item.providerLabel} ${item.style} ${item.model}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }

      return true;
    });

    el.galleryCount.textContent = filtered.length === totalCount
      ? `${totalCount} ${totalCount === 1 ? 'image' : 'images'}`
      : `${filtered.length} of ${totalCount} images`;

    el.galleryNoMatch.hidden = filtered.length > 0;
    el.galleryGrid.hidden = filtered.length === 0;
    el.galleryGrid.textContent = '';

    filtered.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'glass-card gallery-card';

      const imgWrap = document.createElement('div');
      imgWrap.className = 'gallery-card-img-wrap';
      imgWrap.setAttribute('role', 'button');
      imgWrap.setAttribute('tabindex', '0');
      imgWrap.setAttribute('aria-label', `Preview image: ${item.prompt}`);

      const img = document.createElement('img');
      img.src = item.imageUrl;
      img.alt = item.prompt || 'AI generated artwork';
      img.loading = 'lazy';
      imgWrap.appendChild(img);

      const openPreview = () => openLightbox(item);

      imgWrap.addEventListener('click', openPreview);

      imgWrap.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPreview();
        }
      });

      const body = document.createElement('div');
      body.className = 'gallery-card-body';

      const meta = document.createElement('div');
      meta.className = 'gallery-card-meta';

      const provBadge = document.createElement('span');
      provBadge.className = 'meta-badge meta-provider';
      provBadge.textContent = item.providerLabel || item.provider;

      const ratioBadge = document.createElement('span');
      ratioBadge.className = 'meta-badge';
      ratioBadge.textContent = `${item.style} · ${item.aspectRatio}`;

      meta.append(provBadge, ratioBadge);

      const promptP = document.createElement('p');
      promptP.className = 'gallery-prompt';
      promptP.textContent = item.prompt;

      const dateEl = document.createElement('span');
      dateEl.className = 'gallery-date';
      dateEl.textContent = formatDate(item.createdAt);

      const actions = document.createElement('div');
      actions.className = 'gallery-card-actions';

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn btn-glass btn-sm flex-1';
      dlBtn.textContent = 'Download';
      dlBtn.addEventListener('click', () => triggerDownload(item));

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn-icon-danger';
      rmBtn.textContent = 'Delete';
      rmBtn.addEventListener('click', () => removeFromGallery(item.id));

      actions.append(dlBtn, rmBtn);
      body.append(meta, promptP, dateEl, actions);
      card.append(imgWrap, body);

      el.galleryGrid.appendChild(card);
    });
  }

  /* --------------------------------------------------------------------------
     Download & Lightbox
     -------------------------------------------------------------------------- */

  async function triggerDownload(item) {
    if (!item || !item.imageUrl) return;

    const filename = buildDownloadFilename(item.provider, item.style, item);

    if (item.imageUrl.startsWith('data:image/')) {
      const link = document.createElement('a');
      link.href = item.imageUrl;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      link.remove();

      showToast(`Downloaded ${filename}`, 'success');
      return;
    }

    try {
      const proxyUrl =
        `/api/download?url=${encodeURIComponent(item.imageUrl)}&filename=${encodeURIComponent(filename)}`;

      const res = await fetch(proxyUrl);

      if (!res.ok) throw new Error('Proxy failed');

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);

      showToast(`Downloaded ${filename}`, 'success');
    } catch {
      window.open(item.imageUrl, '_blank', 'noopener,noreferrer');
      showToast('Opened full image in a new tab so you can save it.');
    }
  }

  function openLightbox(item) {
    if (!item || !item.imageUrl) return;

    state.lightboxItem = item;

    el.lightboxImage.src = item.imageUrl;
    el.lightboxTitle.textContent =
      item.providerLabel || item.provider || 'Generated Image';
    el.lightboxPrompt.textContent = item.prompt || '';

    el.lightboxMeta.textContent = [
      item.model,
      item.style,
      item.aspectRatio,
      formatDate(item.createdAt)
    ].filter(Boolean).join(' · ');

    el.lightboxModal.hidden = false;
    document.body.style.overflow = 'hidden';
    el.lightboxCloseBtn.focus();
  }

  function closeLightbox() {
    el.lightboxModal.hidden = true;
    el.lightboxImage.src = '';
    state.lightboxItem = null;
    document.body.style.overflow = '';
  }

  /* --------------------------------------------------------------------------
     Dynamic Controls
     -------------------------------------------------------------------------- */

  function renderStyleChips() {
    el.styleChips.textContent = '';
    el.exploreStyles.textContent = '';
    el.heroStyleCount.textContent = String(state.styles.length);

    if (!state.styles.includes(el.styleInput.value) && state.styles.length) {
      el.styleInput.value = state.styles[0];
      el.selectedStyleLabel.textContent = state.styles[0];
    }

    state.styles.forEach((style) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        `style-pill${style === el.styleInput.value ? ' active' : ''}`;

      btn.textContent = style;
      btn.setAttribute('role', 'radio');
      btn.setAttribute(
        'aria-checked',
        String(style === el.styleInput.value)
      );

      btn.addEventListener('click', () => setArtStyle(style));
      el.styleChips.appendChild(btn);

      const exBtn = document.createElement('button');
      exBtn.type = 'button';
      exBtn.className = 'mini-chip';
      exBtn.textContent = style;

      exBtn.addEventListener('click', () => {
        const preferred = getPreferredProviderId();

        if (preferred) selectProvider(preferred, true);

        setArtStyle(style);
        showToast(`Style set to ${style}.`);
      });

      el.exploreStyles.appendChild(exBtn);
    });
  }

  function setArtStyle(style) {
    if (!state.styles.includes(style)) return;

    el.styleInput.value = style;
    el.selectedStyleLabel.textContent = style;

    el.styleChips.querySelectorAll('.style-pill').forEach((btn) => {
      const active = btn.textContent === style;

      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function renderAspectRatios() {
    el.ratioGrid.textContent = '';

    state.aspectRatios.forEach((ratio) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        `ratio-btn${ratio.value === el.aspectRatioInput.value ? ' active' : ''}`;

      btn.dataset.ratio = ratio.value;
      btn.setAttribute('role', 'radio');
      btn.setAttribute(
        'aria-checked',
        String(ratio.value === el.aspectRatioInput.value)
      );

      const box = document.createElement('div');
      box.className = 'ratio-box';
      box.style.width = `${ratio.w}px`;
      box.style.height = `${ratio.h}px`;

      const label = document.createElement('span');
      label.textContent = ratio.short;

      const sub = document.createElement('small');
      sub.textContent = ratio.sub;

      btn.append(box, label, sub);
      btn.addEventListener('click', () => setAspectRatio(ratio.value));

      el.ratioGrid.appendChild(btn);
    });
  }

  function setAspectRatio(value) {
    const match = state.aspectRatios.find((r) => r.value === value);
    if (!match) return;

    el.aspectRatioInput.value = value;
    el.selectedRatioLabel.textContent = match.label;

    el.ratioGrid.querySelectorAll('.ratio-btn').forEach((btn) => {
      const active = btn.dataset.ratio === value;

      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function renderPromptSuggestions() {
    el.explorePrompts.textContent = '';
    el.workspaceSuggestions.textContent = '';

    EXAMPLE_PROMPTS.forEach((example) => {
      const exploreBtn = document.createElement('button');
      exploreBtn.type = 'button';
      exploreBtn.className = 'prompt-chip';
      exploreBtn.textContent = `${example.label} · ${example.style}`;

      exploreBtn.addEventListener('click', () => {
        applyPromptExample(example, true);
      });

      el.explorePrompts.appendChild(exploreBtn);

      const miniBtn = document.createElement('button');
      miniBtn.type = 'button';
      miniBtn.className = 'mini-chip';
      miniBtn.textContent = example.label;

      miniBtn.addEventListener('click', () => {
        applyPromptExample(example, false);
      });

      el.workspaceSuggestions.appendChild(miniBtn);
    });
  }

  function applyPromptExample(example, openWorkspace) {
    if (openWorkspace) {
      const targetId = getPreferredProviderId();

      if (targetId) selectProvider(targetId, true);
    }

    el.promptInput.value = example.prompt;

    if (state.styles.includes(example.style)) {
      setArtStyle(example.style);
    }

    if (state.aspectRatios.some((r) => r.value === example.ratio)) {
      setAspectRatio(example.ratio);
    }

    updateCounters();
    clearFormError();
    el.promptInput.focus();

    showToast(`Loaded "${example.label}" prompt.`);
  }

  /* --------------------------------------------------------------------------
     PROVIDER PRIORITY
     Cloudflare Workers AI is the preferred provider.
     -------------------------------------------------------------------------- */

  function getPreferredProviderId() {
    /*
     * Always prefer Cloudflare when it is configured, unless its status
     * explicitly reports a problem that prevents generation.
     */
    const unavailableStatuses = [
      'api_key_missing',
      'auth_failed',
      'quota_exhausted',
      'service_unavailable',
      'unsupported_api'
    ];

    const cloudflare = state.providers.find((provider) => {
      return (
        provider.id === 'cloudflare' &&
        provider.implemented &&
        provider.configured &&
        !unavailableStatuses.includes(provider.status)
      );
    });

    if (cloudflare) {
      return cloudflare.id;
    }

    /*
     * If Cloudflare is not usable, choose another connected provider.
     */
    const connected = state.providers.find((provider) => {
      return (
        provider.implemented &&
        provider.status === 'connected'
      );
    });

    if (connected) {
      return connected.id;
    }

    /*
     * Next fallback: another configured provider.
     */
    const configured = state.providers.find((provider) => {
      return (
        provider.implemented &&
        provider.configured &&
        !unavailableStatuses.includes(provider.status)
      );
    });

    if (configured) {
      return configured.id;
    }

    /*
     * Final fallback: first implemented provider.
     */
    const firstImpl = state.providers.find((provider) => {
      return provider.implemented;
    });

    return firstImpl
      ? firstImpl.id
      : (state.providers[0]?.id || null);
  }

  function renderWorkspaceSwitcher() {
    el.workspaceProviderTabs.textContent = '';

    state.providers.forEach((provider) => {
      const tab = document.createElement('button');
      tab.type = 'button';

      tab.className =
        `switcher-tab${state.selectedProviderId === provider.id ? ' active' : ''}`;

      tab.dataset.providerId = provider.id;
      tab.setAttribute('role', 'tab');
      tab.setAttribute(
        'aria-selected',
        String(state.selectedProviderId === provider.id)
      );

      const dot = document.createElement('span');
      dot.className = `switcher-dot ${provider.status}`;
      dot.setAttribute('aria-hidden', 'true');

      const textWrap = document.createElement('div');
      textWrap.className = 'switcher-tab-text';

      const name = document.createElement('span');
      name.className = 'switcher-tab-name';
      name.textContent = provider.name;

      const stateLabel = document.createElement('span');
      stateLabel.className = 'switcher-tab-state';
      stateLabel.textContent = provider.statusLabel;

      textWrap.append(name, stateLabel);
      tab.append(dot, textWrap);

      tab.addEventListener('click', () => {
        selectProvider(provider.id, false);
      });

      el.workspaceProviderTabs.appendChild(tab);
    });
  }

  function renderProviders() {
    el.providersGrid.textContent = '';
    el.providerSelect.textContent = '';

    const connectedCount = state.providers.filter(
      (p) => p.implemented && p.status === 'connected'
    ).length;

    const authFailedCount = state.providers.filter(
      (p) => p.status === 'auth_failed'
    ).length;

    const unverifiedCount = state.providers.filter(
      (p) => p.status === 'unverified'
    ).length;

    el.heroReadyCount.textContent = String(connectedCount);

    if (connectedCount > 0) {
      el.backendStatusBadge.textContent = `${connectedCount} Connected`;
      el.backendStatusBadge.className = 'frame-status online';
    } else if (authFailedCount > 0) {
      el.backendStatusBadge.textContent = 'Auth Failed';
      el.backendStatusBadge.className = 'frame-status offline';
    } else if (unverifiedCount > 0) {
      el.backendStatusBadge.textContent = 'Checking APIs…';
      el.backendStatusBadge.className = 'frame-status';
    } else {
      el.backendStatusBadge.textContent = 'Missing API Key';
      el.backendStatusBadge.className = 'frame-status';
    }

    state.providers.forEach((provider) => {
      const opt = document.createElement('option');
      opt.value = provider.id;
      opt.textContent = `${provider.name} — ${provider.statusLabel}`;

      el.providerSelect.appendChild(opt);

      const card = document.createElement('article');

      card.className =
        `glass-card provider-card reveal is-visible${state.selectedProviderId === provider.id ? ' selected' : ''}`;

      card.dataset.providerId = provider.id;

      const top = document.createElement('div');
      top.className = 'provider-card-top';

      const logo = document.createElement('div');
      logo.className = `provider-logo logo-${provider.id}`;
      logo.innerHTML = PROVIDER_LOGOS[provider.id] || '';

      const badge = document.createElement('span');
      badge.className = `status-badge ${getBadgeClass(provider.status)}`;
      badge.textContent = provider.statusLabel;

      top.append(logo, badge);

      const title = document.createElement('h3');
      title.textContent = provider.name;

      const vendor = document.createElement('p');
      vendor.className = 'provider-vendor';
      vendor.textContent = provider.vendor;

      const desc = document.createElement('p');
      desc.className = 'provider-desc';
      desc.textContent = provider.description;

      const tags = document.createElement('div');
      tags.className = 'provider-tags';

      const modelTag = document.createElement('span');
      modelTag.className = 'provider-tag';
      modelTag.textContent = provider.model;

      tags.appendChild(modelTag);

      (provider.features || []).forEach((feat) => {
        const fTag = document.createElement('span');
        fTag.className = 'provider-tag';
        fTag.textContent = feat;
        tags.appendChild(fTag);
      });

      const detail = document.createElement('p');
      detail.className = 'provider-status-detail';
      detail.textContent = provider.statusMessage || '';

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';

      selectBtn.className =
        `btn ${state.selectedProviderId === provider.id ? 'btn-primary' : 'btn-glass'} btn-sm`;

      selectBtn.textContent =
        state.selectedProviderId === provider.id
          ? 'Selected'
          : (provider.implemented ? 'Select Provider' : 'View Status');

      selectBtn.addEventListener('click', () => {
        selectProvider(provider.id, true);
      });

      card.append(top, title, vendor, desc, tags, detail, selectBtn);

      el.providersGrid.appendChild(card);
    });

    if (state.selectedProviderId) {
      el.providerSelect.value = state.selectedProviderId;
    }

    renderWorkspaceSwitcher();
    populateGalleryFilters();
  }

  function updateGenerateButtonLabel(provider) {
    if (!provider) return;

    if (provider.status === 'connected') {
      el.generateBtnText.textContent = `Generate with ${provider.name}`;
    } else if (provider.status === 'api_key_missing') {
      el.generateBtnText.textContent = 'Missing API Key';
    } else if (provider.status === 'auth_failed') {
      el.generateBtnText.textContent = 'Fix Credentials';
    } else if (provider.status === 'quota_exhausted') {
      el.generateBtnText.textContent = 'Quota Exhausted';
    } else {
      el.generateBtnText.textContent = `Generate with ${provider.name}`;
    }
  }

  function selectProvider(providerId, shouldScroll = false) {
    const provider = getProviderById(providerId);
    if (!provider) return;

    state.selectedProviderId = provider.id;

    el.workspace.hidden = false;
    el.providerSelect.value = provider.id;
    el.workspaceTitleProvider.textContent = provider.name;
    el.workspaceSubtitle.textContent = provider.vendor;
    el.providerSelectMeta.textContent = provider.statusLabel;

    el.providersGrid.querySelectorAll('.provider-card').forEach((card) => {
      const isSelected = card.dataset.providerId === provider.id;

      card.classList.toggle('selected', isSelected);

      const btn = card.querySelector('button');

      if (btn) {
        const cardProvider = getProviderById(card.dataset.providerId);

        btn.classList.toggle('btn-primary', isSelected);
        btn.classList.toggle('btn-glass', !isSelected);

        btn.textContent = isSelected
          ? 'Selected'
          : (cardProvider?.implemented ? 'Select Provider' : 'View Status');
      }
    });

    renderWorkspaceSwitcher();
    clearFormError();
    renderProviderBanner(provider);

    if (!provider.implemented) {
      el.unavailablePanel.hidden = false;

      el.unavailableReasonText.textContent =
        provider.unavailableReason ||
        'No supported API connection available.';

      el.workspaceGrid.hidden = true;
    } else {
      el.unavailablePanel.hidden = true;
      el.workspaceGrid.hidden = false;

      el.modelSelect.textContent = '';

      if (Array.isArray(provider.models) && provider.models.length > 0) {
        el.modelSelect.disabled = provider.models.length === 1;

        el.modelSupportMeta.textContent =
          provider.models.length > 1 ? 'Selectable' : 'Fixed model';

        provider.models.forEach((m) => {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = m.label;

          if (m.id === provider.defaultModel) {
            opt.selected = true;
          }

          el.modelSelect.appendChild(opt);
        });
      }

      el.qualitySelect.textContent = '';
      el.qualityFieldLabel.textContent =
        provider.qualityLabel || 'Quality / Speed';

      if (
        provider.supportsQuality &&
        Array.isArray(provider.qualityOptions) &&
        provider.qualityOptions.length > 0
      ) {
        el.qualitySelect.disabled = false;
        el.qualitySupportMeta.textContent = 'Supported';

        provider.qualityOptions.forEach((optItem) => {
          const opt = document.createElement('option');
          opt.value = optItem.value;
          opt.textContent = optItem.label;

          if (optItem.value === provider.defaultQuality) {
            opt.selected = true;
          }

          el.qualitySelect.appendChild(opt);
        });
      } else {
        el.qualitySelect.disabled = true;
        el.qualitySupportMeta.textContent = 'Not supported';

        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Default';

        el.qualitySelect.appendChild(opt);
      }

      const maxImg = Math.max(provider.maxImages || 1, 1);

      el.countSelect.textContent = '';
      el.countSelect.disabled = maxImg === 1;
      el.countSupportMeta.textContent = `Max ${maxImg}`;

      for (let i = 1; i <= maxImg; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `${i} ${i === 1 ? 'Image' : 'Images'}`;

        el.countSelect.appendChild(opt);
      }

      if (provider.imageCountNote) {
        el.countHint.textContent = provider.imageCountNote;
        el.countHint.hidden = false;
      } else {
        el.countHint.hidden = true;
      }

      if (provider.aspectRatioNote) {
        el.aspectRatioHint.textContent = provider.aspectRatioNote;
        el.aspectRatioHint.hidden = false;
      } else {
        el.aspectRatioHint.hidden = true;
      }

      el.negativePromptHint.textContent =
        provider.negativePromptNote || '';

      updateGenerateButtonLabel(provider);
    }

    if (shouldScroll) {
      el.workspace.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }
  }

  function renderProviderBanner(provider) {
    const banner = el.providerNoticeBanner;
    banner.textContent = '';

    if (!provider.implemented) {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;

    const strong = document.createElement('strong');
    const bodySpan = document.createElement('span');

    if (provider.status === 'api_key_missing') {
      banner.className = 'notice-banner warning';
      strong.textContent = 'Missing API Key: ';

      bodySpan.textContent = `${provider.statusMessage || ''} `;

      if (provider.billingNote) {
        bodySpan.textContent += `${provider.billingNote} `;
      }

      if (provider.docsUrl) {
        const a = document.createElement('a');

        a.href = provider.docsUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Get API key ↗';

        bodySpan.appendChild(a);
      }

      banner.append(strong, bodySpan);
      return;
    }

    if (provider.status === 'auth_failed') {
      banner.className = 'notice-banner error';
      strong.textContent = 'Authentication Failed: ';

      bodySpan.textContent =
        `${provider.statusMessage || 'Credentials were rejected.'} Check backend .env and click Re-check Status.`;

      banner.append(strong, bodySpan);
      return;
    }

    if (provider.status === 'quota_exhausted') {
      banner.className = 'notice-banner error';
      strong.textContent = 'Quota Exhausted: ';

      bodySpan.textContent =
        provider.statusMessage ||
        `${provider.name} account credits or quota are exhausted.`;

      banner.append(strong, bodySpan);
      return;
    }

    if (provider.status === 'service_unavailable') {
      banner.className = 'notice-banner warning';
      strong.textContent = 'Service Unavailable: ';

      bodySpan.textContent =
        provider.statusMessage ||
        `${provider.name} is temporarily unreachable.`;

      banner.append(strong, bodySpan);
      return;
    }

    if (provider.status === 'unverified') {
      banner.className = 'notice-banner info';
      strong.textContent = 'Unverified: ';

      bodySpan.textContent =
        provider.statusMessage ||
        'Key configured; verifying live connectivity…';

      banner.append(strong, bodySpan);
      return;
    }

    banner.className = 'notice-banner success';
    strong.textContent = 'Connected: ';

    const msg =
      provider.statusMessage ||
      `${provider.name} is verified and ready.`;

    bodySpan.textContent = provider.billingNote
      ? `${msg} ${provider.billingNote}`
      : msg;

    banner.append(strong, bodySpan);
  }

  /* --------------------------------------------------------------------------
     Fetch Dynamic Registry & Live Status
     -------------------------------------------------------------------------- */

  async function loadProviders({
    verify = true,
    force = false,
    silent = false
  } = {}) {
    if (!silent) {
      el.recheckStatusBtn.disabled = true;
      el.recheckStatusText.textContent =
        verify ? 'Checking…' : 'Loading…';
    }

    try {
      const url = verify
        ? `/api/providers/status${force ? '?force=true' : ''}`
        : '/api/providers';

      const response = await fetch(url, {
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();

      if (!data.success || !Array.isArray(data.providers)) {
        throw new Error('Unexpected provider payload');
      }

      state.providers = data.providers;

      if (Array.isArray(data.styles) && data.styles.length) {
        state.styles = data.styles;
        renderStyleChips();
      }

      if (Array.isArray(data.aspectRatios) && data.aspectRatios.length) {
        state.aspectRatios = data.aspectRatios;
        renderAspectRatios();
      }

      el.lastCheckedLabel.textContent = verify
        ? formatCheckedTime(data.checkedAt)
        : 'Checking live auth…';

      renderProviders();

      /*
       * AUTOMATIC PROVIDER SELECTION
       *
       * On first load, Cloudflare is selected automatically when configured.
       * A provider manually selected by the user is not overwritten.
       */
      if (!state.selectedProviderId) {
        const preferred = getPreferredProviderId();

        if (preferred) {
          selectProvider(preferred, false);
        }
      }

      if (state.selectedProviderId) {
        const current = getProviderById(state.selectedProviderId);

        if (current) {
          el.providerSelectMeta.textContent = current.statusLabel;
          renderProviderBanner(current);
          updateGenerateButtonLabel(current);
        }
      }

      if (force) {
        showToast('Provider status refreshed.', 'success');
      }
    } catch (error) {
      console.error('Provider loading error:', error);

      el.backendStatusBadge.textContent = 'Server Offline';
      el.backendStatusBadge.className = 'frame-status offline';
      el.lastCheckedLabel.textContent = 'Backend unreachable';

      if (!state.providers.length) {
        el.providersGrid.textContent = '';

        const errCard = document.createElement('div');
        errCard.className = 'glass-card provider-skeleton';

        errCard.textContent =
          'Could not reach the Pixora AI backend server. Make sure Node/Express is running on this port.';

        el.providersGrid.appendChild(errCard);
      }
    } finally {
      el.recheckStatusBtn.disabled = false;
      el.recheckStatusText.textContent = 'Re-check Status';
    }
  }

  /* --------------------------------------------------------------------------
     Generation Flow
     -------------------------------------------------------------------------- */

  function updateCounters() {
    const promptLen = el.promptInput.value.length;

    el.promptCounter.textContent = `${promptLen} / 1000`;
    el.promptCounter.classList.toggle('near-limit', promptLen >= 900);

    const negLen = el.negativePromptInput.value.length;

    el.negativeCounter.textContent = `${negLen} / 500`;
    el.negativeCounter.classList.toggle('near-limit', negLen >= 450);
  }

  function showFormError(msg) {
    el.formError.textContent = msg;
    el.formError.hidden = false;
  }

  function clearFormError() {
    el.formError.hidden = true;
    el.formError.textContent = '';
  }

  function setResultView(mode) {
    el.resultIdle.hidden = mode !== 'idle';
    el.resultLoading.hidden = mode !== 'loading';
    el.resultError.hidden = mode !== 'error';
    el.resultSuccess.hidden = mode !== 'success';

    const map = {
      idle: ['Idle', 'status-idle'],
      loading: ['Generating…', 'status-loading'],
      success: ['Completed', 'status-success'],
      error: ['Failed', 'status-error']
    };

    const [text, cls] = map[mode] || map.idle;

    el.resultStatusPill.textContent = text;
    el.resultStatusPill.className = `status-pill ${cls}`;
  }

  function startLoadingFeedback(providerName) {
    const startTime = Date.now();

    const stages = [
      [
        'Validating Prompt…',
        'Checking parameters securely on the backend server.'
      ],
      [
        `Connecting to ${providerName}…`,
        'Submitting your request to the official provider API.'
      ],
      [
        'Rendering Image…',
        'Waiting for the AI model to complete generation.'
      ],
      [
        'Finalizing Output…',
        'Validating image data before displaying.'
      ]
    ];

    let stageIdx = 0;

    el.loadingStageTitle.textContent = stages[0][0];
    el.loadingStageText.textContent = stages[0][1];
    el.elapsedTimer.textContent = '0s elapsed';

    state.timerInterval = setInterval(() => {
      el.elapsedTimer.textContent =
        `${Math.floor((Date.now() - startTime) / 1000)}s elapsed`;
    }, 1000);

    state.stageInterval = setInterval(() => {
      if (stageIdx < stages.length - 1) {
        stageIdx += 1;

        el.loadingStageTitle.textContent = stages[stageIdx][0];
        el.loadingStageText.textContent = stages[stageIdx][1];
      }
    }, 3000);
  }

  function stopLoadingFeedback() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }

    if (state.stageInterval) {
      clearInterval(state.stageInterval);
      state.stageInterval = null;
    }
  }

  function syncSingleProviderStatus(providerId, newState, message) {
    const p = getProviderById(providerId);

    if (!p || !STATUS_LABELS[newState]) return;

    p.status = newState;
    p.statusLabel = STATUS_LABELS[newState];
    p.connected = newState === 'connected';
    p.available = newState === 'connected';

    if (message) {
      p.statusMessage = message;
    }

    renderProviders();

    if (state.selectedProviderId === providerId) {
      el.providerSelectMeta.textContent = p.statusLabel;
      renderProviderBanner(p);
      updateGenerateButtonLabel(p);
    }
  }

  async function handleGenerate(event) {
    if (event) event.preventDefault();
    if (state.isGenerating) return;

    clearFormError();

    const provider = getProviderById(el.providerSelect.value);
    const prompt = el.promptInput.value.trim();
    const style = el.styleInput.value;
    const aspectRatio = el.aspectRatioInput.value;
    const negativePrompt = el.negativePromptInput.value.trim();
    const quality = el.qualitySelect.disabled
      ? ''
      : el.qualitySelect.value;

    const model = el.modelSelect.value || '';
    const count = Number(el.countSelect.value) || 1;

    if (!provider || !provider.implemented) {
      showFormError('Please select a supported AI provider.');
      return;
    }

    if (!prompt || prompt.length < 3) {
      showFormError(
        'Please enter a descriptive image prompt (at least 3 characters).'
      );

      el.promptInput.focus();
      return;
    }

    if (prompt.length > 1000) {
      showFormError('Prompt must be 1,000 characters or fewer.');
      return;
    }

    if (negativePrompt.length > 500) {
      showFormError('Negative prompt must be 500 characters or fewer.');
      return;
    }

    state.isGenerating = true;

    el.generateBtn.disabled = true;
    el.clearFormBtn.disabled = true;
    el.generateBtnText.textContent = 'Generating…';

    setResultView('loading');
    startLoadingFeedback(provider.name);

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          provider: provider.id,
          model,
          prompt,
          style,
          aspectRatio,
          negativePrompt,
          quality,
          count
        })
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data || !data.success || !data.imageUrl) {
        if (data?.providerStatus) {
          syncSingleProviderStatus(
            provider.id,
            data.providerStatus,
            data.error
          );
        }

        throw new Error(
          data?.error ||
          data?.message ||
          `Generation failed (HTTP ${response.status}).`
        );
      }

      syncSingleProviderStatus(
        provider.id,
        'connected',
        `Verified by live ${provider.name} generation.`
      );

      const images =
        Array.isArray(data.images) && data.images.length
          ? data.images
          : [{
              url: data.imageUrl,
              contentType: data.contentType || 'image/png'
            }];

      state.currentResult = { ...data, images };

      el.resultProviderBadge.textContent =
        data.providerLabel || data.provider;

      el.resultModelBadge.textContent = data.model || '';
      el.resultModelBadge.hidden = !data.model;

      el.resultStyleBadge.textContent = data.style || style;
      el.resultRatioBadge.textContent = data.aspectRatio || aspectRatio;
      el.resultPromptText.textContent = data.prompt || prompt;

      if (data.note) {
        el.resultNote.textContent = data.note;
        el.resultNote.hidden = false;
      } else {
        el.resultNote.hidden = true;
      }

      if (images.length > 1) {
        el.resultSingleWrap.hidden = true;
        el.resultMultiGrid.hidden = false;
        el.resultMultiGrid.textContent = '';

        images.forEach((imgObj) => {
          const tile = document.createElement('div');
          tile.className = 'result-multi-tile';

          const img = document.createElement('img');
          img.src = imgObj.url;
          img.alt = data.prompt;

          tile.appendChild(img);

          tile.addEventListener('click', () => {
            openLightbox({
              ...data,
              imageUrl: imgObj.url,
              contentType: imgObj.contentType
            });
          });

          el.resultMultiGrid.appendChild(tile);
        });
      } else {
        el.resultMultiGrid.hidden = true;
        el.resultSingleWrap.hidden = false;

        el.resultImage.src = images[0].url;
        el.resultImage.alt = data.prompt || 'AI generated artwork';
      }

      setResultView('success');

      let allSaved = true;

      images.forEach((imgObj) => {
        if (!addToGallery(data, imgObj.url, imgObj.contentType)) {
          allSaved = false;
        }
      });

      showToast(
        allSaved
          ? `Generated ${images.length} ${images.length === 1 ? 'image' : 'images'} and saved to gallery!`
          : 'Image generated (browser storage full, not all saved).',
        allSaved ? 'success' : 'info'
      );
    } catch (err) {
      console.error('Image generation error:', err);

      el.resultErrorText.textContent =
        err.message || 'Unable to generate image.';

      setResultView('error');

      showToast(
        err.message || 'Generation failed.',
        'error'
      );
    } finally {
      stopLoadingFeedback();

      state.isGenerating = false;

      el.generateBtn.disabled = false;
      el.clearFormBtn.disabled = false;

      const latest = getProviderById(el.providerSelect.value);

      if (latest) {
        updateGenerateButtonLabel(latest);
      }
    }
  }

  function clearForm() {
    el.promptInput.value = '';
    el.negativePromptInput.value = '';

    if (state.styles.includes('Cinematic')) {
      setArtStyle('Cinematic');
    }

    if (state.aspectRatios.some((r) => r.value === '1:1')) {
      setAspectRatio('1:1');
    }

    clearFormError();
    updateCounters();

    showToast('Prompt cleared.');
  }

  /* --------------------------------------------------------------------------
     Events & Scroll Reveals
     -------------------------------------------------------------------------- */

  function bindEvents() {
    el.hamburgerBtn.addEventListener('click', () => {
      const open = el.navLinks.classList.toggle('open');

      el.hamburgerBtn.classList.toggle('open', open);
      el.hamburgerBtn.setAttribute('aria-expanded', String(open));
    });

    el.navLinks.querySelectorAll('a, button').forEach((item) => {
      item.addEventListener('click', () => {
        el.navLinks.classList.remove('open');
        el.hamburgerBtn.classList.remove('open');

        el.hamburgerBtn.setAttribute('aria-expanded', 'false');
      });
    });

    document.querySelectorAll('[data-action="get-started"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preferred = getPreferredProviderId();

        if (preferred) {
          selectProvider(preferred, true);
        } else {
          document.getElementById('tools').scrollIntoView({
            behavior: 'smooth'
          });
        }
      });
    });

    document.querySelectorAll('[data-select-provider]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectProvider(btn.dataset.selectProvider, false);
      });
    });

    el.providerSelect.addEventListener('change', () => {
      selectProvider(el.providerSelect.value, false);
    });

    el.recheckStatusBtn.addEventListener('click', () => {
      loadProviders({
        verify: true,
        force: true
      });
    });

    el.randomPromptBtn.addEventListener('click', () => {
      const pick =
        EXAMPLE_PROMPTS[
          Math.floor(Math.random() * EXAMPLE_PROMPTS.length)
        ];

      applyPromptExample(pick, false);
    });

    el.promptInput.addEventListener('input', updateCounters);
    el.negativePromptInput.addEventListener('input', updateCounters);

    el.generateForm.addEventListener('submit', handleGenerate);

    el.clearFormBtn.addEventListener('click', clearForm);

    el.retryBtn.addEventListener('click', () => {
      handleGenerate();
    });

    el.generateAgainBtn.addEventListener('click', () => {
      handleGenerate();
    });

    el.downloadResultBtn.addEventListener('click', () => {
      triggerDownload(state.currentResult);
    });

    el.copyPromptBtn.addEventListener('click', () => {
      copyText(state.currentResult?.prompt);
    });

    el.openLightboxBtn.addEventListener('click', () => {
      openLightbox(state.currentResult);
    });

    el.fullSizeBtn.addEventListener('click', () => {
      openLightbox(state.currentResult);
    });

    el.lightboxCloseBtn.addEventListener('click', closeLightbox);
    el.lightboxBackdrop.addEventListener('click', closeLightbox);

    el.lightboxCopyBtn.addEventListener('click', () => {
      copyText(state.lightboxItem?.prompt);
    });

    el.lightboxDownloadBtn.addEventListener('click', () => {
      triggerDownload(state.lightboxItem);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el.lightboxModal.hidden) {
        closeLightbox();
      }
    });

    el.gallerySearch.addEventListener('input', renderGallery);
    el.galleryProviderFilter.addEventListener('change', renderGallery);
    el.galleryStyleFilter.addEventListener('change', renderGallery);

    el.resetGalleryFiltersBtn.addEventListener('click', () => {
      el.gallerySearch.value = '';
      el.galleryProviderFilter.value = 'all';
      el.galleryStyleFilter.value = 'all';

      renderGallery();
    });

    el.clearGalleryBtn.addEventListener('click', () => {
      if (
        window.confirm(
          'Delete all saved images from your browser gallery?'
        )
      ) {
        state.gallery = [];

        saveGallery();
        renderGallery();

        showToast('Gallery cleared.');
      }
    });

    const navAnchors = Array.from(
      el.navLinks.querySelectorAll('a.nav-link')
    );

    const sections = navAnchors
      .map((a) => document.querySelector(a.getAttribute('href')))
      .filter(Boolean);

    window.addEventListener(
      'scroll',
      () => {
        el.navbar.classList.toggle(
          'scrolled',
          window.scrollY > 24
        );

        const scrollPos = window.scrollY + 140;
        let currentId = sections[0]?.id;

        sections.forEach((sec) => {
          if (sec.offsetTop <= scrollPos) {
            currentId = sec.id;
          }
        });

        navAnchors.forEach((a) => {
          a.classList.toggle(
            'active',
            a.getAttribute('href') === `#${currentId}`
          );
        });
      },
      { passive: true }
    );
  }

  function setupScrollReveals() {
    if (!('IntersectionObserver' in window)) {
      document.querySelectorAll('.reveal').forEach((n) => {
        n.classList.add('is-visible');
      });

      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    document.querySelectorAll('.reveal').forEach((n) => {
      observer.observe(n);
    });
  }

  /* --------------------------------------------------------------------------
     Initialize Application
     -------------------------------------------------------------------------- */

  function init() {
    cacheElements();

    el.currentYear.textContent = String(new Date().getFullYear());

    state.gallery = loadGallery();

    renderPromptSuggestions();
    renderGallery();
    updateCounters();
    bindEvents();
    setupScrollReveals();

    /*
     * First load the provider configuration.
     * Then verify live provider connectivity.
     *
     * Cloudflare Workers AI is automatically selected when configured.
     */
    loadProviders({
      verify: false,
      silent: true
    }).then(() => {
      return loadProviders({
        verify: true,
        force: false
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();