import { useState } from 'react';

export default function PlayVideoCard({ videoUrl, title, thumbnailUrl }) {
  const [enlarged, setEnlarged] = useState(false);

  const openVideo = () => {
    window.open(videoUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <>
      <div
        className="play-video-card"
        onClick={openVideo}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && openVideo()}
      >
        {thumbnailUrl && (
          <div className="play-video-card-thumb">
            <img src={thumbnailUrl} alt="" />
          </div>
        )}
        <div className="play-video-card-title">{title || 'Watch video'}</div>
        <span className="play-video-card-hint">Opens in new tab →</span>
      </div>
      {enlarged && (
        <div className="play-video-card-enlarged" onClick={() => setEnlarged(false)}>
          <div className="play-video-card-enlarged-inner" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="play-video-card-close" onClick={() => setEnlarged(false)}>×</button>
            {thumbnailUrl && <img src={thumbnailUrl} alt="" className="play-video-card-enlarged-img" />}
            <p className="play-video-card-enlarged-title">{title}</p>
            <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="play-video-card-enlarged-link">
              Open on YouTube →
            </a>
          </div>
        </div>
      )}
    </>
  );
}
