import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const CONFIG = {
  port: Number(process.env.PORT || 3000),
  sheetCsvUrl: (process.env.SHEET_CSV_URL || '').trim(),
  localCsvPath: process.env.LOCAL_CSV_PATH || path.join(__dirname, 'data', 'projects.csv'),
  cacheTtlMs: Number(process.env.CACHE_TTL_SECONDS || 60) * 1000,
  siteTitle: process.env.SITE_TITLE || 'Student Code.org Gallery',
  siteSubtitle: process.env.SITE_SUBTITLE || 'Interactive apps, games, and websites built by students',
  adminToken: (process.env.ADMIN_TOKEN || '').trim(),
};

const LAB_SPECS = {
  applab: { label: 'App Lab', width: 392, height: 620, responsive: false },
  gamelab: { label: 'Game Lab', width: 440, height: 620, responsive: false },
  spritelab: { label: 'Sprite Lab', width: 440, height: 620, responsive: false },
  playlab: { label: 'Play Lab', width: 440, height: 620, responsive: false },
  artist: { label: 'Artist', width: 440, height: 620, responsive: false },
  dance: { label: 'Dance Party', width: 440, height: 620, responsive: false },
  poetry: { label: 'Poetry', width: 440, height: 620, responsive: false },
  weblab: { label: 'Web Lab', width: 960, height: 640, responsive: true },
};

let cache = { projects: [], fetchedAt: 0, source: 'none' };

function isTruthy(val) {
  return ['true', 'yes', '1', 'y', 'approved'].includes(String(val ?? '').trim().toLowerCase());
}

function normalizeCodeOrgUrl(rawUrl, explicitLab = '') {
  if (!rawUrl) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  // Block non-HTTP(S) schemes (e.g., javascript:)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  // Match studio.code.org/projects/<lab>/<id>[/view|/edit|/embed]
  const studioMatch = parsed.pathname.match(/^\/projects\/([a-z0-9_-]+)\/([^/?#]+)/i);
  if (parsed.hostname.endsWith('code.org') && studioMatch) {
    const labKey = studioMatch[1].toLowerCase();
    const projectId = studioMatch[2];
    const spec = LAB_SPECS[labKey] || { label: labKey, width: 440, height: 620, responsive: false };

    return {
      lab: explicitLab.trim() || spec.label,
      viewUrl: `https://studio.code.org/projects/${labKey}/${projectId}`,
      embedUrl: `https://studio.code.org/projects/${labKey}/${projectId}/embed`,
      embedWidth: spec.width,
      embedHeight: spec.height,
      responsive: spec.responsive,
    };
  }

  // Match Web Lab hosted sites on codeprojects.org
  if (parsed.hostname.endsWith('codeprojects.org')) {
    return {
      lab: explicitLab.trim() || LAB_SPECS.weblab.label,
      viewUrl: parsed.href,
      embedUrl: parsed.href,
      embedWidth: LAB_SPECS.weblab.width,
      embedHeight: LAB_SPECS.weblab.height,
      responsive: true,
    };
  }

  // Generic safe HTTPS fallback
  return {
    lab: explicitLab.trim() || 'Project',
    viewUrl: parsed.href,
    embedUrl: parsed.href,
    embedWidth: 960,
    embedHeight: 640,
    responsive: true,
  };
}

function normalizeRow(row, index) {
  // Lowercase and trim all header keys for resilience against sheet edits
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    clean[k.trim().toLowerCase()] = typeof v === 'string' ? v.trim() : v;
  }

  // If an "approved" column exists, require it to be truthy
  if ('approved' in clean && !isTruthy(clean.approved)) {
    return null;
  }

  const urlInfo = normalizeCodeOrgUrl(clean.url || clean.project_url || clean.link, clean.lab || clean.type || '');
  if (!urlInfo) return null;

  const thumbnail = (clean.thumbnail || clean.image || '').trim();
  const safeThumb = /^https?:\/\//i.test(thumbnail) ? thumbnail : '';

  return {
    id: clean.id || `proj-${index + 1}`,
    title: clean.title || clean.project_name || 'Untitled Project',
    student: clean.student || clean.author || 'Anonymous',
    classGroup: clean.class || clean.period || clean.term || 'General',
    description: clean.description || '',
    featured: isTruthy(clean.featured),
    thumbnail: safeThumb,
    ...urlInfo,
  };
}

async function fetchCsvText() {
  if (CONFIG.sheetCsvUrl) {
    const res = await fetch(CONFIG.sheetCsvUrl, {
      headers: { Accept: 'text/csv' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Google Sheet fetch failed (${res.status})`);
    return { text: await res.text(), source: 'google-sheets' };
  }

  const text = await fs.readFile(CONFIG.localCsvPath, 'utf8');
  return { text, source: 'local-csv' };
}

async function loadProjects(force = false) {
  const isFresh = Date.now() - cache.fetchedAt < CONFIG.cacheTtlMs;
  if (!force && cache.fetchedAt > 0 && isFresh) {
    return cache;
  }

  try {
    const { text, source } = await fetchCsvText();
    const records = parse(text, {
      columns: true,
      skip_empty_lines: true,
      bom: true,
      relax_column_count: true,
    });

    const projects = records
      .map((row, idx) => normalizeRow(row, idx))
      .filter(Boolean)
      .sort((a, b) => Number(b.featured) - Number(a.featured));

    cache = { projects, fetchedAt: Date.now(), source };
    return cache;
  } catch (err) {
    console.error('[gallery] Refresh failed:', err.message);
    if (cache.fetchedAt > 0) {
      return cache; // Serve stale cache rather than failing
    }
    throw err;
  }
}

app.use(express.static(path.join(__dirname, 'public')));

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, cachedCount: cache.projects.length, source: cache.source });
});

app.get('/api/config', (_req, res) => {
  res.json({
    title: CONFIG.siteTitle,
    subtitle: CONFIG.siteSubtitle,
  });
});

app.get('/api/projects', async (_req, res) => {
  try {
    const data = await loadProjects(false);
    res.json({
      projects: data.projects,
      updatedAt: new Date(data.fetchedAt).toISOString(),
      source: data.source,
    });
  } catch (err) {
    res.status(502).json({ error: 'Unable to load project catalog.' });
  }
});

// Optional instant cache-bust endpoint (e.g. POST /api/refresh with x-admin-token)
app.post('/api/refresh', async (req, res) => {
  if (CONFIG.adminToken && req.header('x-admin-token') !== CONFIG.adminToken) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const data = await loadProjects(true);
    res.json({ refreshed: true, count: data.projects.length });
  } catch {
    res.status(502).json({ error: 'Refresh failed' });
  }
});

app.listen(CONFIG.port, () => {
  console.log(`[gallery] Running on http://localhost:${CONFIG.port}`);
  console.log(`[gallery] Source: ${CONFIG.sheetCsvUrl ? 'Google Sheets CSV' : CONFIG.localCsvPath}`);
});