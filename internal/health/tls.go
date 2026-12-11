package health

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"net"
	"net/url"
	"time"

	"github.com/poppyszn/helmsman/internal/catalog"
	"github.com/poppyszn/helmsman/internal/store"
)

// CertEvery is how often the certificates are read.
const CertEvery = 12 * time.Hour

// Certificate states used for alerts and for the colour of the countdown.
const (
	CertOK       = "ok"
	CertWarn     = "warn"    // under 30 days
	CertSoon     = "soon"    // under 7 days
	CertExpired  = "expired" // past its end date
	CertProblem  = "problem" // untrusted, wrong name, unreachable
	CertNoHTTPS  = "none"    // the URL is not https
	certDialWait = 8 * time.Second
)

// CertURL picks the address whose certificate matters: the environment's public URL when it is https.
func CertURL(spec catalog.Env) string {
	if u, err := url.Parse(spec.URL); err == nil && u.Scheme == "https" && u.Hostname() != "" {
		return spec.URL
	}
	return ""
}

// ReadCert connects to the host of rawURL and reports the certificate it presents. It reads the certificate
// even when it is not trusted, then checks it against the system roots to say what is wrong.
func ReadCert(ctx context.Context, rawURL string, now time.Time) store.Cert {
	u, err := url.Parse(rawURL)
	if err != nil || u.Hostname() == "" {
		return store.Cert{Problem: "bad url"}
	}
	host := u.Hostname()
	port := u.Port()
	if port == "" {
		port = "443"
	}
	c := store.Cert{Host: host, CheckedAt: now}
	d := tls.Dialer{NetDialer: &net.Dialer{Timeout: certDialWait}, Config: &tls.Config{ServerName: host, InsecureSkipVerify: true}} // #nosec G402 -- read only, verified below
	cctx, cancel := context.WithTimeout(ctx, certDialWait)
	defer cancel()
	conn, err := d.DialContext(cctx, "tcp", net.JoinHostPort(host, port))
	if err != nil {
		c.Problem = "unreachable"
		return c
	}
	defer conn.Close()
	tc, ok := conn.(*tls.Conn)
	if !ok || len(tc.ConnectionState().PeerCertificates) == 0 {
		c.Problem = "no certificate"
		return c
	}
	chain := tc.ConnectionState().PeerCertificates
	leaf := chain[0]
	c.NotBefore, c.NotAfter = &leaf.NotBefore, &leaf.NotAfter
	c.Subject = leaf.Subject.CommonName
	if c.Subject == "" && len(leaf.DNSNames) > 0 {
		c.Subject = leaf.DNSNames[0]
	}
	c.Issuer = leaf.Issuer.CommonName
	if c.Issuer == "" && len(leaf.Issuer.Organization) > 0 {
		c.Issuer = leaf.Issuer.Organization[0]
	}
	inter := x509.NewCertPool()
	for _, ic := range chain[1:] {
		inter.AddCert(ic)
	}
	_, verr := leaf.Verify(x509.VerifyOptions{DNSName: host, Intermediates: inter, CurrentTime: now})
	c.Problem = certProblem(verr)
	return c
}

func certProblem(err error) string {
	if err == nil {
		return ""
	}
	var inv x509.CertificateInvalidError
	var hn x509.HostnameError
	var ua x509.UnknownAuthorityError
	switch {
	case errors.As(err, &inv) && inv.Reason == x509.Expired:
		return "expired"
	case errors.As(err, &hn):
		return "hostname mismatch"
	case errors.As(err, &ua):
		return "untrusted certificate"
	default:
		return "invalid certificate"
	}
}

// CertState says how a stored certificate looks right now.
func CertState(c *store.Cert, now time.Time) string {
	switch {
	case c == nil:
		return CertNoHTTPS
	case c.NotAfter == nil:
		return CertProblem
	case c.Problem == "expired" || now.After(*c.NotAfter):
		return CertExpired
	case c.Problem != "":
		return CertProblem
	case c.NotAfter.Sub(now) < 7*24*time.Hour:
		return CertSoon
	case c.NotAfter.Sub(now) < 30*24*time.Hour:
		return CertWarn
	}
	return CertOK
}

// DaysLeft is the whole days until the certificate ends (negative once it has).
func DaysLeft(c *store.Cert, now time.Time) int {
	if c == nil || c.NotAfter == nil {
		return 0
	}
	d := c.NotAfter.Sub(now)
	days := int(d.Hours() / 24)
	if d < 0 && d > -24*time.Hour {
		return -1
	}
	return days
}

// RunCerts reads every environment's certificate now and then every CertEvery until ctx ends.
func (c *Checker) RunCerts(ctx context.Context) {
	t := time.NewTicker(CertEvery)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return
	case <-time.After(15 * time.Second):
	}
	for {
		c.certRound(ctx)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (c *Checker) certRound(ctx context.Context) {
	apps, err := c.St.ListApps(ctx)
	if err != nil {
		return
	}
	for _, a := range apps {
		for _, e := range a.Envs {
			var spec catalog.Env
			if json.Unmarshal(e.Spec, &spec) != nil {
				continue
			}
			u := CertURL(spec)
			if u == "" {
				continue
			}
			cert := ReadCert(ctx, u, time.Now())
			if err := c.St.SaveCert(ctx, e.ID, cert); err != nil {
				c.Log.Error("health: store certificate", "err", err)
			}
		}
	}
}
