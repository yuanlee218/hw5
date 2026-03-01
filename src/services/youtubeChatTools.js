// Tool declarations for YouTube channel JSON analysis and image generation.
// Use exact names for grading: generateImage, plot_metric_vs_time, play_video, compute_stats_json.

export const YOUTUBE_TOOL_DECLARATIONS = [
  {
    name: 'generateImage',
    description:
      'Generate an image from a text prompt and an optional anchor/reference image. Use when the user asks to create, generate, or edit an image based on a description and/or a dragged-in image. The anchor image is provided by the user in the chat; the prompt describes what to generate or how to modify it.',
    parameters: {
      type: 'OBJECT',
      properties: {
        prompt: {
          type: 'STRING',
          description: 'Text description of the image to generate or how to modify the anchor image.',
        },
        useAnchorImage: {
          type: 'BOOLEAN',
          description: 'Whether the user provided an anchor image to use (true) or only text (false).',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'plot_metric_vs_time',
    description:
      'Plot any numeric field (e.g. viewCount, likeCount, commentCount, duration in seconds) vs time (release date) for the channel videos. Use when the user asks to plot, graph, or visualize a metric over time. Returns a chart component to display in the chat.',
    parameters: {
      type: 'OBJECT',
      properties: {
        metric: {
          type: 'STRING',
          description:
            'Numeric field name from the channel JSON: viewCount, likeCount, commentCount, or duration (duration will be converted to seconds).',
        },
      },
      required: ['metric'],
    },
  },
  {
    name: 'play_video',
    description:
      'Open or play a YouTube video from the loaded channel data. Use when the user says "play", "open", or "watch" a video. The user can specify which video by: title (e.g. "the asbestos video"), ordinal (e.g. "first video", "third video"), or "most viewed". Returns a clickable card with title and thumbnail that opens the video in a new tab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        selector: {
          type: 'STRING',
          description:
            'How to pick the video: "most_viewed" for highest view count; "first", "second", "third", etc. for order; or a partial title match (e.g. "asbestos").',
        },
      },
      required: ['selector'],
    },
  },
  {
    name: 'compute_stats_json',
    description:
      'Compute mean, median, std (standard deviation), min, and max for any numeric field in the channel JSON (e.g. viewCount, likeCount, commentCount, duration). Use when the user asks for statistics, average, distribution, or summary of a numeric column.',
    parameters: {
      type: 'OBJECT',
      properties: {
        field: {
          type: 'STRING',
          description:
            'Numeric field name: viewCount, likeCount, commentCount, or duration (duration in seconds).',
        },
      },
      required: ['field'],
    },
  },
];

const durationToSeconds = (dur) => {
  if (typeof dur === 'number' && !isNaN(dur)) return dur;
  if (typeof dur !== 'string') return NaN;
  const match = dur.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return NaN;
  const h = parseInt(match[1] || 0, 10);
  const m = parseInt(match[2] || 0, 10);
  const s = parseInt(match[3] || 0, 10);
  return h * 3600 + m * 60 + s;
};

const numericValues = (videos, field) => {
  return videos
    .map((v) => {
      if (field === 'duration') return durationToSeconds(v.duration);
      const val = v[field];
      const n = typeof val === 'number' ? val : parseInt(val, 10);
      return isNaN(n) ? null : n;
    })
    .filter((v) => v != null && !isNaN(v));
};

const median = (sorted) =>
  sorted.length === 0
    ? null
    : sorted.length % 2 === 0
      ? (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
      : sorted[Math.floor(sorted.length / 2)];

/**
 * Execute a YouTube/chat tool. videos = array of channel video objects.
 * generateImage is handled by the caller (needs API call and image data).
 */
export function executeYoutubeTool(toolName, args, videos, generateImageFn = null) {
  const list = Array.isArray(videos) ? videos : [];

  switch (toolName) {
    case 'generateImage': {
      if (typeof generateImageFn === 'function') return generateImageFn(args);
      return { error: 'Image generation not available (no anchor image or API).' };
    }

    case 'plot_metric_vs_time': {
      const metric = (args.metric || '').trim() || 'viewCount';
      const fieldMap = {
        viewcount: 'viewCount',
        likecount: 'likeCount',
        commentcount: 'commentCount',
        duration: 'duration',
        views: 'viewCount',
        likes: 'likeCount',
        comments: 'commentCount',
      };
      const field = fieldMap[metric.toLowerCase()] || metric;
      const getValue = (v) => {
        if (field === 'duration') return durationToSeconds(v.duration);
        const n = parseInt(v[field], 10);
        return isNaN(n) ? null : n;
      };
      const data = list
        .map((v) => ({
          date: v.publishedAt ? v.publishedAt.slice(0, 10) : '',
          value: getValue(v),
          title: v.title,
        }))
        .filter((d) => d.date && d.value != null)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (!data.length) return { error: `No valid data for metric "${field}".` };
      return {
        _chartType: 'metricVsTime',
        metric,
        data,
        fieldLabel: field,
      };
    }

    case 'play_video': {
      const sel = (args.selector || '').trim().toLowerCase();
      let video = null;
      if (sel.includes('most viewed') || sel === 'most_viewed') {
        video = [...list].sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0))[0];
      } else if (sel.includes('first') || sel === '1st' || sel === '1') {
        video = list[0];
      } else if (sel.includes('second') || sel === '2nd' || sel === '2') {
        video = list[1];
      } else if (sel.includes('third') || sel === '3rd' || sel === '3') {
        video = list[2];
      } else if (sel.includes('fourth') || sel === '4th' || sel === '4') {
        video = list[3];
      } else if (sel.includes('fifth') || sel === '5th' || sel === '5') {
        video = list[4];
      } else if (/^\d+$/.test(sel)) {
        const idx = parseInt(sel, 10) - 1;
        video = list[idx];
      } else if (sel && list.length > 0) {
        video = list.find((v) => (v.title || '').toLowerCase().includes(sel)) || list[0];
      } else {
        video = list[0];
      }
      if (!video) return { error: 'No video found in channel data.' };
      return {
        _chartType: 'playVideo',
        videoUrl: video.videoUrl || `https://www.youtube.com/watch?v=${video.videoId}`,
        title: video.title || 'Video',
        thumbnailUrl: video.thumbnailUrl || '',
        videoId: video.videoId,
      };
    }

    case 'compute_stats_json': {
      const field = (args.field || 'viewCount').trim();
      const fieldNorm = field === 'duration' ? 'duration' : field;
      const vals = numericValues(list, fieldNorm);
      if (vals.length === 0)
        return { error: `No numeric values for field "${field}". Try viewCount, likeCount, commentCount, or duration.` };
      const sorted = [...vals].sort((a, b) => a - b);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
      const std = Math.sqrt(variance);
      return {
        _chartType: 'stats',
        field: fieldNorm,
        count: vals.length,
        mean: +mean.toFixed(4),
        median: +median(sorted).toFixed(4),
        std: +std.toFixed(4),
        min: Math.min(...vals),
        max: Math.max(...vals),
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}
