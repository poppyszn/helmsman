package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const labelJob = "helmsman.job"

// JobOutcome is how a job container ended.
type JobOutcome struct {
	ExitCode  int
	Output    string
	Truncated bool
	TimedOut  bool
}

func (d *Docker) send(ctx context.Context, method, path string, q url.Values, body any) (*http.Response, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		rd = bytes.NewReader(b)
	}
	u := "http://docker" + path
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, u, rd)
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := d.hc.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, fmt.Errorf("%w: %v", ErrDockerDown, err)
	}
	return resp, nil
}

func (d *Docker) expect(resp *http.Response, what string, ok ...int) error {
	defer resp.Body.Close()
	for _, c := range ok {
		if resp.StatusCode == c {
			return nil
		}
	}
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
	return fmt.Errorf("%s: %d %s", what, resp.StatusCode, strings.TrimSpace(string(b)))
}

// RunJob runs the job once in a throwaway container made from the running service: same image, environment,
// working directory, user, network and mounts, with the job's own command. The container is removed at the end.
// Only configured jobs reach this function; the caller has already matched them against the allowlist.
func (d *Docker) RunJob(ctx context.Context, svc inspect, job Job, extraEnv []string, name string, maxOutput int) (JobOutcome, error) {
	var out JobOutcome
	cfg := map[string]any{
		"Image":      svc.Image,
		"Env":        append(append([]string{}, svc.Config.Env...), extraEnv...),
		"WorkingDir": svc.Config.WorkingDir,
		"User":       svc.Config.User,
		"Cmd":        job.Command,
		"Labels":     map[string]string{labelJob: job.Name},
		"HostConfig": map[string]any{
			"NetworkMode": svc.HostConfig.NetworkMode,
			"Binds":       svc.HostConfig.Binds,
			"Mounts":      svc.HostConfig.Mounts,
			"ExtraHosts":  svc.HostConfig.ExtraHosts,
		},
	}
	if len(job.Entrypoint) > 0 {
		cfg["Entrypoint"] = job.Entrypoint
	} else {
		cfg["Entrypoint"] = svc.Config.Entrypoint
	}
	if svc.Image == "" {
		return out, fmt.Errorf("the service container has no image id")
	}

	cctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	resp, err := d.send(cctx, http.MethodPost, "/containers/create", url.Values{"name": {name}}, cfg)
	if err != nil {
		cancel()
		return out, err
	}
	var created struct {
		ID string `json:"Id"`
	}
	if resp.StatusCode == http.StatusCreated {
		_ = json.NewDecoder(resp.Body).Decode(&created)
		resp.Body.Close()
	} else if err := d.expect(resp, "create job container", http.StatusCreated); err != nil {
		cancel()
		return out, err
	}
	cancel()
	id := created.ID
	// Remove even when the caller's context ended (a shutdown must not leave job containers behind).
	defer func() {
		rctx, rcancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer rcancel()
		if r, err := d.send(rctx, http.MethodDelete, "/containers/"+url.PathEscape(id), url.Values{"force": {"1"}, "v": {"1"}}, nil); err == nil {
			r.Body.Close()
		}
	}()

	sctx, scancel := context.WithTimeout(ctx, 30*time.Second)
	resp, err = d.send(sctx, http.MethodPost, "/containers/"+url.PathEscape(id)+"/start", nil, nil)
	if err == nil {
		err = d.expect(resp, "start job container", http.StatusNoContent)
	}
	scancel()
	if err != nil {
		return out, err
	}

	wctx, wcancel := context.WithTimeout(ctx, job.Timeout)
	defer wcancel()
	resp, err = d.send(wctx, http.MethodPost, "/containers/"+url.PathEscape(id)+"/wait", url.Values{"condition": {"not-running"}}, nil)
	switch {
	case err != nil && wctx.Err() != nil && ctx.Err() == nil:
		out.TimedOut = true
		kctx, kcancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		if r, kerr := d.send(kctx, http.MethodPost, "/containers/"+url.PathEscape(id)+"/kill", nil, nil); kerr == nil {
			r.Body.Close()
		}
		kcancel()
		out.ExitCode = -1
	case err != nil:
		return out, err
	default:
		var w struct{ StatusCode int }
		if resp.StatusCode != http.StatusOK {
			return out, d.expect(resp, "wait for job container", http.StatusOK)
		}
		_ = json.NewDecoder(resp.Body).Decode(&w)
		resp.Body.Close()
		out.ExitCode = w.StatusCode
	}

	// Read the output after the job ended, keeping the newest bytes within the cap.
	var buf strings.Builder
	lctx, lcancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	defer lcancel()
	_ = d.Logs(lctx, id, false, LogOptions{Tail: 100000}, 16384, func(l RawLine) {
		buf.WriteString(l.Text)
		buf.WriteByte('\n')
	})
	s := buf.String()
	if len(s) > maxOutput {
		s = s[len(s)-maxOutput:]
		if i := strings.IndexByte(s, '\n'); i >= 0 && i < len(s)-1 {
			s = s[i+1:]
		}
		out.Truncated = true
	}
	out.Output = s
	return out, nil
}
