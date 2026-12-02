// ==============================
//  TechnicalUpdatesPage — Teams × Rounds Car Upgrades Heatmap & FIA Submission Viewer
// ==============================
import { useEffect, useState } from 'react';
import { ConstructorMark } from '../components/CountryFlag.jsx';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { RetryIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { loadTechnicalUpdates } from '../utils/data.js';

function heatTier(count) {
  if (!count || count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

export default function TechnicalUpdatesPage() {
  const { syncRevision } = useSync();
  const [season, setSeason] = useState(2026);
  const [category, setCategory] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedCell, setSelectedCell] = useState(null); // { team, roundMeta, items }

  const fetchMatrix = async (targetSeason = season, targetCategory = category) => {
    setLoading(true);
    setError(null);
    try {
      const res = await loadTechnicalUpdates({
        season: targetSeason,
        category: targetCategory,
      });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    document.title = 'Technical Updates · Apex';
    setSelectedCell(null);
    fetchMatrix(season, category);
  }, [season, category, syncRevision]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setSelectedCell(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const teams = data?.teams || [];
  const rounds = data?.rounds || [];
  const categories = data?.categories || [];
  const seasons = data?.seasons || [2026, 2025];

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle={`${season} Car Upgrades Matrix`} />

      <main className="page-main upg-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">TECHNICAL &rsaquo; CAR UPGRADES</p>
            <h1 className="dir-title">Technical Updates</h1>
            <p className="dir-lead">
              Click each item to inspect official FIA Car Presentation Submissions — updated
              aerodynamic components, reasoning, and geometric changes by team and round.
            </p>
          </div>

          <div className="upg-hero-actions">
            <div className="upg-season-pills" role="group" aria-label="Select season">
              {seasons.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  className={`pill-btn${season === yr ? ' is-active' : ''}`}
                  onClick={() => setSeason(yr)}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="dir-toolbar glass" aria-label="Upgrade component categories">
          <div className="dir-seasons" role="group" aria-label="Component category">
            <button
              type="button"
              className={`pill-btn${category === '' ? ' is-active' : ''}`}
              onClick={() => setCategory('')}
            >
              All Components ({categories.reduce((sum, c) => sum + c.count, 0)})
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                type="button"
                className={`pill-btn${category === c.category ? ' is-active' : ''}`}
                onClick={() => setCategory(c.category)}
              >
                {c.category} ({c.count})
              </button>
            ))}
          </div>

          <div className="upg-legend" aria-hidden="true">
            <span>Intensity:</span>
            <i className="upg-leg-box is-t1" />
            <span>1–2</span>
            <i className="upg-leg-box is-t2" />
            <span>3–5</span>
            <i className="upg-leg-box is-t3" />
            <span>6–9</span>
            <i className="upg-leg-box is-t4" />
            <span>10+</span>
          </div>
        </section>

        {loading && !data ? (
          <div className="dash-card glass dash-skel" style={{ height: 480 }} />
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load Technical Updates: {error}</p>
            <button type="button" className="btn btn-primary" onClick={() => fetchMatrix()}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : teams.length === 0 ? (
          <div className="dir-state glass">
            <p>No FIA Car Presentation Submissions recorded for {season} yet.</p>
          </div>
        ) : (
          <div className="dash-card glass upg-board">
            <div className="upg-scroll">
              <table className="upg-table">
                <thead>
                  <tr>
                    <th className="upg-corner-th">
                      <span className="upg-corner-teams">Teams</span>
                      <span className="upg-corner-slash" aria-hidden="true">
                        \
                      </span>
                      <span className="upg-corner-round">Round</span>
                    </th>
                    {rounds.map((r) => (
                      <th
                        key={r.round}
                        className={`upg-round-th${r.done ? '' : ' is-future'}`}
                        title={`Round ${r.round} · ${r.raceName}`}
                      >
                        {r.round} R
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {teams.map((team) => (
                    <tr key={team.teamId}>
                      <th className="upg-team-th" scope="row">
                        <div className="upg-team-meta">
                          <ConstructorMark
                            constructorId={team.teamId}
                            constructorName={team.teamName}
                            teamColor={team.teamColor}
                          />
                          <div>
                            <div className="upg-team-name">{team.teamName}</div>
                            <div className="upg-team-count">{team.totalUpdates} Updates</div>
                          </div>
                        </div>
                      </th>
                      {rounds.map((r) => {
                        const items = team.rounds?.[String(r.round)] || [];
                        const count = items.length;
                        const tier = heatTier(count);
                        const isActive =
                          selectedCell?.team?.teamId === team.teamId &&
                          selectedCell?.roundMeta?.round === r.round;

                        return (
                          <td key={r.round} className="upg-cell-td">
                            <button
                              type="button"
                              className={`upg-heat-btn is-t${tier}${isActive ? ' is-selected' : ''}${
                                !r.done && count === 0 ? ' is-future' : ''
                              }`}
                              title={`${team.teamName} · R${r.round} ${r.raceName}: ${count} ${
                                count === 1 ? 'Update' : 'Updates'
                              }`}
                              onClick={() =>
                                setSelectedCell({
                                  team,
                                  roundMeta: r,
                                  items,
                                })
                              }
                            >
                              {count > 0 ? (
                                <>
                                  <strong>{count}</strong>
                                  <span>{count === 1 ? 'Update' : 'Updates'}</span>
                                </>
                              ) : (
                                <span className="upg-empty-mark">—</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {selectedCell && (
        <div
          className="fia-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedCell.team.teamName} upgrades for Round ${selectedCell.roundMeta.round}`}
          onClick={() => setSelectedCell(null)}
        >
          <div className="upg-modal glass" onClick={(e) => e.stopPropagation()}>
            <div className="fia-modal-head">
              <div className="upg-modal-title-wrap">
                <ConstructorMark
                  constructorId={selectedCell.team.teamId}
                  constructorName={selectedCell.team.teamName}
                  teamColor={selectedCell.team.teamColor}
                />
                <div>
                  <span className="dir-eyebrow">
                    {season} ROUND {selectedCell.roundMeta.round} &bull; {selectedCell.items.length}{' '}
                    {selectedCell.items.length === 1 ? 'UPDATE' : 'UPDATES'}
                  </span>
                  <h3>
                    {selectedCell.team.teamName} &mdash; {selectedCell.roundMeta.raceName}
                  </h3>
                </div>
              </div>

              <div className="fia-modal-actions">
                {selectedCell.roundMeta.docId && (
                  <a
                    href={`/api/fia-docs/${selectedCell.roundMeta.docId}/pdf#view=FitH`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    Official FIA PDF
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSelectedCell(null)}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="upg-modal-body">
              {selectedCell.items.length === 0 ? (
                <div className="upg-modal-empty">
                  <p>
                    {selectedCell.roundMeta.done
                      ? `${selectedCell.team.teamName} submitted 0 new component updates for ${selectedCell.roundMeta.raceName}.`
                      : `${selectedCell.roundMeta.raceName} FIA Car Presentation Submissions have not been published yet.`}
                  </p>
                </div>
              ) : (
                <div className="upg-items-list">
                  {selectedCell.items.map((item) => (
                    <article key={item.id || item.number} className="upg-item-card">
                      <div className="upg-item-head">
                        <span className="upg-item-num">#{item.number}</span>
                        <strong className="upg-item-comp">{item.component}</strong>
                        <span className="upg-item-cat">{item.category}</span>
                        {item.reason && <span className="upg-item-reason">{item.reason}</span>}
                      </div>

                      {item.differences && (
                        <div className="upg-item-row">
                          <span className="upg-item-label">Geometric Change</span>
                          <p>{item.differences}</p>
                        </div>
                      )}

                      {item.description && (
                        <div className="upg-item-row">
                          <span className="upg-item-label">How It Works</span>
                          <p>{item.description}</p>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
