package actions

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/poppyszn/helmsman/internal/agenthub"
	"github.com/poppyszn/helmsman/internal/store"
	"github.com/poppyszn/helmsman/pkg/protocol"
)

// AgentJobs runs a configured job on a host and waits for its end. The agenthub Hub implements it.
type AgentJobs interface {
	RunJob(ctx context.Context, agentID string, req protocol.JobRequest, wait time.Duration) (protocol.JobResult, error)
}

// agentJobWait is how long the server waits for a job to end. Agents stop a job at its own timeout (at most
// one hour), so this covers that plus the time to read the output.
const agentJobWait = 65 * time.Minute

// dispatchAgent sends the job to the agent and tracks it in the background. The one process that holds the
// run in agentRuns finishes it; after a server restart the poller marks a run it no longer holds as unknown.
func (s *Service) dispatchAgent(ctx context.Context, run store.ActionRun, t Target) {
	if t.Env.Agent == "" || s.Jobs == nil {
		_ = s.Store.Fail(ctx, run.ID, "this environment has no agent to run the job")
		s.emit(ctx, "failed", run.ID)
		return
	}
	s.mu.Lock()
	s.agentRuns[run.ID] = struct{}{}
	s.mu.Unlock()
	now := s.now()
	_ = s.Store.MarkDispatched(ctx, run.ID, "", "", now, now.Add(30*time.Second))
	_ = s.Store.SetProgress(ctx, run.ID, store.Progress{Status: "in_progress", NextPoll: now.Add(30 * time.Second)})
	s.auditSystem(ctx, "action.run.dispatched", run, "ok", map[string]any{"runner": "agent", "agent": t.Env.Agent, "command": run.Action})
	s.emit(ctx, "started", run.ID)

	req := protocol.JobRequest{
		Job:         run.Action,
		Selector:    protocol.Selector{ComposeProject: t.Spec.Container.ComposeProject, Service: t.Spec.Container.Service},
		Environment: envInput(t),
		RunID:       run.ID,
		RequestedBy: run.RequestedByLogin,
	}
	go s.waitAgentJob(context.WithoutCancel(ctx), run, t.Env.Agent, req)
}

func (s *Service) waitAgentJob(ctx context.Context, run store.ActionRun, agentID string, req protocol.JobRequest) {
	defer func() {
		s.mu.Lock()
		delete(s.agentRuns, run.ID)
		s.mu.Unlock()
	}()
	res, err := s.Jobs.RunJob(ctx, agentID, req, agentJobWait)
	p := store.Progress{Finished: true, NextPoll: s.now().Add(time.Hour)}
	var output string
	truncated := false
	switch {
	case err != nil:
		p.Status = "failed"
		msg := "The job could not be run on the host: " + err.Error()
		if errors.Is(err, agenthub.ErrOffline) {
			msg = "The agent is offline, so the job was not started or its end was not seen. Check the host before running it again."
		}
		p.Error = &msg
	case res.Status == protocol.ResultOK:
		p.Status = "succeeded"
		c := "success"
		p.Conclusion = &c
		output, truncated = res.Output, res.Truncated
	default:
		p.Status = "failed"
		c := "failure"
		p.Conclusion = &c
		msg := res.Message
		if msg == "" {
			msg = "The job failed."
		}
		p.Error = &msg
		output, truncated = res.Output, res.Truncated
	}
	if output != "" {
		output = strings.ToValidUTF8(output, "")
		if err := s.Store.SaveLogs(ctx, run.ID, []store.RunLog{{JobID: 1, JobName: run.Action, Content: output, Truncated: truncated}}); err != nil {
			s.Log.Error("save job output", "run", run.ID, "err", err)
		}
	}
	if err := s.Store.SetProgress(ctx, run.ID, p); err != nil {
		s.Log.Error("finish agent run", "run", run.ID, "err", err)
	}
	d := map[string]any{"status": p.Status, "runner": "agent"}
	if res.ExitCode != nil {
		d["exit_code"] = *res.ExitCode
	}
	if res.DurationMS > 0 {
		d["duration_ms"] = res.DurationMS
	}
	result := "ok"
	if p.Status != "succeeded" {
		result = p.Status
		if p.Error != nil {
			d["error"] = *p.Error
		}
	}
	s.auditSystem(ctx, "action.run.completed", run, result, d)
	if p.Status == "succeeded" {
		s.emit(ctx, "succeeded", run.ID)
	} else {
		s.emit(ctx, "failed", run.ID)
	}
}

// advanceAgent is the poller's view of an agent run. This process finishes the runs it holds; a run it does
// not hold (the server restarted while the job ran) cannot be followed any more.
func (s *Service) advanceAgent(ctx context.Context, r store.ActionRun) {
	s.mu.Lock()
	_, mine := s.agentRuns[r.ID]
	s.mu.Unlock()
	if mine {
		_ = s.Store.SetNextPoll(ctx, r.ID, s.now().Add(30*time.Second))
		return
	}
	msg := "The server restarted while the job ran, so its result was not seen. Check the host or the app's logs before running it again."
	_ = s.Store.SetProgress(ctx, r.ID, store.Progress{Status: "unknown", Error: &msg, Finished: true, NextPoll: s.now().Add(time.Hour)})
	s.auditSystem(ctx, "action.run.completed", r, "unknown", map[string]any{"reason": "server restarted during an agent job", "runner": "agent"})
}
