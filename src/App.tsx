import { useEffect, useState, useCallback } from "react";
import { AnalyzedMatch, ExpertPredictionData } from "./types";
import {
  getOfficialMatchData,
  getSnapshotTeamStats,
  deriveCompetitionContext,
  analyzeMatch,
  getMatchPriorityScore,
  generateMatchNews,
  getForm,
} from "./services/api";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { MatchCard } from "./components/MatchCard";
import { MatchModal } from "./components/MatchModal";
import { Navigation, RubricId } from "./components/Navigation";
import { PronosticsCenter } from "./components/PronosticsCenter";
import { ExpertsPronosticsCenter } from "./components/ExpertsPronosticsCenter";
import { ExpertMatches } from "./components/ExpertMatches";
import { getExpertPredictionData } from "./services/expertMatches";
import { ConsensusCenter } from "./components/ConsensusCenter";
import { PersonalSpace } from "./components/PersonalSpace";
import { PredictionComparator } from "./components/PredictionComparator";
import { SafePronoCard } from "./components/SafePronoCard";
import { LiveMatchCenter } from "./components/LiveMatchCenter";
import { ScheduleCalendar } from "./components/ScheduleCalendar";
import { isMatchPublishable } from "./services/matchStatus";
import { ExpertPredictionPublication, fetchExpertPredictions, generateExpertPredictionsForMatches } from "./services/expertPredictions";
import { PredictionCache } from "./services/predictionEngine/PredictionCache";
import { buildMatchAnalysis } from "./services/predictionEngine/MatchAnalysis";
import { diversifyPredictions } from "./services/predictionEngine/PredictionDiversifier";
import { Search, Trophy, Zap, Cpu, BarChart2, ListOrdered, History as HistoryIcon, Star } from "lucide-react";

function App() {
  const [matches, setMatches] = useState<AnalyzedMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AnalyzedMatch | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [coverageNotice, setCoverageNotice] = useState<string>("");
  const [expertPredictions, setExpertPredictions] = useState<ExpertPredictionPublication[]>([]);
  const [expertPredictionsError, setExpertPredictionsError] = useState("");
  const [expertData, setExpertData] = useState<ExpertPredictionData | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [activeRubric, setActiveRubric] = useState<RubricId>("accueil");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [homeFilterTab, setHomeFilterTab] = useState<string>("ALL");

  // Favorites & Personal Space Persistence via localStorage
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("fabs_foot_favorites");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [favoriteTeams, setFavoriteTeams] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("fabs_foot_fav_teams");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [favoriteCompetitions, setFavoriteCompetitions] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("fabs_foot_fav_comps");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [favoriteMarkets, setFavoriteMarkets] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("fabs_foot_fav_markets");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [analyzedHistory, setAnalyzedHistory] = useState<AnalyzedMatch[]>(() => {
    try {
      const saved = localStorage.getItem("fabs_foot_history");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("fabs_foot_favorites", JSON.stringify(favorites));
      localStorage.setItem("fabs_foot_fav_teams", JSON.stringify(favoriteTeams));
      localStorage.setItem("fabs_foot_fav_comps", JSON.stringify(favoriteCompetitions));
      localStorage.setItem("fabs_foot_fav_markets", JSON.stringify(favoriteMarkets));
      localStorage.setItem("fabs_foot_history", JSON.stringify(analyzedHistory));
    } catch (e) {
      console.error(e);
    }
  }, [favorites, favoriteTeams, favoriteCompetitions, favoriteMarkets, analyzedHistory]);

  const toggleFavorite = (matchId: string) => {
    setFavorites(prev =>
      prev.includes(matchId) ? prev.filter(id => id !== matchId) : [...prev, matchId]
    );
  };

  const toggleTeamFavorite = (team: string) => {
    setFavoriteTeams(prev =>
      prev.includes(team) ? prev.filter(t => t !== team) : [...prev, team]
    );
  };

  const toggleCompFavorite = (comp: string) => {
    setFavoriteCompetitions(prev =>
      prev.includes(comp) ? prev.filter(c => c !== comp) : [...prev, comp]
    );
  };

  const toggleMarketFavorite = (market: string) => {
    setFavoriteMarkets(prev =>
      prev.includes(market) ? prev.filter(m => m !== market) : [...prev, market]
    );
  };

  const handleSelectMatch = (match: AnalyzedMatch) => {
    setSelected(match);
    setAnalyzedHistory(prev => {
      const exists = prev.some(item => item.match.idEvent === match.match.idEvent);
      if (exists) return prev;
      return [match, ...prev].slice(0, 20);
    });
  };

  useEffect(() => {
    if (darkMode) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.setAttribute("data-theme", "light");
    }
  }, [darkMode]);

  const loadData = useCallback(async (isAutoRefresh = false) => {
    try {
      if (!isAutoRefresh) setLoading(true);
      setError("");
      PredictionCache.clear();

      const officialData = await getOfficialMatchData();
      if (!officialData.updatedAt) {
        throw new Error("Aucune collecte officielle n’a encore été publiée.");
      }

      // Publication effective des rencontres non obsolètes (à partir du jour courant).
      const validMatches = (officialData.matches || []).filter((match) => isMatchPublishable(match));

      const unavailableSources = officialData.sources.filter((source) => source.status !== "ok");
      setCoverageNotice(
        unavailableSources.length
          ? `Couverture partielle : données vérifiées indisponibles pour ${unavailableSources.map((source) => source.label).join(", ")}.`
          : ""
      );

      const rankedMatches: AnalyzedMatch[] = [];

      for (const match of validMatches) {
        const home = getSnapshotTeamStats(officialData, match.strHomeTeam);
        const away = getSnapshotTeamStats(officialData, match.strAwayTeam);

        const competition = deriveCompetitionContext(
          match.strHomeTeam,
          match.strAwayTeam,
          match.strCompetition
        );

        // 1. Analyse unique et spécifique du match, produite AVANT le pronostic.
        const analysis = buildMatchAnalysis(match, home, away, competition);

        // 2. Pronostic issu des statistiques du match.
        const prediction = analyzeMatch(home, away);

        const news = generateMatchNews(match, home, away, prediction);

        rankedMatches.push({
          match,
          home,
          away,
          prediction,
          competition,
          analysis,
          news
        });
      }

      const finalMatches = rankedMatches.sort(
        (a, b) =>
          getMatchPriorityScore(b.match, b.home, b.away) -
          getMatchPriorityScore(a.match, a.home, a.away)
      );

      // 3. Diversification : chaque pronostic doit différer, sauf particularité justifiée.
      diversifyPredictions(finalMatches);

      setMatches(finalMatches);

      let fetchedExperts: ExpertPredictionPublication[] = [];
      try {
        fetchedExperts = await fetchExpertPredictions();
      } catch (expertError) {
        fetchedExperts = [];
      }
      if (fetchedExperts.length === 0 && finalMatches.length > 0) {
        fetchedExperts = generateExpertPredictionsForMatches(finalMatches);
      }
      setExpertPredictions(fetchedExperts);
      setExpertPredictionsError("");
      getExpertPredictionData().then(setExpertData).catch(() => {});

      setLastUpdated(new Date(officialData.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      console.error("[DIAGNOSTIC] Erreur de chargement :", err);
      setError(err instanceof Error ? err.message : "Les matchs ne peuvent pas être chargés actuellement.");
    } finally {
      if (!isAutoRefresh) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();

    // Actualisation rapide toutes les 15s dans la rubrique Live, 60s sinon
    const pollInterval = activeRubric === "live" ? 15000 : 60000;

    const interval = setInterval(() => {
      void loadData(true);
    }, pollInterval);

    return () => clearInterval(interval);
  }, [loadData, activeRubric]);

  const featuredMatch = matches[0];
  const averagePotential =
    matches.length > 0
      ? Math.round(
          matches.reduce((sum, item) => sum + item.prediction.valueScore, 0) /
            matches.length
        )
      : 0;

  // Render content depending on active rubric
  const renderRubricContent = () => {
    if (loading) {
      return <div className="message">⏳ Chargement de l'application...</div>;
    }

    if (error) {
      return (
        <div className="error">
          ⚠️ {error}
          <button onClick={() => void loadData()}>Réessayer</button>
        </div>
      );
    }

    switch (activeRubric) {
      case "accueil": {
        const plCount = matches.filter(m => m.match.strCompetition?.toLowerCase().includes("premier league") || m.match.strLeague?.toLowerCase().includes("premier league")).length;
        const ligaCount = matches.filter(m => m.match.strCompetition?.toLowerCase().includes("laliga") || m.match.strLeague?.toLowerCase().includes("la liga")).length;
        const serieaCount = matches.filter(m => m.match.strCompetition?.toLowerCase().includes("serie a") || m.match.strLeague?.toLowerCase().includes("serie a")).length;
        const bundesCount = matches.filter(m => m.match.strCompetition?.toLowerCase().includes("bundesliga") || m.match.strLeague?.toLowerCase().includes("bundesliga")).length;
        const ligue1Count = matches.filter(m => m.match.strCompetition?.toLowerCase().includes("ligue 1") || m.match.strLeague?.toLowerCase().includes("ligue 1")).length;

        const filtered = matches.filter((item) => {
          if (homeFilterTab === "FAV") return favorites.includes(item.match.idEvent);
          if (homeFilterTab === "PL") return item.match.strCompetition?.toLowerCase().includes("premier league") || item.match.strLeague?.toLowerCase().includes("premier league");
          if (homeFilterTab === "LIGA") return item.match.strCompetition?.toLowerCase().includes("laliga") || item.match.strLeague?.toLowerCase().includes("la liga");
          if (homeFilterTab === "SERIEA") return item.match.strCompetition?.toLowerCase().includes("serie a") || item.match.strLeague?.toLowerCase().includes("serie a");
          if (homeFilterTab === "BUNDES") return item.match.strCompetition?.toLowerCase().includes("bundesliga") || item.match.strLeague?.toLowerCase().includes("bundesliga");
          if (homeFilterTab === "LIGUE1") return item.match.strCompetition?.toLowerCase().includes("ligue 1") || item.match.strLeague?.toLowerCase().includes("ligue 1");
          if (homeFilterTab === "ALL") return true;
          if (homeFilterTab === "VALUE") return item.prediction.valueScore >= 75;
          return true;
        });

        return (
          <>
            <Hero
              matches={matches}
              averagePotential={averagePotential}
              featuredMatch={featuredMatch}
            />

            <SafePronoCard
              matches={matches}
              onSelect={handleSelectMatch}
            />

            <div className="dashboard-controls">
              <div className="filter-tabs">
                <button className={`filter-tab ${homeFilterTab === "ALL" ? "active" : ""}`} onClick={() => setHomeFilterTab("ALL")}>Tous les Clubs ({matches.length})</button>
                <button className={`filter-tab ${homeFilterTab === "PL" ? "active" : ""}`} onClick={() => setHomeFilterTab("PL")}>Premier League ({plCount})</button>
                <button className={`filter-tab ${homeFilterTab === "LIGA" ? "active" : ""}`} onClick={() => setHomeFilterTab("LIGA")}>La Liga ({ligaCount})</button>
                <button className={`filter-tab ${homeFilterTab === "SERIEA" ? "active" : ""}`} onClick={() => setHomeFilterTab("SERIEA")}>Serie A ({serieaCount})</button>
                <button className={`filter-tab ${homeFilterTab === "BUNDES" ? "active" : ""}`} onClick={() => setHomeFilterTab("BUNDES")}>Bundesliga ({bundesCount})</button>
                <button className={`filter-tab ${homeFilterTab === "LIGUE1" ? "active" : ""}`} onClick={() => setHomeFilterTab("LIGUE1")}>Ligue 1 ({ligue1Count})</button>
                <button className={`filter-tab ${homeFilterTab === "FAV" ? "active" : ""}`} onClick={() => setHomeFilterTab("FAV")}><Star size={14} fill={homeFilterTab === "FAV" ? "#fbbf24" : "none"} /> Favoris ({favorites.length})</button>
                <button className={`filter-tab ${homeFilterTab === "VALUE" ? "active" : ""}`} onClick={() => setHomeFilterTab("VALUE")}><Zap size={14} /> Value Bets</button>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="message" style={{ borderLeft: '4px solid var(--warning)', padding: '20px' }}>
                <strong>Aucun match disponible pour ce filtre.</strong>
              </div>
            ) : (
              <section className="prediction-grid">
                {filtered.map((item) => (
                  <MatchCard
                    key={item.match.idEvent}
                    item={item}
                    onSelect={handleSelectMatch}
                    isFavorite={favorites.includes(item.match.idEvent)}
                    onToggleFavorite={toggleFavorite}
                  />
                ))}
              </section>
            )}
          </>
        );
      }

      case "live": {
        return <LiveMatchCenter matches={matches} onSelect={handleSelectMatch} />;
      }

      case "calendrier": {
        return (
          <ScheduleCalendar
            matches={matches}
            onSelect={handleSelectMatch}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
          />
        );
      }

      case "competitions": {
        return (
          <div className="rubric-view">
            <div className="rubric-view-header">
              <h2><Trophy size={22} /> Grandes Compétitions Internationales</h2>
              <p>Les compétitions reçues dynamiquement depuis n8n sont ajoutées automatiquement à cette liste et au moteur de pronostics.</p>
            </div>
            <div className="prediction-grid">
              {matches.map((item) => (
                <MatchCard key={item.match.idEvent} item={item} onSelect={handleSelectMatch} isFavorite={favorites.includes(item.match.idEvent)} onToggleFavorite={toggleFavorite} />
              ))}
            </div>
          </div>
        );
      }

      case "pronostics-ia": {
        return <PronosticsCenter matches={matches} onSelect={handleSelectMatch} />;
      }

      case "pronostics-experts": {
        return (<>
          {expertData && expertData.fixtures.length > 0 && (
            <ExpertMatches fixtures={expertData.fixtures} sources={expertData.sources} updatedAt={expertData.updatedAt} />
          )}
          <ExpertsPronosticsCenter matches={matches} expertPredictions={expertPredictions} error={expertPredictionsError} onSelect={handleSelectMatch} />
        </>);
      }

      case "consensus": {
        return <ConsensusCenter matches={matches} expertPredictions={expertPredictions} />;
      }

      case "comparateur": {
        return <PredictionComparator matches={matches} expertPredictions={expertPredictions} error={expertPredictionsError} onSelect={handleSelectMatch} lastUpdated={lastUpdated} />;
      }

      case "analyse-ia": {
        return (
          <div className="rubric-view">
            <div className="rubric-view-header">
              <h2><Cpu size={22} /> Pronostic IA exclusif</h2>
              <p>Pronostics calculés par Fab’s Foot à partir des résultats récents.</p>
            </div>
            {matches.length ? (
              <section className="prediction-grid">
                {matches.map((item) => (
                  <div className="ai-projected-match" key={item.match.idEvent}>
                    <MatchCard
                      item={item}
                      onSelect={handleSelectMatch}
                      isFavorite={favorites.includes(item.match.idEvent)}
                      onToggleFavorite={toggleFavorite}
                    />
                  </div>
                ))}
              </section>
            ) : (
              <div className="message">Aucun match officiel n’est publié pour le moment.</div>
            )}
          </div>
        );
      }

      case "statistiques": {
        return (
          <div className="rubric-view">
            <div className="rubric-view-header">
              <h2><BarChart2 size={22} /> Tendances Statistiques & Formes</h2>
              <p>Comparatif des formes récentes, buts inscrits et encaissés (utilisé comme base pour les pronostics).</p>
            </div>
            <div className="prediction-grid">
              {matches.map((item) => (
                <div key={item.match.idEvent} className="stat-card" style={{ padding: '20px' }}>
                  <strong>{item.match.strHomeTeam} vs {item.match.strAwayTeam}</strong>
                  <div className="stat-row"><span>Forme Domicile :</span> <strong>{item.home.played ? `${getForm(item.home)}%` : "N/D"}</strong></div>
                  <div className="stat-row"><span>Forme Extérieur :</span> <strong>{item.away.played ? `${getForm(item.away)}%` : "N/D"}</strong></div>
                  <div className="stat-row"><span>Buts Domicile :</span> <strong>{item.home.goalsFor}</strong></div>
                  <div className="stat-row"><span>Buts Extérieur :</span> <strong>{item.away.goalsFor}</strong></div>
                </div>
              ))}
            </div>
          </div>
        );
      }

      case "classements": {
        return (
          <div className="rubric-view">
            <div className="rubric-view-header">
              <h2><ListOrdered size={22} /> Classements & Groupes</h2>
              <p>Les classements officiels.</p>
            </div>
            <div className="stat-card" style={{ padding: '25px', textAlign: 'center' }}>
              <p style={{ color: 'var(--text-muted)' }}>Statistiques d’équipe basées sur les données officielles vérifiées.</p>
            </div>
          </div>
        );
      }

      case "recherche": {
        const searchResults = matches.filter(m =>
          m.match.strHomeTeam.toLowerCase().includes(searchQuery.toLowerCase()) ||
          m.match.strAwayTeam.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (m.match.strLeague || m.competition.label).toLowerCase().includes(searchQuery.toLowerCase())
        );

        return (
          <div className="rubric-view">
            <div className="rubric-view-header">
              <h2><Search size={22} /> Recherche Intelligente</h2>
              <p>Recherchez n'importe quelle équipe ou compétition.</p>
            </div>
            <div className="search-box" style={{ marginBottom: '25px' }}>
              <Search size={18} />
              <input
                type="text"
                placeholder="Ex: PSG, Real Madrid, Premier League..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: '100%', padding: '12px 12px 12px 45px', borderRadius: '10px', background: 'var(--panel)', border: '1px solid var(--line-strong)', color: 'var(--text)' }}
              />
            </div>
            {searchResults.length === 0 ? (
              <div className="message">Aucun résultat pour "{searchQuery}".</div>
            ) : (
              <section className="prediction-grid">
                {searchResults.map((item) => (
                  <MatchCard key={item.match.idEvent} item={item} onSelect={handleSelectMatch} isFavorite={favorites.includes(item.match.idEvent)} onToggleFavorite={toggleFavorite} />
                ))}
              </section>
            )}
          </div>
        );
      }

      case "historique": {
        return (
          <div className="rubric-view">
            <div className="rubric-view-header">
              <h2><HistoryIcon size={22} /> Historique des Analyses</h2>
              <p>Retrouvez les fiches consultées au cours de votre session.</p>
            </div>
            {analyzedHistory.length === 0 ? (
              <div className="message">Aucun historique d'analyse pour l'instant.</div>
            ) : (
              <section className="prediction-grid">
                {analyzedHistory.map((item, idx) => (
                  <MatchCard key={`${item.match.idEvent}-${idx}`} item={item} onSelect={handleSelectMatch} isFavorite={favorites.includes(item.match.idEvent)} onToggleFavorite={toggleFavorite} />
                ))}
              </section>
            )}
          </div>
        );
      }

      case "espace-personnel": {
        return (
          <PersonalSpace
            matches={matches}
            onSelectMatch={handleSelectMatch}
            favoriteTeams={favoriteTeams}
            onToggleTeamFavorite={toggleTeamFavorite}
            favoriteCompetitions={favoriteCompetitions}
            onToggleCompFavorite={toggleCompFavorite}
            favoriteMarkets={favoriteMarkets}
            onToggleMarketFavorite={toggleMarketFavorite}
            analyzedHistory={analyzedHistory}
            onClearHistory={() => setAnalyzedHistory([])}
          />
        );
      }

      default:
        return null;
    }
  };

  return (
    <div className="app">
      <Header
        onRefresh={() => void loadData()}
        loading={loading}
        lastUpdated={lastUpdated}
        connected={!error}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
        matches={matches}
      />

      <Navigation activeRubric={activeRubric} onSelectRubric={setActiveRubric} />

      {coverageNotice && (
        <div style={{ background: 'rgba(245, 158, 11, 0.12)', borderBottom: '1px solid rgba(245, 158, 11, 0.3)', padding: '10px 20px', textAlign: 'center', fontSize: '13px', color: '#f59e0b' }}>
          ⚠️ {coverageNotice}
        </div>
      )}

      <main className="container">
        {renderRubricContent()}
      </main>

      {selected && (
        <MatchModal selected={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

export default App;
