// ==============================
//  CircuitListView — year filter, searchable & sortable circuit rows
// ==============================
import { useEffect, useRef } from 'react';
import { normalize } from '../utils/data.js';
import { RetryIcon, SearchEmptyIcon, WarningIcon } from './Icons.jsx';

function HighlightText({ text, normalizedQuery }) {
  if (!normalizedQuery) return text;
  const norm = normalize(text);
  const idx = norm.indexOf(normalizedQuery);
  if (idx < 0 || norm.length !== text.length) return text;

  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + normalizedQuery.length)}</mark>
      {text.slice(idx + normalizedQuery.length)}
    </>
  );
}

export default function CircuitListView({
  circuits,
  allCount,
  filtered,
  totalCount,
  seasons,
  selectedSeason,
  roundById,
  sort,
  query,
  activeIndex,
  selectedId,
  hoveredId,
  loading,
  seasonLoading,
  error,
  seasonError,
  hidden,
  onSelectSeason,
  onSortChange,
  onSelectCircuit,
  onHoverCircuit,
  onClearSearch,
  onRetry,
  onRetrySeason,
}) {
  const listRef = useRef(null);
  const normQuery = normalize(query.trim());
  const byCircuit = sort === 'circuit';
  const isSeasonView = selectedSeason !== 'all';

  // Scroll active keyboard selection into view
  useEffect(() => {
    if (activeIndex < 0 || !filtered[activeIndex]) return;
    const el = document.getElementById(`opt-${filtered[activeIndex].id}`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, filtered]);

  // Reset scroll when search query or selected year changes
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [query, selectedSeason]);

  let countLabel = 'Loading circuits…';
  if (error || seasonError) {
    countLabel = 'Circuits unavailable';
  } else if (seasonLoading) {
    countLabel = `Loading ${selectedSeason}…`;
  } else if (!loading && (allCount || circuits.length)) {
    if (normQuery) {
      countLabel = `${filtered.length} of ${totalCount}${isSeasonView ? ` (${selectedSeason})` : ''}`;
    } else {
      countLabel = isSeasonView
        ? `${selectedSeason} · ${totalCount} circuits`
        : `${totalCount} circuits`;
    }
  }

  const activeError = error || seasonError;
  const isLoadingRows = loading || seasonLoading;
  const isEmptyMatch =
    !isLoadingRows && !activeError && Boolean(normQuery) && filtered.length === 0;
  const quickSeasons = (() => {
    const top = seasons.slice(0, 4);
    if (isSeasonView && !top.some((s) => String(s.year) === selectedSeason)) {
      const picked = seasons.find((s) => String(s.year) === selectedSeason);
      if (picked) return [...top.slice(0, 3), picked];
    }
    return top;
  })();

  return (
    <div id="view-list" className="view view-list" hidden={hidden}>
      {seasons.length > 0 && (
        <div className="year-filter">
          <div className="year-bar">
            <button
              type="button"
              className={`year-pill year-all${selectedSeason === 'all' ? ' is-active' : ''}`}
              aria-pressed={selectedSeason === 'all'}
              onClick={() => onSelectSeason('all')}
            >
              <span>All</span>
              <span className="year-count">{allCount || '—'}</span>
            </button>

            <select
              className={`year-select${isSeasonView ? ' is-active' : ''}`}
              value={selectedSeason}
              onChange={(e) => onSelectSeason(e.target.value)}
              aria-label="Select championship year"
            >
              <option value="all">
                By year ({seasons[seasons.length - 1]?.year}–{seasons[0]?.year})
              </option>
              {seasons.map((s) => (
                <option key={s.year} value={String(s.year)}>
                  {s.year} · {s.circuitCount} circuits
                </option>
              ))}
            </select>
          </div>

          <div className="year-strip" role="group" aria-label="Quick year filters">
            {quickSeasons.map((s) => {
              const yr = String(s.year);
              const active = selectedSeason === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  className={`year-pill${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelectSeason(yr)}
                >
                  <span>{yr}</span>
                  <span className="year-count">{s.circuitCount}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="list-head">
        <span id="list-count" className="list-count">
          {countLabel}
        </span>
        <div className="sort" role="group" aria-label="Sort circuits by">
          {isSeasonView && (
            <button
              type="button"
              data-sort="round"
              aria-pressed={sort === 'round'}
              onClick={() => onSortChange('round')}
            >
              Round
            </button>
          )}
          <button
            type="button"
            data-sort="city"
            aria-pressed={sort === 'city'}
            onClick={() => onSortChange('city')}
          >
            City
          </button>
          <button
            type="button"
            data-sort="circuit"
            aria-pressed={sort === 'circuit'}
            onClick={() => onSortChange('circuit')}
          >
            Circuit
          </button>
        </div>
      </div>

      <ul
        ref={listRef}
        id="list"
        className="list"
        role="listbox"
        aria-label="Circuits"
        hidden={activeError || isEmptyMatch}
        onPointerLeave={() => onHoverCircuit(null)}
      >
        {isLoadingRows
          ? Array.from({ length: 6 }, (_, idx) => (
              <li key={idx} className="row row-skeleton" aria-hidden="true">
                <span className="cc" />
                <span className="row-text">
                  <span className="sk sk-1" />
                  <span className="sk sk-2" />
                </span>
              </li>
            ))
          : filtered.map((circuit, index) => {
              const isSelectedRow = index === activeIndex;
              const isCurrent = selectedId === circuit.id;
              const isHover = hoveredId === circuit.id;
              const round = roundById && roundById.get(circuit.id);
              const primaryText = byCircuit ? circuit.name : circuit.location;
              const placeText = byCircuit
                ? `${circuit.location}, ${circuit.country}`
                : circuit.name;
              const secondaryText = round != null ? `R${round} · ${placeText}` : placeText;

              return (
                <li
                  key={circuit.id}
                  id={`opt-${circuit.id}`}
                  className={`row${isCurrent ? ' is-current' : ''}${isHover ? ' is-hover' : ''}`}
                  data-id={circuit.id}
                  role="option"
                  aria-selected={isSelectedRow}
                  onClick={() => onSelectCircuit(circuit)}
                  onPointerOver={(e) => {
                    if (e.pointerType === 'mouse') onHoverCircuit(circuit.id);
                  }}
                >
                  <span className="cc">{circuit.cc}</span>
                  <span className="row-text">
                    <span className="row-primary">
                      <HighlightText text={primaryText} normalizedQuery={normQuery} />
                    </span>
                    <span className="row-secondary">
                      <HighlightText text={secondaryText} normalizedQuery={normQuery} />
                    </span>
                  </span>
                </li>
              );
            })}
      </ul>

      <div id="list-empty" className="list-empty" role="status" hidden={!isEmptyMatch}>
        <SearchEmptyIcon />
        <p className="list-empty-title">
          No circuit matches “<span id="empty-query">{query.trim()}</span>”
        </p>
        <p>Try a city, country or circuit name.</p>
        <button id="clear-search" className="btn btn-ghost" type="button" onClick={onClearSearch}>
          Clear search
        </button>
      </div>

      <div id="list-error" className="notice" role="alert" hidden={!activeError}>
        <WarningIcon />
        <div>
          <p className="notice-title">
            {seasonError
              ? `Couldn’t load ${selectedSeason} season circuits`
              : 'Couldn’t load the circuit list'}
          </p>
          <p>Ensure the backend API and PostgreSQL database are running, then try again.</p>
          <button
            id="retry"
            className="btn btn-ghost"
            type="button"
            onClick={seasonError ? onRetrySeason : onRetry}
          >
            <RetryIcon />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
