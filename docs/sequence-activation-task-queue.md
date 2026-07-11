# Sequence Activation, Task Queue, Approvals, and Integration Staging

Revenue Atlas AI now moves beyond campaign preview. A disposition can create an active campaign enrollment, a due task, and an approval workflow before anything is considered live.

## What this adds

### Active sequence enrollment

When an agent logs a disposition, the system now creates a sequence enrollment for the selected lead.

Each sequence stores:

- Sequence ID.
- Lead ID and lead name.
- Playbook ID and playbook name.
- Triggering disposition.
- Current step index.
- Next due date.
- Current channel.
- Status.
- Approval status.
- Required approvals.
- Completion history.

### Task queue

Every sequence creates a task for the current step.

Tasks store:

- Task ID.
- Lead ID and lead name.
- Sequence ID.
- Playbook ID.
- Channel.
- Task title/action.
- Due date.
- Status.
- Approval status.
- Owner.
- Created/completed timestamps.

### Sequence approval by role

Before a sequence can become active, it requires three approvals:

1. Licensed agent review.
2. Manager/upline approval.
3. Compliance reviewer approval.

Once all roles approve, the sequence status moves from `Needs approval` to `Active`, and pending tasks move from `Pending approval` to `Due`.

### Task completion

The workflow can complete a task and create the next step task from the playbook. When no next step exists, the sequence becomes `Completed`.

### Integration staging

The product now includes safe import/export staging for:

- Google Sheets.
- GoHighLevel.

Live SMS is intentionally blocked until opt-out, DNC, quiet hours, consent records, and approval controls are production-ready.

## API endpoints

```txt
GET /api/workflows
GET /api/tasks
POST /api/sequences/:id/approve
POST /api/tasks/:id/complete
GET /api/integrations
POST /api/integrations/google-sheets/export
POST /api/integrations/gohighlevel/export
```

## Product rule

Do not activate live outbound sending until:

- Consent/source records are verified.
- DNC/opt-out suppression exists.
- Quiet hours are enforced.
- State/agency rules are configured.
- Agent, manager, and compliance approval are logged.
- Audit export is available for leadership.

## Sales positioning

Revenue Atlas does not just score leads. It tells agents what to do after every call, creates the task, requires approval, and gives owners proof that leads are being worked.
