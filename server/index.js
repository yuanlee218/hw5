const path = require('path');
const fs = require('fs');

// Load env from env/.env (try project root first, then relative to server)
const projectRoot = process.cwd();
const envPaths = [
  path.join(projectRoot, 'env', '.env'),
  path.join(__dirname, '..', 'env', '.env'),
  path.join(projectRoot, '.env'),
];
for (const envPath of envPaths) {
  if (fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath, override: true });
    break;
  }
}
require('dotenv').config({ override: true });

const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const URI = process.env.REACT_APP_MONGODB_URI || process.env.MONGODB_URI || process.env.REACT_APP_MONGO_URI;
const DB = 'chatapp';

let db;

async function connect() {
  if (!URI || typeof URI !== 'string' || !URI.startsWith('mongodb')) {
    throw new Error('MongoDB URI not set or invalid. Set REACT_APP_MONGODB_URI or MONGODB_URI in env/.env');
  }
  const client = await MongoClient.connect(URI);
  db = client.db(DB);
  console.log('MongoDB connected');
}

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="font-family:sans-serif;padding:2rem;background:#00356b;color:white;min-height:100vh;display:flex;align-items:center;justify-content:center;margin:0">
        <div style="text-align:center">
          <h1>Chat API Server</h1>
          <p>Backend is running. Use the React app at <a href="http://localhost:3000" style="color:#ffd700">localhost:3000</a></p>
          <p><a href="/api/status" style="color:#ffd700">Check DB status</a></p>
        </div>
      </body>
    </html>
  `);
});

app.get('/api/status', async (req, res) => {
  try {
    const usersCount = await db.collection('users').countDocuments();
    const sessionsCount = await db.collection('sessions').countDocuments();
    res.json({ usersCount, sessionsCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Users ────────────────────────────────────────────────────────────────────

app.post('/api/users', async (req, res) => {
  try {
    const { username, password, email, firstName, lastName } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = String(username).trim().toLowerCase();
    const existing = await db.collection('users').findOne({ username: name });
    if (existing) return res.status(400).json({ error: 'Username already exists' });
    const hashed = await bcrypt.hash(password, 10);
    await db.collection('users').insertOne({
      username: name,
      password: hashed,
      email: email ? String(email).trim().toLowerCase() : null,
      firstName: firstName ? String(firstName).trim() : null,
      lastName: lastName ? String(lastName).trim() : null,
      createdAt: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password required' });
    const name = username.trim().toLowerCase();
    const user = await db.collection('users').findOne({ username: name });
    if (!user) return res.status(401).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid password' });
    res.json({
      ok: true,
      username: name,
      firstName: user.firstName || null,
      lastName: user.lastName || null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Sessions ─────────────────────────────────────────────────────────────────

app.get('/api/sessions', async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ error: 'username required' });
    const sessions = await db
      .collection('sessions')
      .find({ username })
      .sort({ createdAt: -1 })
      .toArray();
    res.json(
      sessions.map((s) => ({
        id: s._id.toString(),
        agent: s.agent || null,
        title: s.title || null,
        createdAt: s.createdAt,
        messageCount: (s.messages || []).length,
      }))
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/sessions', async (req, res) => {
  try {
    const { username, agent } = req.body;
    if (!username) return res.status(400).json({ error: 'username required' });
    const { title } = req.body;
    const result = await db.collection('sessions').insertOne({
      username,
      agent: agent || null,
      title: title || null,
      createdAt: new Date().toISOString(),
      messages: [],
    });
    res.json({ id: result.insertedId.toString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/sessions/:id', async (req, res) => {
  try {
    await db.collection('sessions').deleteOne({ _id: new ObjectId(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/sessions/:id/title', async (req, res) => {
  try {
    const { title } = req.body;
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: { title } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Messages ─────────────────────────────────────────────────────────────────

app.post('/api/messages', async (req, res) => {
  try {
    const { session_id, role, content, imageData, charts, toolCalls } = req.body;
    if (!session_id || !role || content === undefined)
      return res.status(400).json({ error: 'session_id, role, content required' });
    const msg = {
      role,
      content,
      timestamp: new Date().toISOString(),
      ...(imageData && {
        imageData: Array.isArray(imageData) ? imageData : [imageData],
      }),
      ...(charts?.length && { charts }),
      ...(toolCalls?.length && { toolCalls }),
    };
    await db.collection('sessions').updateOne(
      { _id: new ObjectId(session_id) },
      { $push: { messages: msg } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const { session_id } = req.query;
    if (!session_id) return res.status(400).json({ error: 'session_id required' });
    const doc = await db
      .collection('sessions')
      .findOne({ _id: new ObjectId(session_id) });
    const raw = doc?.messages || [];
    const msgs = raw.map((m, i) => {
      const arr = m.imageData
        ? Array.isArray(m.imageData)
          ? m.imageData
          : [m.imageData]
        : [];
      return {
        id: `${doc._id}-${i}`,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        images: arr.length
          ? arr.map((img) => ({ data: img.data, mimeType: img.mimeType }))
          : undefined,
        charts: m.charts?.length ? m.charts : undefined,
        toolCalls: m.toolCalls?.length ? m.toolCalls : undefined,
      };
    });
    res.json(msgs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Generate image (placeholder: SVG from prompt; replace with Imagen/API for production) ─
app.post('/api/generate-image', async (req, res) => {
  try {
    const { prompt, imageBase64, mimeType } = req.body || {};
    const text = (prompt || 'Generated image').slice(0, 200);
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
  <rect width="400" height="300" fill="#1e293b"/>
  <text x="200" y="140" font-family="Arial,sans-serif" font-size="16" fill="#e2e8f0" text-anchor="middle">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text>
  <text x="200" y="165" font-family="Arial,sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">${imageBase64 ? 'With anchor image' : 'Text-to-image placeholder'}</text>
</svg>`;
    const base64 = Buffer.from(svg, 'utf8').toString('base64');
    res.json({ imageData: { data: base64, mimeType: 'image/svg+xml' } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── YouTube Channel Data (no API key required: uses bundled sample for Veritasium) ─

const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || process.env.REACT_APP_YOUTUBE_API_KEY;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const VERITASIUM_SAMPLE_PATH = path.join(PUBLIC_DIR, 'veritasium_channel.json');

function parseChannelHandle(url) {
  if (!url || typeof url !== 'string') return null;
  const u = url.trim();
  const match = u.match(/youtube\.com\/@([^/?]+)/i) || u.match(/youtube\.com\/channel\/([^/?]+)/i) || u.match(/youtube\.com\/c\/([^/?]+)/i);
  if (match) return match[1];
  if (u.startsWith('@')) return u.slice(1).split(/[/?]/)[0];
  return u.split(/[/?]/)[0] || null;
}

const DEFAULT_SAMPLE = {
  channelTitle: 'Veritasium',
  channelId: 'UCHnyfMqiRRG1u-2MsSQLbXA',
  channelHandle: 'veritasium',
  videos: [
    { videoId: 'sample1', title: 'Sample Video 1', description: 'Sample', duration: 'PT10M30S', publishedAt: '2024-01-15T00:00:00Z', viewCount: 1000000, likeCount: 50000, commentCount: 2000, thumbnailUrl: 'https://i.ytimg.com/vi/sample1/mqdefault.jpg', videoUrl: 'https://www.youtube.com/watch?v=sample1' },
    { videoId: 'sample2', title: 'Sample Video 2', description: 'Sample', duration: 'PT8M0S', publishedAt: '2024-02-01T00:00:00Z', viewCount: 500000, likeCount: 25000, commentCount: 1000, thumbnailUrl: 'https://i.ytimg.com/vi/sample2/mqdefault.jpg', videoUrl: 'https://www.youtube.com/watch?v=sample2' },
  ],
};

function readVeritasiumSample(maxVideos) {
  try {
    const raw = fs.readFileSync(VERITASIUM_SAMPLE_PATH, 'utf8');
    const data = JSON.parse(raw);
    const videos = Array.isArray(data.videos) ? data.videos.slice(0, maxVideos) : [];
    return { channelTitle: data.channelTitle || 'Veritasium', channelId: data.channelId || '', channelHandle: 'veritasium', videos };
  } catch (err) {
    const result = { ...DEFAULT_SAMPLE, videos: DEFAULT_SAMPLE.videos.slice(0, maxVideos) };
    try {
      fs.writeFileSync(VERITASIUM_SAMPLE_PATH, JSON.stringify({ ...DEFAULT_SAMPLE }, null, 2), 'utf8');
    } catch (_) {}
    return result;
  }
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function extractYtInitialData(html) {
  const start = html.indexOf('ytInitialData');
  if (start === -1) return null;
  const braceStart = html.indexOf('{', start);
  if (braceStart === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  let end = braceStart;
  const q = (c) => c === '"' || c === "'";
  for (let i = braceStart; i < html.length; i++) {
    const c = html[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (c === '\\' && inString) {
      escape = true;
      continue;
    }
    if (q(c)) {
      if (!inString) inString = c;
      else if (inString === c) inString = false;
      continue;
    }
    if (inString) continue;
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  try {
    return JSON.parse(html.slice(braceStart, end));
  } catch (_) {
    return null;
  }
}

function parseVideoCount(str) {
  if (!str || typeof str !== 'string') return 0;
  const s = str.replace(/\s/g, '').replace(/,/g, '').toLowerCase();
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  if (s.includes('k') || s.includes('k views')) return Math.round(num * 1000);
  if (s.includes('m') || s.includes('m views')) return Math.round(num * 1000000);
  if (s.includes('b')) return Math.round(num * 1000000000);
  return isNaN(num) ? 0 : Math.round(num);
}

function parseDurationToIso(dur) {
  if (!dur || typeof dur !== 'string') return null;
  const m = dur.match(/(?:(\d+):)?(\d+):(\d+)/);
  if (m) {
    const h = parseInt(m[1] || 0, 10);
    const min = parseInt(m[2], 10);
    const s = parseInt(m[3], 10);
    return `PT${h}H${min}M${s}S`;
  }
  const m2 = dur.match(/(\d+):(\d+)/);
  if (m2) return `PT${parseInt(m2[1], 10)}M${parseInt(m2[2], 10)}S`;
  return null;
}

function extractVideosFromInitialData(data, maxVideos) {
  const videos = [];
  try {
    const contents = data?.contents?.twoColumnBrowseResultsRenderer?.tabs;
    if (!Array.isArray(contents)) return { channelTitle: '', channelId: '', videos: [] };
    let tabContent = null;
    for (const t of contents) {
      const tab = t?.tabRenderer;
      if (!tab) continue;
      const title = (tab?.title || '').toLowerCase?.() || '';
      const content = tab?.content?.richGridRenderer ? tab.content : null;
      if (content && (title === 'videos' || title === 'video')) {
        tabContent = tab.content;
        break;
      }
    }
    if (!tabContent?.richGridRenderer?.contents) {
      const firstWithGrid = contents.find((t) => t?.tabRenderer?.content?.richGridRenderer);
      tabContent = firstWithGrid?.tabRenderer?.content;
    }
    if (!tabContent?.richGridRenderer?.contents) return { channelTitle: '', channelId: '', videos: [] };
    const channelTitle = data?.metadata?.channelMetadataRenderer?.title || '';
    const channelId = data?.metadata?.channelMetadataRenderer?.externalId || '';
    const gridContents = tabContent.richGridRenderer.contents;
    for (const item of gridContents) {
      if (videos.length >= maxVideos) break;
      const richItem = item?.richItemRenderer?.content?.videoRenderer;
      const reelItem = item?.richItemRenderer?.content?.reelItemRenderer;
      const vid = richItem || reelItem;
      if (!vid) continue;
      const videoId = vid?.videoId || vid?.navigationEndpoint?.watchEndpoint?.videoId;
      if (!videoId) continue;
      const title = vid?.title?.runs?.[0]?.text || vid?.title?.accessibility?.accessibilityData?.label || '';
      const viewText = vid?.viewCountText?.simpleText || vid?.viewCountText?.runs?.[0]?.text || vid?.shortViewCount?.simpleText || '';
      const viewCount = parseVideoCount(viewText);
      const thumb = vid?.thumbnail?.thumbnails;
      const thumbnailUrl = Array.isArray(thumb) && thumb.length > 0 ? thumb[thumb.length - 1].url : '';
      let duration = vid?.lengthText?.simpleText || vid?.accessibility?.accessibilityData?.label?.match(/(\d+:\d+(?::\d+)?)/)?.[1] || null;
      const publishedText = vid?.publishedTimeText?.simpleText || '';
      videos.push({
        videoId,
        title,
        description: '',
        duration: parseDurationToIso(duration) || duration || null,
        publishedAt: publishedText || null,
        viewCount,
        likeCount: 0,
        commentCount: 0,
        thumbnailUrl: !thumbnailUrl ? '' : thumbnailUrl.startsWith('//') ? `https:${thumbnailUrl}` : thumbnailUrl.startsWith('http') ? thumbnailUrl : `https://www.youtube.com${thumbnailUrl}`,
        videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        transcript: null,
      });
    }
    return { channelTitle, channelId, videos };
  } catch (err) {
    return { channelTitle: '', channelId: '', videos: [] };
  }
}

async function fetchChannelAndVideosNoKey(handle, maxVideos, onProgress) {
  onProgress?.({ percent: 10, message: 'Loading channel page...' });
  const isChannelId = handle.length === 24 && handle.startsWith('UC');
  const videosUrl = isChannelId
    ? `https://www.youtube.com/channel/${handle}/videos`
    : `https://www.youtube.com/${handle.startsWith('@') ? handle : '@' + handle}/videos`;
  const res = await fetch(videosUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) throw new Error(`Channel not found or unavailable (${res.status}). Try a different channel URL.`);
  const html = await res.text();
  onProgress?.({ percent: 40, message: 'Parsing video list...' });
  const data = extractYtInitialData(html);
  if (!data) throw new Error('Could not read channel data from YouTube. The page format may have changed.');
  const { channelTitle, channelId, videos } = extractVideosFromInitialData(data, maxVideos);
  if (videos.length === 0) throw new Error('No videos found on this channel or the page format changed.');
  onProgress?.({ percent: 95, message: 'Finalizing...' });
  return {
    channelTitle: channelTitle || handle,
    channelId: channelId || '',
    channelHandle: handle.replace(/^@/, ''),
    videos: videos.slice(0, maxVideos),
  };
}

async function fetchChannelAndVideos(handle, maxVideos, onProgress) {
  const key = YOUTUBE_API_KEY;
  if (!key) {
    return fetchChannelAndVideosNoKey(handle, maxVideos, onProgress);
  }

  onProgress?.({ percent: 5, message: 'Fetching channel...' });
  const isChannelId = handle.length === 24 && handle.startsWith('UC');
  const channelsUrl = isChannelId
    ? `https://www.googleapis.com/youtube/v3/channels?part=id,snippet,contentDetails&id=${encodeURIComponent(handle)}&key=${key}`
    : `https://www.googleapis.com/youtube/v3/channels?part=id,snippet,contentDetails&forHandle=${encodeURIComponent(handle)}&key=${key}`;
  const channelRes = await fetch(channelsUrl);
  if (!channelRes.ok) {
    const err = await channelRes.text();
    throw new Error(`YouTube API: ${channelRes.status} ${err}`);
  }
  const channelData = await channelRes.json();
  const channel = channelData.items?.[0];
  if (!channel) throw new Error(`Channel not found: ${handle}`);

  const uploadsId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsId) throw new Error('Channel has no uploads playlist');

  const channelTitle = channel.snippet?.title || handle;
  const channelId = channel.id;

  onProgress?.({ percent: 10, message: 'Fetching video list...' });
  const videoIds = [];
  let nextPageToken = '';
  while (videoIds.length < maxVideos) {
    const listRes = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${uploadsId}&maxResults=${Math.min(50, maxVideos - videoIds.length)}&pageToken=${nextPageToken || ''}&key=${key}`
    );
    if (!listRes.ok) throw new Error('Failed to fetch playlist items');
    const listData = await listRes.json();
    const items = listData.items || [];
    for (const item of items) {
      const vid = item.snippet?.resourceId?.videoId;
      if (vid) videoIds.push(vid);
      if (videoIds.length >= maxVideos) break;
    }
    nextPageToken = listData.nextPageToken || '';
    if (!nextPageToken || videoIds.length >= maxVideos) break;
  }

  const videos = [];
  const total = Math.min(videoIds.length, maxVideos);
  for (let i = 0; i < total; i++) {
    const pct = 10 + Math.round((80 * (i + 1)) / total);
    onProgress?.({ percent: pct, message: `Fetching video ${i + 1}/${total}...` });
    const ids = videoIds.slice(i, i + 1);
    const vidRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${ids.join(',')}&key=${key}`
    );
    if (!vidRes.ok) continue;
    const vidData = await vidRes.json();
    const v = vidData.items?.[0];
    if (!v) continue;
    const sn = v.snippet || {};
    const stat = v.statistics || {};
    const dur = v.contentDetails?.duration || '';
    videos.push({
      videoId: v.id,
      title: sn.title || '',
      description: (sn.description || '').slice(0, 5000),
      duration: dur,
      publishedAt: sn.publishedAt || null,
      viewCount: parseInt(stat.viewCount, 10) || 0,
      likeCount: parseInt(stat.likeCount, 10) || 0,
      commentCount: parseInt(stat.commentCount, 10) || 0,
      thumbnailUrl: sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '',
      videoUrl: `https://www.youtube.com/watch?v=${v.id}`,
      transcript: null,
    });
  }

  onProgress?.({ percent: 95, message: 'Finalizing...' });
  return { channelTitle, channelId, channelHandle: handle, videos };
}

app.get('/api/youtube/channel', async (req, res) => {
  const channelUrl = req.query.channelUrl || req.query.url;
  let maxVideos = parseInt(req.query.maxVideos || req.query.max || '10', 10);
  maxVideos = Math.min(100, Math.max(1, isNaN(maxVideos) ? 10 : maxVideos));

  const handle = parseChannelHandle(channelUrl);
  if (!handle) {
    return res.status(400).json({ error: 'Invalid channel URL. Use e.g. https://www.youtube.com/@veritasium' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (obj) => {
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  try {
    const result = await fetchChannelAndVideos(handle, maxVideos, (p) => {
      send({ type: 'progress', ...p });
    });
    send({ type: 'result', ...result });
  } catch (err) {
    send({ type: 'error', error: err.message });
  } finally {
    res.end();
  }
});

// Save sample channel data to public folder (no API key needed: uses bundled sample)
app.post('/api/youtube/save-sample', async (req, res) => {
  try {
    let result;
    if (YOUTUBE_API_KEY) {
      result = await fetchChannelAndVideos('veritasium', 10);
    } else {
      result = readVeritasiumSample(10);
    }
    if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });
    const toSave = { channelTitle: result.channelTitle, channelId: result.channelId || '', channelHandle: result.channelHandle || 'veritasium', videos: result.videos || [] };
    fs.writeFileSync(VERITASIUM_SAMPLE_PATH, JSON.stringify(toSave, null, 2), 'utf8');
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify({ ok: true, videosCount: (result.videos || []).length, result: toSave }));
  } catch (err) {
    res.setHeader('Content-Type', 'application/json');
    res.status(500).send(JSON.stringify({ error: err.message || 'Server error' }));
  }
});

// ─────────────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;

connect()
  .then(() => {
    app.listen(PORT, () => console.log(`Server on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });
