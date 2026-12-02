// ==============================
//  MapControls — zoom in, zoom out, globe reset
// ==============================
import { GlobeIcon, MinusIcon, PlusIcon } from './Icons.jsx';

export default function MapControls({ onZoomIn, onZoomOut, onResetGlobe }) {
  return (
    <div className="map-controls glass" role="group" aria-label="Map controls">
      <button
        id="zoom-in"
        className="icon-btn"
        type="button"
        aria-label="Zoom in"
        onClick={onZoomIn}
      >
        <PlusIcon />
      </button>
      <button
        id="zoom-out"
        className="icon-btn"
        type="button"
        aria-label="Zoom out"
        onClick={onZoomOut}
      >
        <MinusIcon />
      </button>
      <button
        id="globe-btn"
        className="icon-btn"
        type="button"
        aria-label="Show whole globe"
        onClick={onResetGlobe}
      >
        <GlobeIcon />
      </button>
    </div>
  );
}
