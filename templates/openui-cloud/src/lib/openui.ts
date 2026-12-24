import { OpenUIApiError, OpenUIClient } from "@openuidev/server";

export const appId = process.env.APP_ID?.trim() || undefined;

/** Reads THESYS_API_KEY. APP_ID keeps this app's threads apart from other apps on the same key. */
export const openui = new OpenUIClient({ appId });

/** Whether the thread belongs to this server-verified user and this app. */
export async function ownsThread(
  threadId: string,
  userId: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!userId.trim()) return false;
  try {
    const conversation = await openui.conversations.get(threadId, { signal });
    const conversationAppId =
      typeof conversation.appId === "string" ? conversation.appId.trim() || undefined : undefined;
    return conversation.userId === userId && conversationAppId === appId;
  } catch (error) {
    if (error instanceof OpenUIApiError && error.status === 404) return false;
    throw error;
  }
}
