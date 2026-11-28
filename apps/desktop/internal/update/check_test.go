package update

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

type manifestTransport func(*http.Request) (*http.Response, error)

func (transport manifestTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	return transport(req)
}

func TestCheckManifest(t *testing.T) {
	for _, tc := range []struct {
		name     string
		status   int
		body     string
		platform string
		wantURL  string
		newer    bool
		wantErr  bool
	}{
		{"windows update", 200, `{"version":"v0.10.0","windowsUrl":"https://example.com/install.exe"}`, "windows", "https://example.com/install.exe", true, false},
		{"macOS update", 200, `{"version":"1.0.0","macosUrl":"https://example.com/install.dmg"}`, "darwin", "https://example.com/install.dmg", true, false},
		{"older release", 200, `{"version":"0.0.9"}`, "windows", "", false, false},
		{"current release", 200, `{"version":"0.1.0"}`, "windows", "", false, false},
		{"server failure", 503, `{}`, "windows", "", false, true},
		{"invalid version", 200, `{"version":"0.2.0-rc.1"}`, "windows", "", false, true},
		{"insecure download", 200, `{"version":"1.0.0","windowsUrl":"http://example.com/install.exe"}`, "windows", "", false, true},
		{"malformed response", 200, `{"version":"1.0.0"}{}`, "windows", "", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &http.Client{Transport: manifestTransport(func(_ *http.Request) (*http.Response, error) {
				return &http.Response{
					StatusCode: tc.status,
					Body:       io.NopCloser(strings.NewReader(tc.body)),
				}, nil
			})}
			got, err := check(client, "https://example.com/update.json", tc.platform)
			if (err != nil) != tc.wantErr {
				t.Fatalf("error = %v, want error %v", err, tc.wantErr)
			}
			if got.UpdateAvailable != tc.newer || got.DownloadURL != tc.wantURL {
				t.Fatalf("result = %+v, want update %v and URL %q", got, tc.newer, tc.wantURL)
			}
		})
	}
}
