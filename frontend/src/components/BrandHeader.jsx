// ==============================
//  BrandHeader — floating logo + mobile about toggle
// ==============================
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandMarkIcon, InfoIcon } from './Icons.jsx';

export default function BrandHeader({ count, season, hidden = false }) {
  const [aboutOpen, setAboutOpen] = useState(false);
  const aboutRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    if (!aboutOpen) return;

    const handlePointerDown = (e) => {
      if (
        aboutRef.current &&
        !aboutRef.current.contains(e.target) &&
        btnRef.current &&
        !btnRef.current.contains(e.target)
      ) {
        setAboutOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAboutOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [aboutOpen]);

  return (
    <>
      <header id="brand" className="brand" hidden={hidden}>
        <BrandMarkIcon />
        <div className="brand-text">
          <h1 className="brand-title">Apex</h1>
          <p className="brand-sub">
            Satellite map · <span id="brand-count">{count || '—'}</span> circuits
            {season ? ` (${season})` : ''}
          </p>
        </div>
        <Link to="/dashboard" className="brand-dash-pill" title="Open Apex Dashboard">
          Dashboard
        </Link>
        <button
          ref={btnRef}
          id="about-btn"
          className="icon-btn about-btn"
          type="button"
          aria-label="About this map"
          aria-expanded={aboutOpen}
          aria-controls="about"
          onClick={() => setAboutOpen((prev) => !prev)}
        >
          <InfoIcon />
        </button>
      </header>

      <div ref={aboutRef} id="about" className="about glass" hidden={!aboutOpen}>
        <p className="about-links">
          <Link to="/dashboard" onClick={() => setAboutOpen(false)}>
            Apex dashboard
          </Link>
          <span aria-hidden="true"> · </span>
          <Link to="/circuits" onClick={() => setAboutOpen(false)}>
            All circuits grid
          </Link>
          <span aria-hidden="true"> · </span>
          <Link to="/about" onClick={() => setAboutOpen(false)}>
            About &amp; data
          </Link>
        </p>
      </div>
    </>
  );
}
