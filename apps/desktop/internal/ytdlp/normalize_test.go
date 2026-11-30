package ytdlp

import "testing"

func TestIsTikTokPhoto(t *testing.T) {
	tests := []struct {
		url  string
		want bool
	}{
		{"https://www.tiktok.com/@creator/photo/123456", true},
		{"https://m.tiktok.com/@creator/photo/123456?lang=en", true},
		{"https://tiktok.com/@creator/photo/123456/", true},
		{"https://www.tiktok.com/@creator/video/123456", false},
		{"https://not-tiktok.com/@creator/photo/123456", false},
		{"https://www.tiktok.com/@creator/photo/not-a-number", false},
		{"ftp://www.tiktok.com/@creator/photo/123456", false},
	}
	for _, test := range tests {
		if got := IsTikTokPhoto(test.url); got != test.want {
			t.Errorf("IsTikTokPhoto(%q) = %t, want %t", test.url, got, test.want)
		}
	}
}
