// ==============================
//  App — React Router & Shared Circuits Context
// ==============================
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CircuitsProvider } from './context/CircuitsContext.jsx';
import { SyncProvider } from './context/SyncContext.jsx';
import AboutPage from './pages/AboutPage.jsx';
import CircuitsDirectoryPage from './pages/CircuitsDirectoryPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ExplorePage from './pages/ExplorePage.jsx';
import FiaDocsPage from './pages/FiaDocsPage.jsx';
import LivePage from './pages/LivePage.jsx';
import NewsPage from './pages/NewsPage.jsx';
import RaceResultsPage from './pages/RaceResultsPage.jsx';
import SchedulesPage from './pages/SchedulesPage.jsx';
import SeasonResultsPage from './pages/SeasonResultsPage.jsx';
import StandingsPage from './pages/StandingsPage.jsx';
import TechnicalUpdatesPage from './pages/TechnicalUpdatesPage.jsx';
import TelemetryHubPage from './pages/TelemetryHubPage.jsx';

export default function App() {
  return (
    <SyncProvider>
      <CircuitsProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<ExplorePage />} />
            <Route path="/circuit/:slug" element={<ExplorePage />} />

            {/* Apex Pitwall & F1 Dashboard Routes */}
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/dashboard/live" element={<LivePage />} />
            <Route path="/live" element={<LivePage />} />
            <Route path="/dashboard/schedules" element={<SchedulesPage />} />
            <Route path="/calendar" element={<SchedulesPage />} />
            <Route path="/dashboard/standings" element={<StandingsPage />} />
            <Route path="/dashboard/standings/:type" element={<StandingsPage />} />
            <Route path="/standings/:type" element={<StandingsPage />} />
            <Route path="/dashboard/races" element={<RaceResultsPage />} />
            <Route path="/dashboard/races/:round" element={<RaceResultsPage />} />
            <Route path="/races/:round" element={<RaceResultsPage />} />
            <Route path="/dashboard/gp-results" element={<SeasonResultsPage />} />
            <Route path="/gp-results" element={<SeasonResultsPage />} />
            <Route path="/dashboard/upgrades" element={<TechnicalUpdatesPage />} />
            <Route path="/upgrades" element={<TechnicalUpdatesPage />} />
            <Route path="/dashboard/telemetry" element={<TelemetryHubPage />} />
            <Route path="/dashboard/news" element={<NewsPage />} />
            <Route path="/dashboard/news/:slug" element={<NewsPage />} />
            <Route path="/news" element={<NewsPage />} />
            <Route path="/news/:slug" element={<NewsPage />} />
            <Route path="/dashboard/fia-docs" element={<FiaDocsPage />} />
            <Route path="/fia-docs" element={<FiaDocsPage />} />

            <Route path="/circuits" element={<CircuitsDirectoryPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </CircuitsProvider>
    </SyncProvider>
  );
}
