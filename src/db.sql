-- TorqRay Quote Guard — Cloudflare D1 (SQLite) Schema
CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  vehicle_type TEXT,
  vehicle TEXT,
  currency TEXT,
  fairness_score INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_scans_ip_hash ON scans (ip_hash);

CREATE TABLE IF NOT EXISTS paid_passes (
  token TEXT PRIMARY KEY,
  email TEXT,
  provider_payment_id TEXT UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_paid_passes_expires ON paid_passes (expires_at);
