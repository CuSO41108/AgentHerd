// Permission requests from an agent: rules decide, or the owner gets an inbox item.

import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import type { PermissionRequest } from "@agentherd/acp-client";
import type { AgentProfile, Item } from "@agentherd/protocol";
import { isInside, mentionsGitPush, pushPlans, redact, taskPushPlan } from "@agentherd/rules";
import { turnPermits } from "./github-watch.ts";
import { type HerdContext, saveTask } from "./herd-context.ts";
import { decide, TASK_COPY_PUSH } from "./pipeline.ts";
import type { PublishResult } from "./workspace.ts";

function insideCopy(dir: string, root: string): boolean {
  if (isInside(dir, root)) return true;
  try {
    return isInside(realpathSync.native(dir), realpathSync.native(root));
  } catch {
    return false;
  }
}

export async function onPermission(
  ctx: HerdContext,
  sessionId: string,
  profile: AgentProfile,
  cwd: string,
  request: PermissionRequest,
): Promise<void> {
  const { opts, store, clock } = ctx;
  const following = ctx.following.get(sessionId);
  const workspace = following?.workspace;
  const command = request.toolCall.command;
  const pathContext = { cwd, home: opts.userHome };
  const root = workspace?.kind === "copy" ? workspace.root : undefined;
  const plans =
    command === undefined || root === undefined || request.toolCall.kind === "app"
      ? []
      : pushPlans(command, pathContext);
  const copyPush =
    root !== undefined &&
    request.toolCall.kind !== "app" &&
    command !== undefined &&
    (plans?.length
      ? plans.some((plan) => insideCopy(plan.dir ?? cwd, root))
      : insideCopy(cwd, root) && mentionsGitPush(command));
  const item: Item = {
    id: randomUUID(),
    sessionId,
    profileId: profile.id,
    cwd,
    kind: "permission",
    state: "open",
    createdAt: clock.now().toISOString(),
    toolCall: request.toolCall,
    title: request.toolCall.title,
    body: request.toolCall.command ?? request.toolCall.paths.join("\n"),
    risk: "medium",
  };
  const result = decide(item, {
    mode: ctx.mode(),
    rules: store.listRules(),
    home: opts.userHome,
    ...(opts.extraGuards === undefined ? {} : { extraGuards: opts.extraGuards }),
    ...turnPermits(ctx, sessionId),
    inTaskCopy: copyPush,
  });
  item.risk = result.decision.risk;
  store.insertItem(item);
  if (result.suggestion !== undefined) {
    const { action, reason, confidence } = result.suggestion;
    store.audit("item.suggestion", { itemId: item.id, action, reason, confidence });
  }

  const now = () => clock.now().toISOString();
  if (result.apply && !copyPush) {
    const action = result.decision.action;
    const answered = (action === "allow" || action === "deny") && request.respond({ kind: action });
    if (answered) {
      store.insertDecision(result.decision, {
        ...(result.ruleId === undefined ? {} : { ruleId: result.ruleId }),
        createdAt: now(),
      });
      store.updateItem(item.id, { state: "decided", decidedAt: now() });
      store.audit("item.decided", { itemId: item.id, source: "rule", action });
      // Requests approved only because they are not a mass delete are in the audit log; the
      // report lists decisions made by the owner's rules.
      const f = result.ruleId === undefined ? undefined : ctx.following.get(sessionId);
      if (f !== undefined) {
        f.task.automaticDecisions.push(
          ctx.texts.byRule(action === "allow", result.ruleId, item.body || item.title),
        );
      }
    } else {
      store.updateItem(item.id, { state: "expired", decidedAt: now() });
    }
    return;
  }

  ctx.registry.set(sessionId, "waiting-approval");
  const respond = (answer: "allow" | "deny") => {
    const ok = request.respond({ kind: answer });
    if (ok) ctx.registry.set(sessionId, "working");
    return ok;
  };
  await ctx.inbox.add(
    item,
    {
      answer: (answer) => {
        if (!copyPush || following === undefined || workspace === undefined) return respond(answer);
        if (answer !== "allow" || request.answered) return respond("deny");
        return (async () => {
          const taskId = following.task.id;
          let published: PublishResult = { kind: "held", reason: "unsupported-form" };
          let target: { remote: string; branch: string } | undefined;
          try {
            const plan =
              command !== undefined && result.decision.reason.endsWith(TASK_COPY_PUSH)
                ? taskPushPlan(command, pathContext)
                : undefined;
            if (plan?.dir != null) {
              target = await ctx.workspaces.publishTarget(
                workspace,
                plan.dir,
                plan.remote,
                plan.branches[0],
              );
              if (target !== undefined && !request.answered) {
                published = await ctx.workspaces.publish(workspace, {
                  ...target,
                  taskId,
                  taskTitle: redact(following.task.title, opts.secrets),
                });
              }
            }
          } catch {
            published = { kind: "failed", message: "git" };
          }
          const answered = respond("deny");
          if (published.kind === "pushed") {
            saveTask(ctx, following);
            store.audit("publish.pushed", {
              taskId,
              ...target,
              commit: published.commit,
              paths: published.files,
            });
            return {
              answered: true,
              final: redact(
                ctx.texts.taskPublished(published.remote, published.branch, published.files.length),
                opts.secrets,
              ),
            };
          }
          if (published.kind === "held") {
            store.audit("publish.held", {
              taskId,
              ...target,
              reason: published.reason,
              paths: published.paths,
            });
            return {
              answered,
              final: redact(
                ctx.texts.taskPublishHeld(published.reason, published.paths),
                opts.secrets,
              ),
            };
          }
          store.audit("publish.failed", { taskId, ...target, reason: published.message });
          return { answered, final: ctx.texts.taskPublishFailed(published.message) };
        })();
      },
    },
    result.decision.reason,
    following?.task.title,
  );
}
