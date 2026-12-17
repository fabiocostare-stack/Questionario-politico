-- Nessun identificativo: solo città, versione, risposte e giorno (senza ora).
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  city TEXT NOT NULL,
  version TEXT NOT NULL,
  answers TEXT NOT NULL,
  important TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_submissions_city ON submissions (city);

-- Contatore giornaliero aggregato (almeno 5 risposte valide): nessuna risposta salvata, nessun identificativo.
CREATE TABLE IF NOT EXISTS activity_counts (
  day TEXT NOT NULL,
  city TEXT NOT NULL,
  version TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, city, version)
);

-- Contatore giornaliero aggregato delle visite per pagina (deduplica per sessione lato browser): nessun dato personale.
CREATE TABLE IF NOT EXISTS page_views (
  day TEXT NOT NULL,
  page TEXT NOT NULL,
  city TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, page)
);
CREATE INDEX IF NOT EXISTS idx_page_views_city ON page_views (city);
