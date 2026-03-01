import { useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

function downloadChartCsv(data, fieldLabel, metric) {
  if (!data?.length) return;
  const csv = ['date,value', ...data.map((d) => `${d.date},${d.value}`)].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `metric_vs_time_${(fieldLabel || metric || 'metric').replace(/\s+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function MetricVsTimeChart({ data, metric, fieldLabel, onEnlarge }) {
  const [enlarged, setEnlarged] = useState(false);

  if (!data?.length) return null;

  const handleClick = () => {
    if (onEnlarge) onEnlarge({ data, metric, fieldLabel });
    else setEnlarged((e) => !e);
  };

  const chartContent = (
    <div className="metric-vs-time-chart" onClick={handleClick} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && handleClick()}>
      <p className="metric-vs-time-label">{fieldLabel || metric} vs time</p>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 24 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
            axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={55}
            tickFormatter={(v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : v)}
          />
          <Tooltip
            contentStyle={{
              background: 'rgba(15,15,35,0.92)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 10,
              color: '#e2e8f0',
            }}
            formatter={(value) => [value?.toLocaleString?.() ?? value, fieldLabel || metric]}
            labelFormatter={(label) => `Date: ${label}`}
          />
          <Line type="monotone" dataKey="value" stroke="#818cf8" strokeWidth={2} dot={{ r: 3 }} name={fieldLabel || metric} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );

  if (enlarged) {
    return (
      <div className="metric-vs-time-enlarged" onClick={() => setEnlarged(false)}>
        <div className="metric-vs-time-enlarged-inner" onClick={(e) => e.stopPropagation()}>
          <div className="metric-vs-time-enlarged-header">
            <span>{fieldLabel || metric} vs time</span>
            <button type="button" className="metric-vs-time-download-btn" onClick={(e) => { e.stopPropagation(); downloadChartCsv(data, fieldLabel, metric); }}>
              Download
            </button>
            <button type="button" className="metric-vs-time-close-btn" onClick={() => setEnlarged(false)}>×</button>
          </div>
          <div className="metric-vs-time-enlarged-body">
            <ResponsiveContainer width="100%" height={400}>
              <LineChart data={data} margin={{ top: 8, right: 24, left: 8, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 12 }} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={false} />
                <YAxis tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 12 }} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : v)} />
                <Tooltip contentStyle={{ background: 'rgba(15,15,35,0.92)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#e2e8f0' }} formatter={(value) => [value?.toLocaleString?.() ?? value, fieldLabel || metric]} labelFormatter={(label) => `Date: ${label}`} />
                <Line type="monotone" dataKey="value" stroke="#818cf8" strokeWidth={2} dot={{ r: 4 }} name={fieldLabel || metric} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    );
  }

  return chartContent;
}
