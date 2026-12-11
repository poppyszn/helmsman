// Package errmon counts error lines in container logs. Every minute it reads what an environment logged since
// the last look (through the agent, which applies its own allow list), counts errors and warnings per hour and
// groups repeated errors by a masked message. Only counts and masked messages are stored, never raw lines, and
// notifications carry counts only.
package errmon

import (
	"encoding/json"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Level of a log line.
const (
	LevelError = "error"
	LevelWarn  = "warn"
)

var (
	jsonLevel   = regexp.MustCompile(`(?i)"(?:level|severity|lvl|log\.level)"\s*:\s*"([a-z]+)"`)
	logfmtLevel = regexp.MustCompile(`(?i)\b(?:level|lvl|severity)=("?)([a-z]+)`)
	nginxLevel  = regexp.MustCompile(`\[(error|crit|alert|emerg|warn)\]`)
	upperError  = regexp.MustCompile(`\b(ERROR|FATAL|PANIC|CRITICAL|SEVERE|EXCEPTION)\b`)
	upperWarn   = regexp.MustCompile(`\b(WARN|WARNING)\b`)
	goPanic     = regexp.MustCompile(`(?:^|\s)(panic:|fatal error:|Traceback \(most recent call last\)|Unhandled(?:Promise)?Rejection|Exception in thread|Uncaught \w*Error)`)
	namedError  = regexp.MustCompile(`^\s*[A-Za-z_.]*(?:Error|Exception):\s`)
	access5xx   = regexp.MustCompile(`"(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\S+)[^"]*"\s+(5\d\d)\s`)
	ansi        = regexp.MustCompile(`\x1b\[[0-9;]*[A-Za-z]`)
)

func levelWord(w string) string {
	switch strings.ToLower(w) {
	case "error", "err", "fatal", "panic", "critical", "crit", "severe", "alert", "emerg", "dpanic":
		return LevelError
	case "warn", "warning":
		return LevelWarn
	}
	return ""
}

// Classify says whether a line is an error, a warning or neither. A level the line declares itself (JSON or
// key=value) decides; otherwise the usual markers do: uppercase ERROR or WARN, panics and stack traces,
// nginx error lines, and 5xx answers in an access log.
func Classify(text string) string {
	if m := jsonLevel.FindStringSubmatch(text); m != nil {
		return levelWord(m[1])
	}
	if m := logfmtLevel.FindStringSubmatch(text); m != nil {
		return levelWord(m[2])
	}
	if m := nginxLevel.FindStringSubmatch(text); m != nil {
		return levelWord(m[1])
	}
	if access5xx.MatchString(text) || goPanic.MatchString(text) || namedError.MatchString(text) || upperError.MatchString(text) {
		return LevelError
	}
	if upperWarn.MatchString(text) {
		return LevelWarn
	}
	return ""
}

var (
	leadTime  = regexp.MustCompile(`^\s*\[?\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?(?:Z|[+-]\d\d:?\d\d)?\]?\s*`)
	leadLevel = regexp.MustCompile(`^\s*\[?(?i:error|err|fatal|panic|critical|warn|warning|e|w)\]?[:\s]+`)
	uuid      = regexp.MustCompile(`(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`)
	email     = regexp.MustCompile(`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`)
	ipv4      = regexp.MustCompile(`\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b`)
	secretKV  = regexp.MustCompile(`(?i)\b(password|passwd|pwd|token|secret|api[_-]?key|apikey|authorization|bearer|cookie|session)\b["']?\s*[:=]?\s*("[^"]*"|'[^']*'|\S+)`)
	hexLong   = regexp.MustCompile(`\b(?:0x)?[0-9a-fA-F]{8,}\b`)
	tokenLong = regexp.MustCompile(`[A-Za-z0-9_\-+/=]{24,}`)
	number    = regexp.MustCompile(`\d+`)
	spaces    = regexp.MustCompile(`\s+`)
	pathQuery = regexp.MustCompile(`\?\S*`)
)

const maxFingerprint = 200

// messageOf pulls the human part out of a structured line.
func messageOf(text string) string {
	t := strings.TrimSpace(text)
	if !strings.HasPrefix(t, "{") {
		return text
	}
	var m map[string]any
	if json.Unmarshal([]byte(t), &m) != nil {
		return text
	}
	var parts []string
	for _, k := range []string{"msg", "message", "error", "err", "exception", "reason"} {
		if v, ok := m[k].(string); ok && v != "" {
			parts = append(parts, v)
		}
	}
	if len(parts) == 0 {
		return text
	}
	return strings.Join(parts, ": ")
}

// Fingerprint turns a line into a short masked message that groups repeats of the same error: timestamps,
// numbers, ids, addresses, e-mail addresses and anything that looks like a token or a credential are replaced.
// The result is meant to be stored and shown; the line itself never is.
func Fingerprint(text string) string {
	if m := access5xx.FindStringSubmatch(text); m != nil {
		path := pathQuery.ReplaceAllString(m[2], "")
		return clip("HTTP "+m[3]+" "+m[1]+" "+mask(path), maxFingerprint)
	}
	t := ansi.ReplaceAllString(messageOf(text), "")
	t = leadTime.ReplaceAllString(t, "")
	t = leadLevel.ReplaceAllString(t, "")
	return clip(mask(t), maxFingerprint)
}

func mask(t string) string {
	t = secretKV.ReplaceAllString(t, "$1=<redacted>")
	t = uuid.ReplaceAllString(t, "<id>")
	t = email.ReplaceAllString(t, "<email>")
	t = ipv4.ReplaceAllString(t, "<ip>")
	t = hexLong.ReplaceAllString(t, "<hex>")
	t = tokenLong.ReplaceAllString(t, "<token>")
	t = number.ReplaceAllString(t, "<n>")
	return strings.TrimSpace(spaces.ReplaceAllString(t, " "))
}

func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)
	return string(r[:n]) + "..."
}
