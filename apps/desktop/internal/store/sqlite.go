package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
	_ "modernc.org/sqlite"
)

type Store struct {
	db *sql.DB
}

func Open(dataDir string) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, err
	}
	dbPath := filepath.Join(dataDir, "streamvault.db")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &Store{db: db}
	if err := s.migrate(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) migrate() error {
	_, err := s.db.Exec(`
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  save_path TEXT NOT NULL,
  temp_path TEXT NOT NULL,
  status TEXT NOT NULL,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  downloaded INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  supports_range INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS license_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  license_key TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL DEFAULT '',
  entitlement_json TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
`)
	if err != nil {
		return err
	}
	_, _ = s.db.Exec(`ALTER TABLE jobs ADD COLUMN engine TEXT NOT NULL DEFAULT 'http'`)
	var count int
	if err := s.db.QueryRow(`SELECT count(*) FROM pragma_table_info('jobs') WHERE name = 'scheduled_at'`).Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		_, err = s.db.Exec(`ALTER TABLE jobs ADD COLUMN scheduled_at TEXT`)
	}
	return err
}

func (s *Store) UpsertJob(job downloader.Job) error {
	var scheduled any
	if job.ScheduledAt != nil {
		scheduled = job.ScheduledAt.UTC().Format(time.RFC3339Nano)
	}
	var completed any
	if job.CompletedAt != nil {
		completed = job.CompletedAt.UTC().Format(time.RFC3339Nano)
	}
	rangeFlag := 0
	if job.SupportsRange {
		rangeFlag = 1
	}
	eng := job.Engine
	if eng == "" {
		eng = downloader.EngineHTTP
	}
	_, err := s.db.Exec(`
INSERT INTO jobs (id, url, file_name, save_path, temp_path, status, total_bytes, downloaded, error, supports_range, created_at, updated_at, completed_at, engine, scheduled_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  url=excluded.url,
  file_name=excluded.file_name,
  save_path=excluded.save_path,
  temp_path=excluded.temp_path,
  status=excluded.status,
  total_bytes=excluded.total_bytes,
  downloaded=excluded.downloaded,
  error=excluded.error,
  supports_range=excluded.supports_range,
  updated_at=excluded.updated_at,
  completed_at=excluded.completed_at,
  engine=excluded.engine,
  scheduled_at=excluded.scheduled_at
`, job.ID, job.URL, job.FileName, job.SavePath, job.TempPath, string(job.Status),
		job.TotalBytes, job.Downloaded, job.Error, rangeFlag,
		job.CreatedAt.UTC().Format(time.RFC3339Nano),
		job.UpdatedAt.UTC().Format(time.RFC3339Nano),
		completed, eng, scheduled,
	)
	return err
}

func (s *Store) ListJobs() ([]downloader.Job, error) {
	rows, err := s.db.Query(`SELECT id, url, file_name, save_path, temp_path, status, total_bytes, downloaded, error, supports_range, created_at, updated_at, completed_at, COALESCE(engine,'http'), scheduled_at FROM jobs ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []downloader.Job
	for rows.Next() {
		j, err := scanJob(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, j)
	}
	return out, rows.Err()
}

func (s *Store) GetJob(id string) (downloader.Job, error) {
	row := s.db.QueryRow(`SELECT id, url, file_name, save_path, temp_path, status, total_bytes, downloaded, error, supports_range, created_at, updated_at, completed_at, COALESCE(engine,'http'), scheduled_at FROM jobs WHERE id = ?`, id)
	return scanJob(row)
}

func (s *Store) DeleteJob(id string) error {
	_, err := s.db.Exec(`DELETE FROM jobs WHERE id = ?`, id)
	return err
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanJob(r rowScanner) (downloader.Job, error) {
	var j downloader.Job
	var status string
	var rangeFlag int
	var created, updated string
	var completed, scheduled sql.NullString
	var engine string
	err := r.Scan(&j.ID, &j.URL, &j.FileName, &j.SavePath, &j.TempPath, &status,
		&j.TotalBytes, &j.Downloaded, &j.Error, &rangeFlag, &created, &updated, &completed, &engine, &scheduled)
	if err != nil {
		return j, err
	}
	j.Status = downloader.Status(status)
	j.Engine = engine
	if j.Engine == "" {
		j.Engine = downloader.EngineHTTP
	}
	j.SupportsRange = rangeFlag == 1
	j.CreatedAt, _ = time.Parse(time.RFC3339Nano, created)
	j.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updated)
	if completed.Valid && completed.String != "" {
		t, err := time.Parse(time.RFC3339Nano, completed.String)
		if err == nil {
			j.CompletedAt = &t
		}
	}
	if scheduled.Valid {
		when, err := time.Parse(time.RFC3339Nano, scheduled.String)
		if err != nil {
			return j, err
		}
		j.ScheduledAt = &when
	}
	return j, nil
}

func (s *Store) GetSetting(key, fallback string) string {
	var v string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&v)
	if err != nil {
		return fallback
	}
	return v
}

func (s *Store) SetSetting(key, value string) error {
	_, err := s.db.Exec(`
INSERT INTO settings (key, value) VALUES (?, ?)
ON CONFLICT(key) DO UPDATE SET value=excluded.value
`, key, value)
	return err
}

type LicenseCache struct {
	LicenseKey      string
	Token           string
	EntitlementJSON string
	UpdatedAt       time.Time
}

func (s *Store) GetLicenseCache() (LicenseCache, error) {
	var c LicenseCache
	var updated string
	err := s.db.QueryRow(`SELECT license_key, token, entitlement_json, updated_at FROM license_cache WHERE id = 1`).
		Scan(&c.LicenseKey, &c.Token, &c.EntitlementJSON, &updated)
	if err == sql.ErrNoRows {
		return LicenseCache{}, nil
	}
	if err != nil {
		return c, err
	}
	c.UpdatedAt, _ = time.Parse(time.RFC3339Nano, updated)
	return c, nil
}

func (s *Store) SaveLicenseCache(licenseKey, token string, entitlement any) error {
	b, err := json.Marshal(entitlement)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(`
INSERT INTO license_cache (id, license_key, token, entitlement_json, updated_at)
VALUES (1, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  license_key=excluded.license_key,
  token=excluded.token,
  entitlement_json=excluded.entitlement_json,
  updated_at=excluded.updated_at
`, licenseKey, token, string(b), time.Now().UTC().Format(time.RFC3339Nano))
	return err
}

func (s *Store) ClearLicenseCache() error {
	_, err := s.db.Exec(`DELETE FROM license_cache WHERE id = 1`)
	return err
}

func DefaultDataDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "StreamVault"), nil
}

func DefaultDownloadDir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(home, "Downloads", "StreamVault")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("create download dir: %w", err)
	}
	return dir, nil
}
