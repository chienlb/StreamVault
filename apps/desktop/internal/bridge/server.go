package bridge

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
	"github.com/streamvault/desktop/internal/update"
)

const DefaultAddr = "127.0.0.1:17832"

type Adder interface {
	AddDownload(url string) (downloader.Job, error)
}

type Server struct {
	addr   string
	adder  Adder
	server *http.Server
}

func New(addr string, adder Adder) *Server {
	if addr == "" {
		addr = DefaultAddr
	}
	return &Server{addr: addr, adder: adder}
}

func (s *Server) Start() error {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/api/downloads", s.handleDownloads)
	mux.HandleFunc("/api/detect", s.handleDetect)

	s.server = &http.Server{
		Addr:              s.addr,
		Handler:           withCORS(mux),
		ReadHeaderTimeout: 5 * time.Second,
	}

	ln, err := net.Listen("tcp", s.addr)
	if err != nil {
		return fmt.Errorf("bridge listen %s: %w", s.addr, err)
	}
	go func() {
		_ = s.server.Serve(ln)
	}()
	return nil
}

func (s *Server) Stop(ctx context.Context) error {
	if s.server == nil {
		return nil
	}
	return s.server.Shutdown(ctx)
}

func (s *Server) Addr() string { return s.addr }

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"service": "streamvault-bridge",
		"version": update.AppVersion,
	})
}

type addRequest struct {
	URL      string `json:"url"`
	Title    string `json:"title,omitempty"`
	PageURL  string `json:"pageUrl,omitempty"`
	MimeType string `json:"mimeType,omitempty"`
}

func (s *Server) handleDownloads(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "message": "POST only"})
		return
	}
	var body addRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "message": "invalid JSON"})
		return
	}
	raw := strings.TrimSpace(body.URL)
	page := strings.TrimSpace(body.PageURL)
	url := downloader.ResolveDownloadURL(raw, page)
	if url == "" {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "message": "URL is required"})
		return
	}
	if downloader.IsEphemeralCDN(raw) && !downloader.IsSitePage(url) {
		writeJSON(w, http.StatusBadRequest, map[string]any{
			"ok":      false,
			"message": "This is a temporary stream URL. Open the video page and send the page link (youtube.com / tiktok.com) instead.",
		})
		return
	}
	if err := downloader.ValidateURL(url); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	job, err := s.adder.AddDownload(url)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"job":      job,
		"resolved": url,
	})
}

// handleDetect is a lightweight echo used by the extension to confirm bridge reachability
// and optionally validate a candidate URL without enqueueing.
func (s *Server) handleDetect(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "message": "POST only"})
		return
	}
	var body addRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "message": "invalid JSON"})
		return
	}
	err := downloader.ValidateURL(strings.TrimSpace(body.URL))
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]any{"ok": false, "valid": false, "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"valid":  true,
		"engine": downloader.ChooseEngine(strings.TrimSpace(body.URL)),
	})
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
