import Dexie, { type Table } from "dexie";

export interface MessageDraft {
  conversationId: string;
  text: string;
  updatedAt: number;
}

export interface PendingUploadMeta {
  id: string;
  sessionId: string;
  mediaKind: "voice" | "video" | "photo";
  fileName: string;
  sizeBytes: number;
  status: "queued" | "uploading" | "failed";
  createdAt: number;
}

export interface LocalPreference {
  key: string;
  value: string;
}

class NestDoorDB extends Dexie {
  drafts!: Table<MessageDraft, string>;
  pendingUploads!: Table<PendingUploadMeta, string>;
  preferences!: Table<LocalPreference, string>;

  constructor() {
    super("nestdoor_local");
    this.version(1).stores({
      drafts: "conversationId, updatedAt",
      pendingUploads: "id, sessionId, status",
      preferences: "key",
    });
  }
}

export const localDb = new NestDoorDB();

export async function clearPrivateLocalCache(): Promise<void> {
  await Promise.all([localDb.drafts.clear(), localDb.pendingUploads.clear()]);
}
