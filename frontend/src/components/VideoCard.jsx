import { Link } from 'react-router';
import { Icon } from './Icon.jsx';
import { formatDuration } from '../lib/format.js';

export function VideoCard({ video, priority = false }) {
  return (
    <article className="video-card">
      <Link to={`/app/videos/${video.id}`} className="video-card__link">
        <div className="video-card__thumb">
          {video.miniatura_url ? (
            <img src={video.miniatura_url} alt="" width="640" height="360" loading={priority ? 'eager' : 'lazy'} decoding="async" />
          ) : null}
          <span className="video-card__play" aria-hidden="true">
            <Icon name="play" size={22} />
          </span>
          {video.duracion_segundos ? (
            <span className="video-card__duration">
              <span className="sr-only">Duración: </span>
              {formatDuration(video.duracion_segundos)}
            </span>
          ) : null}
        </div>
        <div className="video-card__body">
          {video.modulo ? <p className="video-card__module">{video.modulo}</p> : null}
          <h3 className="video-card__title">{video.titulo}</h3>
          {video.descripcion ? <p className="video-card__desc">{video.descripcion}</p> : null}
        </div>
      </Link>
    </article>
  );
}

export function VideoCardSkeleton() {
  return (
    <div className="video-card video-card--skeleton" aria-hidden="true">
      <div className="video-card__thumb skeleton" />
      <div className="video-card__body">
        <div className="skeleton skeleton--line" style={{ width: '40%' }} />
        <div className="skeleton skeleton--line skeleton--title" />
        <div className="skeleton skeleton--line" />
      </div>
    </div>
  );
}
