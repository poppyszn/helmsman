package health

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/poppyszn/helmsman/internal/catalog"
	"github.com/poppyszn/helmsman/internal/store"
)

func TestReadCertReportsExpiryAndWhatIsWrong(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer srv.Close()
	// The test server's certificate is self signed and made for 127.0.0.1 and example.com, so it is read
	// but not trusted.
	c := ReadCert(context.Background(), srv.URL, time.Now())
	if c.NotAfter == nil || c.NotAfter.Before(time.Now()) {
		t.Fatalf("expiry must be read: %+v", c)
	}
	if c.Problem != "untrusted certificate" {
		t.Fatalf("a self signed certificate is untrusted, got %q", c.Problem)
	}
	if got := CertState(&c, time.Now()); got != CertProblem {
		t.Fatalf("state: %s", got)
	}
	// The same certificate seen from far in the future has expired.
	future := time.Now().Add(100 * 365 * 24 * time.Hour)
	if got := CertState(&c, future); got != CertExpired {
		t.Fatalf("expired state: %s", got)
	}
	// Nothing listens: unreachable, without a date.
	dead := ReadCert(context.Background(), "https://127.0.0.1:1", time.Now())
	if dead.Problem != "unreachable" || dead.NotAfter != nil {
		t.Fatalf("unreachable: %+v", dead)
	}
}

func TestCertStateThresholds(t *testing.T) {
	now := time.Date(2026, 6, 1, 12, 0, 0, 0, time.UTC)
	at := func(d time.Duration) *store.Cert { e := now.Add(d); return &store.Cert{NotAfter: &e} }
	cases := []struct {
		c    *store.Cert
		want string
	}{
		{at(90 * 24 * time.Hour), CertOK},
		{at(29 * 24 * time.Hour), CertWarn},
		{at(6 * 24 * time.Hour), CertSoon},
		{at(-time.Hour), CertExpired},
		{nil, CertNoHTTPS},
		{&store.Cert{Problem: "unreachable"}, CertProblem},
	}
	for i, c := range cases {
		if got := CertState(c.c, now); got != c.want {
			t.Errorf("case %d: got %s want %s", i, got, c.want)
		}
	}
	if d := DaysLeft(at(29*24*time.Hour+time.Hour), now); d != 29 {
		t.Errorf("days left: %d", d)
	}
}

func TestCertURLNeedsHTTPS(t *testing.T) {
	if CertURL(catalog.Env{URL: "http://app.example.com"}) != "" || CertURL(catalog.Env{}) != "" {
		t.Fatal("plain http has no certificate")
	}
	if CertURL(catalog.Env{URL: "https://app.example.com/x"}) == "" {
		t.Fatal("https has one")
	}
}
