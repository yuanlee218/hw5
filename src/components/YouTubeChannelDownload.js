import { useState } from 'react';
import './YouTubeChannelDownload.css';

const DEFAULT_MAX = 10;
const MAX_VIDEOS_LIMIT = 100;

export default function YouTubeChannelDownload({ username, onLogout }) {
  const [channelUrl, setChannelUrl] = useState('https://www.youtube.com/@veritasium');
  const [maxVideos, setMaxVideos] = useState(DEFAULT_MAX);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [savingSample, setSavingSample] = useState(false);

  const handleDownload = async () => {
    const url = channelUrl.trim();
    if (!url) {
      setError('Please enter a channel URL.');
      return;
    }
    const max = Math.min(MAX_VIDEOS_LIMIT, Math.max(1, parseInt(maxVideos, 10) || DEFAULT_MAX));
    setError('');
    setResult(null);
    setLoading(true);
    setProgress(0);
    setProgressMessage('Connecting...');

    const apiUrl = `/api/youtube/channel?channelUrl=${encodeURIComponent(url)}&maxVideos=${max}`;
    try {
      const res = await fetch(apiUrl);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || res.statusText || 'Download failed');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const match = line.match(/^data:\s*(.+)$/m);
          if (!match) continue;
          try {
            const d = JSON.parse(match[1].trim());
            if (d.type === 'progress') {
              setProgress(d.percent ?? 0);
              setProgressMessage(d.message || '');
            } else if (d.type === 'result') {
              setResult({ channelTitle: d.channelTitle, channelId: d.channelId, channelHandle: d.channelHandle, videos: d.videos || [] });
              setProgress(100);
              setProgressMessage('Done');
              setLoading(false);
              return;
            } else if (d.type === 'error') {
              setError(d.error || 'Download failed');
              setLoading(false);
              return;
            }
          } catch (_) {}
        }
      }
      setError('No data received');
    } catch (err) {
      setError(err.message || 'Connection lost or server error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSample = async () => {
    setSavingSample(true);
    setError('');
    try {
      const res = await fetch('/api/youtube/save-sample', { method: 'POST' });
      const text = await res.text();
      let data;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new Error(res.ok ? 'Invalid server response' : text || res.statusText);
      }
      if (!res.ok) throw new Error(data.error || text || res.statusText);
      if (data.result) setResult(data.result);
      setError('');
      alert(`Saved ${data.videosCount ?? 10} videos to public/veritasium_channel.json`);
    } catch (err) {
      setError(err.message || 'Failed to save sample');
    } finally {
      setSavingSample(false);
    }
  };

  const handleDownloadJson = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `youtube_channel_${(result.channelHandle || 'channel').replace(/[^a-z0-9]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="yt-download-layout">
      <aside className="yt-download-sidebar">
        <div className="sidebar-top">
          <h1 className="sidebar-title">YouTube Channel Download</h1>
        </div>
        <div className="sidebar-footer">
          <span className="sidebar-username">{username}</span>
          <button onClick={onLogout} className="sidebar-logout">
            Log out
          </button>
        </div>
      </aside>
      <div className="yt-download-main">
        <header className="yt-download-header">
          <h2>Download channel video metadata</h2>
          <p className="yt-download-subtitle">
            Enter a YouTube channel page URL. Metadata (title, description, duration, views, likes, comments, video URL) will be saved to a JSON file.
          </p>
        </header>
        <div className="yt-download-form">
          <label>
            Channel URL
            <input
              type="url"
              placeholder="https://www.youtube.com/@veritasium"
              value={channelUrl}
              onChange={(e) => setChannelUrl(e.target.value)}
              disabled={loading}
            />
          </label>
          <label>
            Max videos (1–100)
            <input
              type="number"
              min={1}
              max={MAX_VIDEOS_LIMIT}
              value={maxVideos}
              onChange={(e) => setMaxVideos(e.target.value)}
              disabled={loading}
            />
          </label>
          <div className="yt-download-buttons">
            <button
              type="button"
              className="yt-download-btn"
              onClick={handleDownload}
              disabled={loading || savingSample}
            >
              {loading ? 'Downloading…' : 'Download Channel Data'}
            </button>
            <button
              type="button"
              className="yt-save-sample-btn"
              onClick={handleSaveSample}
              disabled={loading || savingSample}
              title="Fetch 10 videos from @veritasium and save to public/veritasium_channel.json"
            >
              {savingSample ? 'Saving…' : 'Save sample to public folder'}
            </button>
          </div>
        </div>
        {loading && (
          <div className="yt-progress-wrap">
            <div className="yt-progress-bar">
              <div className="yt-progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <p className="yt-progress-message">{progressMessage}</p>
          </div>
        )}
        {error && <p className="yt-download-error">{error}</p>}
        {result && !loading && (
          <div className="yt-result">
            <p className="yt-result-summary">
              Downloaded <strong>{result.videos?.length ?? 0}</strong> videos from <strong>{result.channelTitle}</strong>.
            </p>
            <button type="button" className="yt-download-json-btn" onClick={handleDownloadJson}>
              Download JSON file
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
