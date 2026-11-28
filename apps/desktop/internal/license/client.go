package license

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"runtime"
	"time"
)

type Tier string

const (
	TierFree     Tier = "free"
	TierTrial    Tier = "trial"
	TierPro      Tier = "pro"
	TierLifetime Tier = "lifetime"
)

type Features struct {
	MaxConcurrent int  `json:"maxConcurrent"`
	BatchDownload bool `json:"batchDownload"`
	Convert       bool `json:"convert"`
	SpeedLimit    bool `json:"speedLimit"`
	Schedule      bool `json:"schedule"`
	URLListImport bool `json:"urlListImport"`
}

type Entitlement struct {
	Tier             Tier     `json:"tier"`
	Features         Features `json:"features"`
	ExpiresAt        *string  `json:"expiresAt"`
	DeviceID         string   `json:"deviceId"`
	LicenseKeyMasked string   `json:"licenseKeyMasked"`
}

var ErrUnavailable = errors.New("license server unavailable")

type Client struct {
	BaseURL    string
	HTTPClient *http.Client
	DeviceID   string
}

func NewClient(baseURL string) *Client {
	if baseURL == "" {
		baseURL = "http://localhost:3100"
	}
	return &Client{
		BaseURL:  baseURL,
		DeviceID: DeviceFingerprint(),
		HTTPClient: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

func DeviceFingerprint() string {
	host, _ := os.Hostname()
	raw := fmt.Sprintf("%s|%s|%s", host, runtime.GOOS, runtime.GOARCH)
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:16])
}

func DefaultFeatures(tier Tier) Features {
	switch tier {
	case TierTrial, TierPro, TierLifetime:
		return Features{
			MaxConcurrent: 8,
			BatchDownload: true,
			Convert:       true,
			SpeedLimit:    true,
			Schedule:      true,
			URLListImport: true,
		}
	default:
		return Features{
			MaxConcurrent: 2,
			BatchDownload: false,
			Convert:       false,
			SpeedLimit:    false,
			Schedule:      false,
			URLListImport: false,
		}
	}
}

func FreeEntitlement(deviceID string) Entitlement {
	return Entitlement{
		Tier:             TierFree,
		Features:         DefaultFeatures(TierFree),
		DeviceID:         deviceID,
		LicenseKeyMasked: "",
	}
}

type activateRequest struct {
	LicenseKey string `json:"licenseKey"`
	DeviceID   string `json:"deviceId"`
	DeviceName string `json:"deviceName,omitempty"`
	AppVersion string `json:"appVersion,omitempty"`
}

type activateResponse struct {
	OK          bool        `json:"ok"`
	Token       string      `json:"token"`
	Entitlement Entitlement `json:"entitlement"`
	Message     string      `json:"message,omitempty"`
}

func (c *Client) Activate(key, appVersion string) (token string, ent Entitlement, err error) {
	host, _ := os.Hostname()
	body := activateRequest{
		LicenseKey: key,
		DeviceID:   c.DeviceID,
		DeviceName: host,
		AppVersion: appVersion,
	}
	var resp activateResponse
	if err := c.post("/licenses/activate", body, &resp); err != nil {
		return "", Entitlement{}, err
	}
	if !resp.OK {
		if resp.Message == "" {
			resp.Message = "activation failed"
		}
		return "", Entitlement{}, errors.New(resp.Message)
	}
	return resp.Token, resp.Entitlement, nil
}

type validateRequest struct {
	Token    string `json:"token"`
	DeviceID string `json:"deviceId"`
}

func (c *Client) Validate(token string) (Entitlement, error) {
	var resp activateResponse
	if err := c.post("/licenses/validate", validateRequest{Token: token, DeviceID: c.DeviceID}, &resp); err != nil {
		return Entitlement{}, err
	}
	if !resp.OK {
		msg := resp.Message
		if msg == "" {
			msg = "validation failed"
		}
		return Entitlement{}, errors.New(msg)
	}
	return resp.Entitlement, nil
}

func (c *Client) Deactivate(token string) error {
	var resp activateResponse
	if err := c.post("/licenses/deactivate", validateRequest{Token: token, DeviceID: c.DeviceID}, &resp); err != nil {
		return err
	}
	if !resp.OK {
		msg := resp.Message
		if msg == "" {
			msg = "deactivation failed"
		}
		return errors.New(msg)
	}
	return nil
}

func (c *Client) post(path string, payload any, out any) error {
	b, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequest(http.MethodPost, c.BaseURL+path, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return err
	}
	if resp.StatusCode >= 500 {
		return fmt.Errorf("%w: HTTP %d", ErrUnavailable, resp.StatusCode)
	}
	if resp.StatusCode >= 400 {
		var er struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(data, &er)
		if er.Message != "" {
			return errors.New(er.Message)
		}
		return fmt.Errorf("license API HTTP %d", resp.StatusCode)
	}
	return json.Unmarshal(data, out)
}
