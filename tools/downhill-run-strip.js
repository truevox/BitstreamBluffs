import { MAX_STRIP_FILE_BYTES, openDownhillRunTrace } from '../src/systems/downhill-run-strip.js';
import { GhostLibrary } from '../src/systems/ghost/GhostLibrary.js';
import { listLocalRunStrips, openLocalRunStrip } from '../src/systems/downhill-run-strip-local.js';

const byId = (id) => document.getElementById(id);
const tapeFile = byId('tape'), loadStatus = byId('load-status');
const inspector = byId('inspector'), preview = byId('strip');
const artFrame = byId('run-art-frame'), art = byId('run-art'), artUnavailable = byId('art-unavailable');
const artDownloadButton = byId('art-download');
const startField = byId('start'), endField = byId('end'), sampleField = byId('sample');
const zoomIn = byId('zoom-in'), zoomOut = byId('zoom-out');
let trace = null, loadGeneration = 0;
let availableSaved = [], libraryPromise = null, cues = [];
const savedPicker = byId('saved-run'), savedStatus = byId('saved-status');
const openSavedButton = byId('open-saved');
function localLibrary() {
  if (!libraryPromise) libraryPromise = (async () => {
    const library = new GhostLibrary();
    await library.init();
    return library;
  })();
  return libraryPromise;
}
let start = 0, end = 1, selected = 0;
let previewUrl, downloadUrl, artUrl;

function releaseUrls() {
  URL.revokeObjectURL(previewUrl);
  URL.revokeObjectURL(downloadUrl);
  URL.revokeObjectURL(artUrl);
  previewUrl = downloadUrl = artUrl = undefined;
}

function svgUrl(svg) {
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
}

function clearInspector() {
  trace = null;
  cues = [];
  byId('cues').replaceChildren();
  byId('cue-status').textContent = '';
  inspector.hidden = true;
  preview.removeAttribute('src');
  art.removeAttribute('src');
  artFrame.hidden = artUnavailable.hidden = true;
  artDownloadButton.disabled = true;
  releaseUrls();
}

function showArt() {
  try {
    // Use SVG only as an image, never as HTML/SVG markup in the inspector.
    artUrl = svgUrl(trace.renderArt());
    art.src = artUrl;
    artFrame.hidden = false;
    artDownloadButton.disabled = false;
  } catch {
    // The optional artwork must not disable inspection or the existing export.
    artUnavailable.hidden = false;
  }
}

function updateSample() {
  const { x, y, tick, nominalSeconds } = trace.sample(selected);
  const number = (n) => Object.is(n, -0) ? '-0' : String(n);
  const label = `Sample ${selected + 1} · tick ${tick} · ${nominalSeconds.toFixed(3)} s nominal`;
  sampleField.setAttribute('aria-valuetext', `${selected + 1} of ${trace.count}`);
  byId('pose').textContent = `${label} · X ${number(x)} · Y ${number(y)}`;
  const url = svgUrl(trace.render({ start, end, selected }));
  preview.alt = `Recorded path for samples ${start + 1} to ${end + 1} of ${trace.count}, sampled pose ${selected + 1} marked`;
  preview.src = url;
  URL.revokeObjectURL(previewUrl);
  previewUrl = url;
}

function showInputCues() {
  const region = byId('cues');
  region.replaceChildren();
  if (!trace.cuesAvailable) {
    byId('cue-status').textContent = 'This tape has no valid bounded v1 input-cue stream. Poses remain inspectable.';
    return;
  }
  const visible = cues.filter(c => c.sample >= start && c.sample <= end);
  const shown = visible.slice(0, 36);
  byId('cue-status').textContent = visible.length ?
    `${visible.length} recorded cue(s) in this section; showing ${shown.length}. Zoom in for the rest.` :
    'No recorded cue presses in this section.';
  for (const cue of shown) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${cue.type} · tick ${cue.tick}`;
    button.addEventListener('click', () => {
      // Navigate to a two-or-more-sample neighborhood of this recorded cue.
      const span = Math.min(121, trace.count);
      const a = Math.max(0, Math.min(trace.count - span, cue.sample - Math.floor(span / 2)));
      openSection(a, a + span - 1);
      selected = cue.sample;
      sampleField.value = String(selected + 1);
      updateSample();
    });
    region.append(button);
  }
}

function openSection(first, last) {
  start = first;
  end = last;
  selected = Math.min(end, Math.max(start, selected));
  startField.value = String(start + 1);
  endField.value = String(end + 1);
  sampleField.min = String(start + 1);
  sampleField.max = String(end + 1);
  sampleField.value = String(selected + 1);
  zoomIn.disabled = end - start < 2;
  zoomOut.disabled = start === 0 && end === trace.count - 1;
  byId('section-error').textContent = '';
  byId('window-status').textContent = `Viewing samples ${start + 1}–${end + 1} of ${trace.count}. The highlighted ring marks the selected pose.`;
  updateSample();
  showInputCues();
}

function showSections() {
  const sections = byId('sections');
  sections.replaceChildren();
  const last = trace.count - 1, size = Math.min(6, last);
  for (let i = 0; i < size; i++) {
    // Neighboring sections share a boundary so no recorded segment is lost.
    const a = Math.floor(i * last / size), b = Math.floor((i + 1) * last / size);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Samples ${a + 1}–${b + 1}`;
    button.addEventListener('click', () => openSection(a, b));
    sections.append(button);
  }
}

async function readTape(file) {
  if (file.size > MAX_STRIP_FILE_BYTES) throw new RangeError('Use one GhostTape JSON file no larger than 2 MiB');
  // Decode strictly so corrupted text cannot be silently rewritten on read.
  const data = await file.arrayBuffer().catch(() => { throw new TypeError('Could not open the local file'); });
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); }
  catch { throw new TypeError('Expected a UTF-8 GhostTape JSON file'); }
  return openDownhillRunTrace(text);
}

function openTrace(opened, title) {
  trace = opened;
  cues = trace.inputCues();
  selected = 0;
  startField.max = String(trace.count - 1);
  endField.max = String(trace.count);
  showSections();
  openSection(0, trace.count - 1);
  showArt();
  inspector.hidden = false;
  loadStatus.textContent = `${title} ${trace.count} recorded poses. Local / Unverified. No physical replay or verification was performed.`;
}

byId('find-saved').addEventListener('click', async () => {
  const generation = ++loadGeneration;
  savedStatus.textContent = 'Reading local browser ghost roles…';
  savedStatus.classList.remove('error');
  openSavedButton.disabled = savedPicker.disabled = true;
  savedPicker.replaceChildren();
  availableSaved = [];
  try {
    const library = await localLibrary();
    const found = await listLocalRunStrips(library);
    if (generation !== loadGeneration) return;
    availableSaved = found;
    for (const [i, entry] of found.entries()) {
      const option = document.createElement('option');
      option.value = String(i); // Never expose the saved runId or seed as DOM option data.
      option.textContent = entry.label;
      savedPicker.append(option);
    }
    savedPicker.disabled = openSavedButton.disabled = !found.length;
    savedStatus.textContent = found.length ?
      `${found.length} saved run role(s) found. Select one to inspect.` :
      'No saved ghost runs found in this browser. You can still open a local GhostTape JSON file.';
  } catch (error) {
    if (generation !== loadGeneration) return;
    savedStatus.classList.add('error');
    savedStatus.textContent = error.message;
  }
});

openSavedButton.addEventListener('click', async () => {
  const index = Number(savedPicker.value), choice = availableSaved[index];
  if (!Number.isSafeInteger(index) || !choice) return;
  const generation = ++loadGeneration;
  clearInspector();
  savedStatus.textContent = 'Reading selected saved run locally…';
  savedStatus.classList.remove('error');
  loadStatus.textContent = '';
  try {
    const library = await localLibrary();
    const opened = await openLocalRunStrip(library, choice);
    if (generation !== loadGeneration) return;
    openTrace(opened, 'Saved browser run');
    savedStatus.textContent = 'Saved run opened without changing any ghost roles or replay data.';
    tapeFile.value = '';
  } catch (error) {
    if (generation !== loadGeneration) return;
    clearInspector();
    savedStatus.classList.add('error');
    savedStatus.textContent = error.message;
  }
});

tapeFile.addEventListener('change', async () => {
  const generation = ++loadGeneration;
  const file = tapeFile.files[0];
  clearInspector();
  loadStatus.classList.remove('error');
  loadStatus.textContent = file ? 'Reading local file…' : '';
  if (!file) return;
  try {
    const opened = await readTape(file);
    if (generation !== loadGeneration) return;
    openTrace(opened, 'Opened');
  } catch (error) {
    if (generation !== loadGeneration) return;
    clearInspector();
    loadStatus.classList.add('error');
    loadStatus.textContent = error.message;
  }
});

byId('section-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!trace) return;
  const a = startField.valueAsNumber - 1, b = endField.valueAsNumber - 1;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b >= trace.count || a >= b) {
    byId('section-error').textContent = 'Choose a first sample before the last sample.';
    return;
  }
  openSection(a, b);
});

byId('all').addEventListener('click', () => { if (trace) openSection(0, trace.count - 1); });
sampleField.addEventListener('input', () => {
  if (!trace) return;
  selected = sampleField.valueAsNumber - 1;
  updateSample();
});

function zoom(factor) {
  if (!trace) return;
  const count = Math.min(trace.count, Math.max(2, Math.ceil((end - start + 1) * factor)));
  const left = factor < 1 ? start : 0, right = (factor < 1 ? end : trace.count - 1) - count + 1;
  const first = Math.max(left, Math.min(right, selected - Math.floor((count - 1) / 2)));
  openSection(first, first + count - 1);
}
zoomIn.addEventListener('click', () => zoom(0.5));
zoomOut.addEventListener('click', () => zoom(2));

artDownloadButton.addEventListener('click', () => {
  // Export precisely the previewed full-run V1 image, not a zoomed strip or
  // any original GhostTape/user metadata. The same object URL is invalidated
  // as soon as the current tape is replaced or rejected.
  if (!trace || !artUrl || artDownloadButton.disabled) return;
  const link = document.createElement('a');
  link.href = artUrl;
  link.download = 'bitstream-bluffs-run-dna-v1.svg';
  link.click();
});

byId('download').addEventListener('click', () => {
  if (!trace) return;
  // Keep exports tied to the section, not the transient inspection cursor.
  URL.revokeObjectURL(downloadUrl);
  downloadUrl = svgUrl(trace.render({ start, end }));
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = 'downhill-run-strip.svg';
  link.click();
});
window.addEventListener('pagehide', (event) => { if (!event.persisted) releaseUrls(); });
