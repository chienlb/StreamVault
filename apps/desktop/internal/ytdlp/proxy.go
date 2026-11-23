package ytdlp

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

// StartLocalProxy starts a 127.0.0.1 HTTP proxy that uses Go's DNS resolver.
// curl_cffi inside yt-dlp often fails on broken ISP IPv6 DNS; tunneling via
// this proxy fixes TikTok/YouTube "Could not resolve host" errors.
func StartLocalProxy(ctx context.Context) (addr string, stop func(), err error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", nil, err
	}
	dialer := &net.Dialer{Timeout: 20 * time.Second, KeepAlive: 30 * time.Second}
	server := &http.Server{
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodConnect {
				handleCONNECT(w, r, dialer)
				return
			}
			handleHTTP(w, r, dialer)
		}),
		ReadHeaderTimeout: 15 * time.Second,
	}
	go func() {
		_ = server.Serve(ln)
	}()
	stop = func() {
		c, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = server.Shutdown(c)
		_ = ln.Close()
	}
	go func() {
		<-ctx.Done()
		stop()
	}()
	return ln.Addr().String(), stop, nil
}

func handleCONNECT(w http.ResponseWriter, r *http.Request, dialer *net.Dialer) {
	host := r.Host
	if !strings.Contains(host, ":") {
		host += ":443"
	}
	dest, err := dialer.DialContext(r.Context(), "tcp", host)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	hj, ok := w.(http.Hijacker)
	if !ok {
		_ = dest.Close()
		http.Error(w, "hijack not supported", http.StatusInternalServerError)
		return
	}
	client, _, err := hj.Hijack()
	if err != nil {
		_ = dest.Close()
		return
	}
	_, _ = client.Write([]byte("HTTP/1.1 200 Connection Established\r\n\r\n"))
	defer client.Close()
	defer dest.Close()
	errCh := make(chan struct{}, 2)
	go func() { _, _ = io.Copy(dest, client); errCh <- struct{}{} }()
	go func() { _, _ = io.Copy(client, dest); errCh <- struct{}{} }()
	<-errCh
}

func handleHTTP(w http.ResponseWriter, r *http.Request, dialer *net.Dialer) {
	if !r.URL.IsAbs() {
		http.Error(w, "absolute URL required", http.StatusBadRequest)
		return
	}
	outReq, err := http.NewRequestWithContext(r.Context(), r.Method, r.URL.String(), r.Body)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	outReq.Header = r.Header.Clone()
	transport := &http.Transport{
		DialContext:           dialer.DialContext,
		ResponseHeaderTimeout: 45 * time.Second,
		ForceAttemptHTTP2:     true,
	}
	resp, err := transport.RoundTrip(outReq)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	for k, vv := range resp.Header {
		for _, v := range vv {
			w.Header().Add(k, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

func proxyURL(addr string) string {
	return fmt.Sprintf("http://%s", addr)
}
