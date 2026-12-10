const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const feedUrl = new URL('/api/videos', location.origin);
for (const key of ['creator', 'publication', 'town']) if (params.has(key)) feedUrl.searchParams.set(key, params.get(key));
if (!params.has('creator')) feedUrl.searchParams.set('creator', 'paul-hill');
if (params.get('theme') === 'light') document.body.classList.add('light');
if (feedUrl.searchParams.get('creator') !== 'paul-hill') $('channel-title').textContent = 'Stories from across Colorado';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let rotating = params.get('rotate') !== 'false' && !motion.matches;
let items = [], index = 0, playing = false, hovered = false, focused = false, inView = true;
let hls, hlsPromise, generation = 0, timer, refreshTimer;
let playbackRate = 1, loopEnabled = false, initialSelection = true;
let storyServiceReady = false, storyBusy = false, storyDraft = null;
let storyAuthReady = false, storyAuthenticated = false, storyUser = null;
let googleClientId = '', googleWorkspaceDomain = 'villagerpublishing.com', googleIdentityPromise;
let pendingStart = Math.max(0, Number(params.get('t')) || 0);
if (!Number.isFinite(pendingStart)) pendingStart = 0;
const activeVideo = () => $('media').querySelector('video');
const formatTime = seconds => {
  if (!Number.isFinite(seconds)) return '--:--';
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  return `${hours ? `${hours}:` : ''}${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

function updateTools() {
  const video = activeVideo();
  const ready = !!video && video.readyState >= 1;
  const recorded = ready && items[index]?.kind !== 'live' && Number.isFinite(video.duration);
  for (const id of ['skip-back', 'skip-forward', 'loop', 'share-time']) $(id).disabled = !recorded;
  $('speed').disabled = !ready || items[index]?.kind === 'live';
  $('toggle-play').disabled = !ready;
  $('toggle-play').textContent = video && !video.paused ? 'Pause' : 'Play';
  $('loop').setAttribute('aria-pressed', String(loopEnabled));
  $('pip').textContent = document.pictureInPictureElement ? 'Exit picture-in-picture' : 'Picture-in-picture';
  $('pip').setAttribute('aria-pressed', String(!!document.pictureInPictureElement));
  $('pip').disabled = !ready || !document.pictureInPictureEnabled || !video.requestPictureInPicture;
  $('fullscreen').disabled = !document.fullscreenEnabled;
  $('timecode').textContent = video ? `${formatTime(video.currentTime)} / ${formatTime(video.duration)}` : '00:00 / --:--';
}

function bindTools(video) {
  video.playbackRate = items[index]?.kind === 'live' ? 1 : playbackRate;
  video.loop = loopEnabled && items[index]?.kind !== 'live';
  video.addEventListener('loadedmetadata', () => {
    if (pendingStart && Number.isFinite(video.duration) && items[index]?.kind !== 'live') video.currentTime = Math.min(pendingStart, Math.max(0, video.duration - 0.1));
    pendingStart = 0;
    $('tools-status').textContent = items[index]?.kind === 'live' ? 'Live stream · recorded-video controls are unavailable.' : 'Playback tools ready. Choose a speed or loop this video.';
    updateTools();
  });
  for (const event of ['timeupdate', 'play', 'pause', 'durationchange', 'enterpictureinpicture', 'leavepictureinpicture']) video.addEventListener(event, updateTools);
  video.addEventListener('enterpictureinpicture', () => { $('tools-status').textContent = 'Picture-in-picture is open. Use Exit picture-in-picture to return here.'; });
  video.addEventListener('leavepictureinpicture', () => { $('tools-status').textContent = 'Video returned to this page.'; });
  video.addEventListener('ratechange', () => { playbackRate = video.playbackRate; $('speed').value = String(playbackRate); });
}

function shareUrl() {
  const url = new URL('/video/embed', location.origin);
  for (const key of ['creator', 'publication', 'town', 'theme']) if (params.has(key)) url.searchParams.set(key, params.get(key));
  url.searchParams.set('video', items[index].id);
  url.searchParams.set('rotate', 'false');
  const video = activeVideo();
  if ($('share-time').checked && !$('share-time').disabled && video) url.searchParams.set('t', String(Math.floor(video.currentTime)));
  return url.href;
}

async function copyShare(embed) {
  if (!items[index]) return;
  const url = shareUrl();
  let value = url;
  if (embed) {
    const frame = document.createElement('iframe');
    frame.src = url; frame.title = items[index].title; frame.width = '100%'; frame.height = '900';
    frame.style.border = '0'; frame.allow = 'autoplay; fullscreen; picture-in-picture'; frame.allowFullscreen = true; frame.loading = 'lazy';
    value = frame.outerHTML;
  }
  $('share-code').value = value;
  $('share-result').hidden = false;
  let copied = false;
  try { await navigator.clipboard.writeText(value); copied = true; } catch { /* Keep a selectable fallback. */ }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  $('tools-status').textContent = `${copied ? (embed ? 'Embed code copied.' : 'Video link copied.') : 'Copy the code below manually.'}${local ? ' Local preview only: this address works on this computer.' : ''}`;
  if (!copied) { $('share-code').focus(); $('share-code').select(); }
}

$('toggle-play').addEventListener('click', async () => {
  const video = activeVideo(); if (!video) return;
  if (video.paused) { try { await video.play(); } catch { $('tools-status').textContent = 'Playback could not start. Try the video controls.'; } }
  else video.pause();
});
for (const [id, offset] of [['skip-back', -10], ['skip-forward', 10]]) $(id).addEventListener('click', () => {
  const video = activeVideo(); if (video && Number.isFinite(video.duration)) video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + offset));
});
$('speed').addEventListener('change', () => { playbackRate = Number($('speed').value); const video = activeVideo(); if (video) video.playbackRate = playbackRate; });
$('loop').addEventListener('click', () => { loopEnabled = !loopEnabled; const video = activeVideo(); if (video) video.loop = loopEnabled; updateTools(); });
$('pip').addEventListener('click', async () => {
  try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await activeVideo()?.requestPictureInPicture(); }
  catch { $('tools-status').textContent = 'Picture-in-picture is unavailable in this browser or embed.'; }
});
$('fullscreen').addEventListener('click', async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await $('screen').requestFullscreen(); }
  catch { $('tools-status').textContent = 'Fullscreen is unavailable in this browser or embed.'; }
});
$('copy-link').addEventListener('click', () => copyShare(false));
$('copy-embed').addEventListener('click', () => copyShare(true));

function storyMarkdown() {
  if (!storyDraft) return '';
  const observations = storyDraft.visual_observations.map(value => `- ${value}`).join('\n');
  const questions = storyDraft.verification_questions.map(value => `- ${value}`).join('\n');
  return `# ${$('draft-headline').value.trim()}\n\n${$('draft-dek').value.trim()}\n\n${$('draft-body').value.trim()}\n\n## Suggested caption\n\n${$('draft-caption').value.trim()}\n\n## Observed in the video\n\n${observations || '- None returned'}\n\n## Verify before publication\n\n${questions || '- None returned'}\n\nAI DRAFT — HUMAN REVIEW REQUIRED`;
}

function updateStoryButton() {
  const item = items[index];
  $('generate-story').disabled = storyBusy || !storyServiceReady || !storyAuthenticated || !item || item.kind === 'live';
  $('generate-story').textContent = storyBusy ? 'Analyzing video…' : 'Generate draft from video';
  if (item?.kind === 'live' && !storyBusy) $('story-status').textContent = 'Record this live stream before generating a story draft.';
}

function clearStory() {
  storyDraft = null;
  $('story-result').hidden = true;
  for (const id of ['draft-headline', 'draft-dek', 'draft-body', 'draft-caption']) $(id).value = '';
  $('draft-observations').replaceChildren();
  $('draft-questions').replaceChildren();
}

function renderStory(draft) {
  storyDraft = draft;
  $('draft-headline').value = draft.headline;
  $('draft-dek').value = draft.dek;
  $('draft-body').value = draft.body;
  $('draft-caption').value = draft.suggested_caption;
  const listItems = values => values.map(value => { const item = document.createElement('li'); item.textContent = value; return item; });
  $('draft-observations').replaceChildren(...listItems(draft.visual_observations));
  $('draft-questions').replaceChildren(...listItems(draft.verification_questions));
  $('story-result').hidden = false;
  $('story-status').textContent = 'Draft ready for editing. Nothing has been published or saved.';
  $('story-result').scrollIntoView({ behavior: motion.matches ? 'instant' : 'smooth', block: 'nearest' });
}

async function checkStoryService() {
  try {
    const response = await fetch('/api/video-story', { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    const data = await response.json();
    storyServiceReady = response.ok && data.enabled === true;
    $('story-status').textContent = storyServiceReady
      ? storyAuthenticated
        ? 'Ready. The video is sent only when you press Generate; every result requires editorial review.'
        : `Sign in with your @${data.workspace_domain || googleWorkspaceDomain} Google Workspace account to generate a draft.`
      : data.reason || 'AI story drafting is not configured on this server.';
  } catch {
    storyServiceReady = false;
    $('story-status').textContent = 'AI story drafting is unavailable on this server.';
  }
  updateStoryButton();
}

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!googleIdentityPromise) googleIdentityPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('google-identity-script');
    const script = existing || document.createElement('script');
    script.id = 'google-identity-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('Google sign-in did not load.'));
    script.onerror = () => { script.remove(); googleIdentityPromise = null; reject(new Error('Google sign-in could not load.')); };
    if (!existing) document.head.append(script);
  });
  return googleIdentityPromise;
}

function updateStoryAuthUi() {
  const signin = $('google-signin');
  const signout = $('story-signout');
  signin.hidden = storyAuthenticated || !storyAuthReady || !googleClientId;
  signout.hidden = !storyAuthenticated;
  if (storyAuthenticated) {
    signin.replaceChildren();
    $('story-auth-status').textContent = `Signed in as ${storyUser?.email || 'Villager Publishing editor'}.`;
  }
  updateStoryButton();
}

async function handleGoogleCredential(result) {
  $('story-auth-status').textContent = 'Verifying your Villager Publishing account…';
  try {
    const response = await fetch('/api/video-story-auth', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({ credential: result.credential }),
    });
    const data = await response.json();
    if (!response.ok || !data.authenticated) throw new Error(data.error || 'Google sign-in could not be verified.');
    storyAuthenticated = true; storyUser = data.user || null;
    updateStoryAuthUi();
    await checkStoryService();
  } catch (error) {
    storyAuthenticated = false; storyUser = null;
    $('story-auth-status').textContent = error.message || 'Google sign-in could not be verified.';
    updateStoryAuthUi();
  }
}

async function renderGoogleSignIn() {
  const signin = $('google-signin');
  signin.replaceChildren();
  try {
    const identity = await loadGoogleIdentity();
    identity.initialize({ client_id: googleClientId, callback: handleGoogleCredential, hd: googleWorkspaceDomain, auto_select: false, cancel_on_tap_outside: true });
    identity.renderButton(signin, { theme: 'outline', size: 'large', shape: 'rectangular', text: 'signin_with', width: 240 });
  } catch (error) {
    $('story-auth-status').textContent = error.message || 'Google sign-in could not load.';
  }
}

async function checkStoryAuth() {
  try {
    const response = await fetch('/api/video-story-auth', { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
    const data = await response.json();
    storyAuthReady = response.ok && data.enabled === true;
    storyAuthenticated = storyAuthReady && data.authenticated === true;
    storyUser = storyAuthenticated ? data.user : null;
    googleClientId = storyAuthReady ? data.client_id || '' : '';
    googleWorkspaceDomain = data.workspace_domain || googleWorkspaceDomain;
    if (!storyAuthReady) $('story-auth-status').textContent = data.reason || 'Google Workspace sign-in is not configured on this server.';
    else if (!storyAuthenticated) $('story-auth-status').textContent = `Sign in with your @${googleWorkspaceDomain} Google Workspace account.`;
    updateStoryAuthUi();
    if (storyAuthReady && !storyAuthenticated && googleClientId) await renderGoogleSignIn();
  } catch {
    storyAuthReady = false; storyAuthenticated = false; storyUser = null; googleClientId = '';
    $('story-auth-status').textContent = 'Google Workspace sign-in is unavailable on this server.';
    updateStoryAuthUi();
  }
}

async function signOutStory() {
  try {
    const response = await fetch('/api/video-story-auth', { method: 'DELETE', signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error('sign-out-failed');
  } catch {
    $('story-auth-status').textContent = 'Sign out could not be completed. Try again.';
    return;
  }
  window.google?.accounts?.id?.disableAutoSelect();
  storyAuthenticated = false; storyUser = null; clearStory();
  $('story-auth-status').textContent = `Signed out. Sign in with your @${googleWorkspaceDomain} Google Workspace account.`;
  updateStoryAuthUi();
  if (storyAuthReady && googleClientId) await renderGoogleSignIn();
  await checkStoryService();
}

async function generateStory() {
  const item = items[index];
  if (!item || storyBusy || !storyServiceReady || !storyAuthenticated) return;
  storyBusy = true; clearStory(); updateStoryButton();
  $('story-status').textContent = 'Analyzing the video’s audio and visuals. This can take about a minute…';
  try {
    const response = await fetch('/api/video-story', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({ video_id: item.id, length: $('story-length').value, notes: $('story-notes').value }),
    });
    const data = await response.json();
    if (!response.ok || !data.draft) {
      if (response.status === 401 || data.requires_google_sign_in) {
        storyAuthenticated = false; storyUser = null;
        await checkStoryAuth();
      }
      throw new Error(data.error || 'The AI draft could not be generated.');
    }
    renderStory(data.draft);
  } catch (error) {
    $('story-status').textContent = error.name === 'TimeoutError' ? 'The AI draft timed out. Try again.' : error.message || 'The AI draft could not be generated.';
  } finally { storyBusy = false; updateStoryButton(); resize(); }
}

async function copyDraft(full) {
  const value = full ? storyMarkdown() : $('draft-body').value.trim();
  if (!value) return;
  try { await navigator.clipboard.writeText(value); $('story-status').textContent = full ? 'Full review draft copied.' : 'Story text copied.'; }
  catch { $('story-status').textContent = 'Clipboard access was blocked. Select the draft text and copy it manually.'; }
}

$('generate-story').addEventListener('click', generateStory);
$('copy-story').addEventListener('click', () => copyDraft(false));
$('copy-markdown').addEventListener('click', () => copyDraft(true));
$('clear-story').addEventListener('click', () => { clearStory(); $('story-status').textContent = 'Draft cleared. The source video was not changed.'; resize(); });
$('story-signout').addEventListener('click', signOutStory);

function resize() {
  let origin = '*';
  try { origin = new URL(document.referrer).origin; } catch { /* Direct iframe loads have no referrer. */ }
  if (window.parent !== window) window.parent.postMessage({ type: 'cnp-video:resize', height: document.querySelector('.channel').getBoundingClientRect().height }, origin);
}
new ResizeObserver(resize).observe(document.querySelector('.channel'));
new IntersectionObserver(entries => { inView = entries[0].isIntersecting; }).observe(document.querySelector('.channel'));

function cleanMedia() {
  generation += 1;
  hls?.destroy(); hls = null;
  const video = $('media').querySelector('video');
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
  $('media').replaceChildren();
  $('screen').classList.remove('playing');
  playing = false;
  updateTools();
}

function badge(item) {
  $('badge').textContent = item.live_status === 'live' ? 'Live' : item.kind === 'live' ? 'Live channel · status unconfirmed' : 'Recorded';
  $('badge').classList.toggle('live', item.live_status === 'live');
}

function thumbnail(item) {
  const box = document.createElement('div'); box.className = 'thumb';
  if (item.poster_url) {
    const img = document.createElement('img'); img.src = item.poster_url; img.alt = ''; img.loading = 'lazy';
    img.addEventListener('error', () => { img.remove(); box.textContent = '▶'; }, { once: true }); box.append(img);
  } else box.textContent = '▶';
  return box;
}

function renderPlaylist() {
  $('playlist').replaceChildren(...items.map((item, i) => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'clip';
    button.setAttribute('aria-label', `Select video: ${item.title}`);
    button.setAttribute('aria-current', String(index === i));
    const title = document.createElement('strong'); title.textContent = item.title;
    const credit = document.createElement('small'); credit.textContent = item.credit;
    button.append(thumbnail(item), title, credit); button.addEventListener('click', () => select(i));
    return button;
  }));
}

function rotationLabel() {
  $('rotation').textContent = rotating ? 'Pause slideshow' : 'Start slideshow';
  $('rotation').setAttribute('aria-pressed', String(!rotating));
  $('rotation').disabled = items.length < 2;
}

function details() {
  const item = items[index]; if (!item) return;
  $('title').textContent = item.title; $('description').textContent = item.description;
  $('credit').textContent = item.credit; $('position').textContent = `${index + 1} / ${items.length}`;
  $('play').setAttribute('aria-label', `Play video: ${item.title}`);
  badge(item);
  $('previous').disabled = $('next').disabled = items.length < 2;
  rotationLabel();
  updateStoryButton();
}

function select(next, preserveStart = false) {
  if (!items.length) return;
  if (!preserveStart) pendingStart = 0;
  cleanMedia(); index = (next + items.length) % items.length;
  const item = items[index];
  $('play').hidden = false;
  if (item.poster_url) {
    const img = document.createElement('img'); img.src = item.poster_url; img.alt = '';
    img.addEventListener('error', () => img.remove(), { once: true }); $('media').append(img);
  }
  $('share-result').hidden = true;
  clearStory();
  $('share-time').checked = false;
  $('tools-status').textContent = 'Press Watch video to enable playback tools.';
  updateTools();
  details();
  [...$('playlist').children].forEach((button, i) => button.setAttribute('aria-current', String(i === index)));
  const selected = $('playlist').children[index];
  if (selected) $('playlist').scrollTo({ left: $('playlist').scrollLeft + selected.getBoundingClientRect().left - $('playlist').getBoundingClientRect().left, behavior: motion.matches ? 'instant' : 'smooth' });
}

function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (!hlsPromise) hlsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = '/video/vendor/hls.min.js';
    script.onload = () => window.Hls ? resolve(window.Hls) : reject(new Error('Player unavailable'));
    script.onerror = () => { script.remove(); hlsPromise = null; reject(new Error('Player unavailable')); };
    document.head.append(script);
  });
  return hlsPromise;
}

function playbackError(item) {
  cleanMedia(); $('play').hidden = true;
  $('tools-status').textContent = 'Playback unavailable. Retry the video to enable playback tools.';
  const box = document.createElement('div'); box.className = 'playback-error';
  const text = document.createElement('p'); text.textContent = 'This video could not play here. Try again or open it directly.';
  const link = document.createElement('a'); link.textContent = 'Open video';
  link.href = item.playback.type === 'youtube' ? `https://www.youtube.com/watch?v=${item.playback.video_id}` : item.playback.url;
  link.target = '_blank'; link.rel = 'noopener noreferrer';
  const retry = document.createElement('button'); retry.textContent = 'Try again'; retry.type = 'button'; retry.addEventListener('click', play);
  box.append(text, link, retry); $('media').append(box);
}

async function play() {
  const item = items[index]; if (!item) return;
  cleanMedia(); const attempt = generation; playing = true;
  $('play').hidden = true; $('screen').classList.add('playing');
  if (item.playback.type === 'youtube') {
    const frame = document.createElement('iframe'); frame.title = item.title;
    frame.src = `https://www.youtube-nocookie.com/embed/${item.playback.video_id}?autoplay=1&rel=0`;
    frame.allow = 'autoplay; fullscreen; picture-in-picture'; frame.allowFullscreen = true;
    if (pendingStart) frame.src += `&start=${Math.floor(pendingStart)}`;
    pendingStart = 0;
    $('media').append(frame);
    $('tools-status').textContent = 'Use the YouTube player for playback speed and captions. Sharing tools are available below.';
    updateTools(); return;
  }
  const video = document.createElement('video'); video.controls = true; video.playsInline = true; video.preload = 'metadata';
  bindTools(video);
  $('tools-status').textContent = 'Loading video controls…';
  if (item.poster_url) video.poster = item.poster_url;
  if (item.captions.length) video.crossOrigin = 'anonymous';
  for (const caption of item.captions) {
    const track = document.createElement('track'); track.kind = 'captions'; track.src = caption.url; track.srclang = caption.language; track.label = caption.label; video.append(track);
  }
  video.addEventListener('error', () => { if (attempt === generation) playbackError(item); });
  // Once a viewer opens a player, only their navigation or the end of a clip moves it.
  video.addEventListener('ended', () => { if (attempt === generation && !video.loop && items.length > 1) select(index + 1); });
  $('media').append(video);
  try {
    if (item.playback.type === 'hls' && !video.canPlayType('application/vnd.apple.mpegurl')) {
      const Hls = await loadHls(); if (attempt !== generation) return;
      if (!Hls.isSupported()) throw new Error('HLS unavailable');
      hls = new Hls({ enableWorker: true });
      hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal && attempt === generation) playbackError(item); });
      hls.loadSource(item.playback.url); hls.attachMedia(video);
    } else video.src = item.playback.url;
    await video.play().catch(() => { /* Native controls remain available if autoplay is blocked. */ });
  } catch { if (attempt === generation) playbackError(item); }
}

async function refresh() {
  clearTimeout(refreshTimer);
  if (document.hidden) { refreshTimer = setTimeout(refresh, 30000); return; }
  try {
    const response = await fetch(feedUrl, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Feed unavailable');
    const data = await response.json();
    if (!Array.isArray(data.items)) throw new Error('Invalid feed');
    const previous = items[index]; items = data.items;
    const current = items.findIndex(item => item.id === previous?.id);
    const samePlayback = current >= 0 && JSON.stringify(previous.playback) === JSON.stringify(items[current].playback);
    const requested = initialSelection ? items.findIndex(item => item.id === params.get('video')) : -1;
    index = current >= 0 ? current : requested >= 0 ? requested : 0;
    if (initialSelection && params.has('video') && requested < 0) pendingStart = 0;
    $('viewer').hidden = !items.length;
    $('feed-message').textContent = items.length ? '' : 'Paul’s next report will appear here when it is published. There are no videos in this feed yet.';
    $('freshness').textContent = 'Feed updates every 30 seconds';
    renderPlaylist();
    if (!items.length) { cleanMedia(); rotationLabel(); }
    else if (samePlayback) details();
    else select(index, initialSelection);
    if (items.length) initialSelection = false;
  } catch {
    $('feed-message').textContent = items.length ? 'Updates are temporarily unavailable. Showing the last received playlist.' : 'Videos are temporarily unavailable. We’ll retry shortly.';
    $('freshness').textContent = 'Feed connection unavailable';
    for (const item of items) if (item.kind === 'live') item.live_status = 'unconfirmed';
    if (items.length) badge(items[index]);
  } finally { resize(); refreshTimer = setTimeout(refresh, 30000); }
}

$('play').addEventListener('click', play);
$('previous').addEventListener('click', () => select(index - 1));
$('next').addEventListener('click', () => select(index + 1));
$('rotation').addEventListener('click', () => { rotating = !rotating; rotationLabel(); });
document.querySelector('.channel').addEventListener('mouseenter', () => { hovered = true; });
document.querySelector('.channel').addEventListener('mouseleave', () => { hovered = false; });
document.querySelector('.channel').addEventListener('focusin', () => { focused = true; });
document.querySelector('.channel').addEventListener('focusout', event => { focused = document.querySelector('.channel').contains(event.relatedTarget); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
motion.addEventListener('change', () => { if (motion.matches) { rotating = false; rotationLabel(); } });
timer = setInterval(() => { if (rotating && !playing && !hovered && !focused && inView && !document.hidden && items.length > 1) select(index + 1); }, 8000);
window.addEventListener('pagehide', () => { clearInterval(timer); clearTimeout(refreshTimer); cleanMedia(); });
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
refresh();
checkStoryAuth().finally(checkStoryService);
