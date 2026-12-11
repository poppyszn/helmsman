package errmon

import (
	"strings"
	"testing"
	"time"

	"github.com/poppyszn/helmsman/pkg/protocol"
)

func TestClassify(t *testing.T) {
	cases := []struct{ line, want string }{
		{`{"level":"error","msg":"db down"}`, LevelError},
		{`{"level":"info","msg":"error budget fine"}`, ""},
		{`{"level":"warn","msg":"slow"}`, LevelWarn},
		{`time=2026-01-01T10:00:00Z level=ERROR msg="boom"`, LevelError},
		{`time=2026-01-01T10:00:00Z level=info msg="all good, no ERROR"`, ""},
		{`2026/01/01 10:00:00 [error] 12#12: *1 connect() failed`, LevelError},
		{`2026/01/01 10:00:00 [warn] 12#12: low on workers`, LevelWarn},
		{`10.0.0.1 - - [01/Jan/2026:10:00:00 +0000] "GET /api/x?y=1 HTTP/1.1" 502 150 "-" "curl"`, LevelError},
		{`10.0.0.1 - - [01/Jan/2026:10:00:00 +0000] "GET /api/x HTTP/1.1" 200 150 "-" "curl"`, ""},
		{`panic: runtime error: index out of range`, LevelError},
		{`Traceback (most recent call last):`, LevelError},
		{`TypeError: cannot read properties of undefined`, LevelError},
		{`ERROR failed to connect`, LevelError},
		{`WARNING cache miss rate high`, LevelWarn},
		{`user typed the word error in a search`, ""},
		{`started server on :8080`, ""},
	}
	for _, c := range cases {
		if got := Classify(c.line); got != c.want {
			t.Errorf("Classify(%q) = %q, want %q", c.line, got, c.want)
		}
	}
}

func TestFingerprintGroupsRepeatsAndMasksSecrets(t *testing.T) {
	a := Fingerprint(`2026-01-02T10:00:00Z ERROR user 4821 not found (request 3f2b8c1e-aaaa-bbbb-cccc-1234567890ab)`)
	b := Fingerprint(`2026-01-02T10:05:09Z ERROR user 77 not found (request 9d9d9d9d-aaaa-bbbb-cccc-1234567890ab)`)
	if a != b {
		t.Fatalf("repeats must share a fingerprint:\n%q\n%q", a, b)
	}
	if want := "user <n> not found (request <id>)"; a != want {
		t.Fatalf("got %q, want %q", a, want)
	}
	for _, line := range []string{
		`ERROR login failed password=hunter2 for bob@example.com from 10.1.2.3`,
		`ERROR bad header Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdef`,
		`{"level":"error","msg":"auth failed","token":"abcdefghijklmnopqrstuvwxyz0123"}`,
	} {
		f := Fingerprint(line)
		for _, leak := range []string{"hunter2", "bob@example.com", "10.1.2.3", "eyJhbGci", "abcdefghijklmnopqrstuvwxyz"} {
			if strings.Contains(f, leak) {
				t.Errorf("fingerprint of %q leaks %q: %q", line, leak, f)
			}
		}
	}
	if got := Fingerprint(`1.2.3.4 - - [x] "GET /orders/991?token=abc HTTP/1.1" 500 12`); got != "HTTP 500 GET /orders/<n>" {
		t.Errorf("access fingerprint: %q", got)
	}
	if n := len([]rune(Fingerprint(strings.Repeat("word ", 200)))); n > 210 {
		t.Errorf("fingerprint too long: %d", n)
	}
}

func TestTallyCountsOnlyNewLinesAndSkipsMarkers(t *testing.T) {
	base := time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)
	lines := []protocol.LogLine{
		{TS: base.Add(-time.Minute), Text: "ERROR old"},
		{TS: base.Add(time.Second), Text: "ERROR user 1 not found"},
		{TS: base.Add(2 * time.Second), Text: "ERROR user 2 not found"},
		{TS: base.Add(3 * time.Second), Text: "WARN slow"},
		{TS: base.Add(4 * time.Second), Text: "ERROR from agent", Marker: true},
		{TS: base.Add(5 * time.Second), Text: "all fine"},
	}
	c, newest := Tally(lines, base)
	if c.Errors != 2 || c.Warnings != 1 {
		t.Fatalf("counts: %+v", c)
	}
	if g := c.Groups["user <n> not found"]; g == nil || g.N != 2 {
		t.Fatalf("groups: %+v", c.Groups)
	}
	if !newest.Equal(base.Add(5 * time.Second)) {
		t.Fatalf("newest: %v", newest)
	}
	// Reading again from the mark counts nothing twice.
	if c2, _ := Tally(lines, newest); c2.Errors != 0 || c2.Warnings != 0 {
		t.Fatalf("second look: %+v", c2)
	}
}
