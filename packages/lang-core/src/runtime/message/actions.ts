/**
 * Ported from react-lang 1.2.0 hooks/useOpenUIState.ts:320-430.
 */
import { ACTION_STEPS } from "../../parser/builtins";
import {
  BuiltinActionType,
  type ActionEvent,
  type ActionPlan,
  type ParseResult,
} from "../../parser/types";
import { evaluate, type EvaluationContext } from "../evaluator";
import type { QueryManager } from "../queryManager";
import type { Store } from "../store";

/** A v0.1 action config: `{ type?, params? }`. */
export interface ActionConfig {
  type?: string;
  params?: Record<string, any>;
}

/**
 * Trigger an action. Accepts either:
 * - ActionPlan (v0.5): runs steps sequentially (Run, Set, ToAssistant, OpenUrl, Reset, custom)
 * - Legacy action config (v0.1): { type?: string, params?: Record<string, any> }
 * - Nothing: fires ContinueConversation with the label
 */
export type TriggerAction = (
  userMessage: string,
  formName?: string,
  action?: ActionPlan | ActionConfig,
) => Promise<void>;

export interface TriggerActionDeps {
  /** A framed response still streaming: actions wait for the finished bundle. */
  bundleBlocked: boolean;
  queryManager: QueryManager;
  evaluationContext: EvaluationContext;
  store: Store;
  actions: Record<string, unknown> | undefined;
  getFormPayload(formName?: string): Record<string, unknown> | undefined;
  /** Read live on every call. */
  onAction(): ((event: ActionEvent) => void) | undefined;
  /** The current parse result, read live. */
  getParseResult(): ParseResult | null;
}

export function createTriggerAction({
  bundleBlocked,
  queryManager,
  evaluationContext,
  store,
  actions,
  getFormPayload,
  onAction,
  getParseResult,
}: TriggerActionDeps): TriggerAction {
  return async (userMessage, formName, action) => {
    if (bundleBlocked) return;
    const handler = onAction();

    // Legacy action config path (v0.1 compat) — { type?, params? }
    if (action && !("steps" in action)) {
      const formPayload = getFormPayload(formName);
      const actionType = action.type || BuiltinActionType.ContinueConversation;
      // Only a real call delivers a custom action; a legacy object cannot pose as one
      if (actions && Object.prototype.hasOwnProperty.call(actions, actionType)) return;
      const params = { ...(action.params || {}) };
      // v0.1 compat — url and context were top-level, not in params
      if ((action as any).url) params.url = (action as any).url;
      if ((action as any).context) params.context = (action as any).context;
      handler?.({
        type: actionType,
        params,
        humanFriendlyMessage: userMessage,
        formState: formPayload,
        formName,
      });
      return;
    }

    // ActionPlan path (v0.5) — sequential steps with halt-on-mutation-failure
    // Form state is read per step so an earlier @Set in the same plan is visible.
    const actionPlan = action as ActionPlan | undefined;
    if (actionPlan?.steps) {
      for (const step of actionPlan.steps) {
        switch (step.type) {
          case ACTION_STEPS.Run: {
            if (step.refType === "mutation") {
              const mn = getParseResult()?.mutationStatements?.find(
                (m) => m.statementId === step.statementId,
              );
              const evaluatedArgs = mn?.argsAST
                ? (evaluate(mn.argsAST, evaluationContext) as Record<string, unknown>)
                : {};
              const ok = await queryManager.fireMutation(step.statementId, evaluatedArgs);
              if (!ok) return; // halt on failure
            } else {
              queryManager.invalidate([step.statementId]);
            }
            break;
          }
          case ACTION_STEPS.ToAssistant:
            handler?.({
              type: BuiltinActionType.ContinueConversation,
              params: step.context !== undefined ? { context: step.context } : {},
              humanFriendlyMessage: step.message,
              formState: getFormPayload(formName),
              formName,
            });
            break;
          case ACTION_STEPS.OpenUrl:
            handler?.({
              type: BuiltinActionType.OpenUrl,
              params: { url: step.url },
              humanFriendlyMessage: "",
              formState: getFormPayload(formName),
              formName,
            });
            break;
          case "custom_action":
            handler?.({
              type: step.name,
              params: step.params,
              humanFriendlyMessage: "",
              formState: getFormPayload(formName),
              formName,
            });
            break;
          case ACTION_STEPS.Set: {
            if (!step.valueAST) {
              console.warn(`[openui] Set action for ${step.target} has no valueAST — skipping`);
              break;
            }
            const value = evaluate(step.valueAST, evaluationContext);
            store.set(step.target, value);
            break;
          }
          case ACTION_STEPS.Reset: {
            const decls = getParseResult()?.stateDeclarations ?? {};
            for (const target of step.targets) {
              store.set(target, decls[target] ?? null, { pristine: true });
            }
            break;
          }
        }
      }
      return;
    }

    // Default — ContinueConversation with label
    handler?.({
      type: BuiltinActionType.ContinueConversation,
      params: {},
      humanFriendlyMessage: userMessage,
      formState: getFormPayload(formName),
      formName,
    });
  };
}
