import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

process.env.LUMORA_MONGO_URI = "mongodb://localhost:27017/lumora-test";
process.env.LUMORA_JWT_ACCESS_SECRET = "a".repeat(32);
process.env.LUMORA_JWT_REFRESH_SECRET = "b".repeat(32);

const { createOrGet } = await import("../src/modules/chat/service.js");
const { User } = await import("../src/modules/users/model.js");
const { Allocation } = await import("../src/modules/allocations/model.js");
const { Conversation } = await import("../src/modules/chat/model.js");
const { roles } = await import("@lumora/shared-types");
const { announceConversation, getIO, initSocket } = await import("../src/sockets/index.js");

const student = "000000000000000000000001";
const mentor = "000000000000000000000002";
const otherMentor = "000000000000000000000003";
const admin = "000000000000000000000004";

test("group creation checks relationships between every pair", async (t) => {
  const users: Record<string, string> = {
    [student]: "student", [mentor]: "mentor", [otherMentor]: "mentor",
  };
  t.mock.method(User, "findById", ((id: string) => ({
    select: () => ({ lean: async () => ({ role: users[id] }) }),
  })) as never);
  t.mock.method(Allocation, "exists", (async () => ({ _id: "allocation" })) as never);
  const findConversation = t.mock.method(Conversation, "findOne", (() => null) as never);

  await assert.rejects(
    createOrGet(student, "student", [mentor, otherMentor]),
    /participants must have an active Lumora relationship/,
  );
  assert.equal(findConversation.mock.callCount(), 0);
});

test("creation reuses the exact participant set and preserves a group title", async (t) => {
  const users: Record<string, string> = {
    [student]: "student", [mentor]: "mentor", [admin]: "admin",
  };
  t.mock.method(User, "findById", ((id: string) => ({
    select: () => ({ lean: async () => ({ role: users[id] }) }),
  })) as never);
  t.mock.method(Allocation, "exists", (async () => ({ _id: "allocation" })) as never);
  const existing = { _id: "existing", title: "Original" };
  const findConversation = t.mock.method(Conversation, "findOne", (async () => existing) as never);
  const createConversation = t.mock.method(Conversation, "create", (() => {
    throw new Error("should reuse the existing conversation");
  }) as never);

  assert.equal(await createOrGet(student, "student", [mentor, admin, mentor], "New"), existing);
  const query = findConversation.mock.calls[0].arguments[0] as {
    type: string; participants: { $all: unknown[]; $size: number };
  };
  assert.equal(query.type, "group");
  assert.equal(query.participants.$size, 3);
  assert.deepEqual(query.participants.$all.map(String), [student, mentor, admin]);
  assert.equal(createConversation.mock.callCount(), 0);
});

test("new groups and one-to-one chats use their distinct types", async (t) => {
  const users: Record<string, string> = {
    [student]: "student", [mentor]: "mentor", [admin]: "admin",
  };
  t.mock.method(User, "findById", ((id: string) => ({
    select: () => ({ lean: async () => ({ role: users[id] }) }),
  })) as never);
  t.mock.method(Allocation, "exists", (async () => ({ _id: "allocation" })) as never);
  t.mock.method(Conversation, "findOne", (async () => null) as never);
  const createConversation = t.mock.method(Conversation, "create", (async (data: unknown) => data) as never);

  await createOrGet(student, "student", [mentor], undefined);
  await createOrGet(student, "student", [mentor, admin], "Project team");
  assert.equal((createConversation.mock.calls[0].arguments[0] as { type: string }).type, "oneToOne");
  const group = createConversation.mock.calls[1].arguments[0] as { type: string; title: string };
  assert.equal(group.type, "group");
  assert.equal(group.title, "Project team");
});

test("participant count is limited before database access", async () => {
  await assert.rejects(createOrGet(student, "student", []), /between 2 and 10/);
  await assert.rejects(
    createOrGet(student, "student", Array.from({ length: 10 }, (_, index) =>
      (index + 2).toString(16).padStart(24, "0"))),
    /between 2 and 10/,
  );
});

test("announcing a conversation joins and notifies only participant user rooms", (t) => {
  const server = createServer();
  initSocket(server);
  const io = getIO()!;
  const joined: string[] = [];
  const notified: string[] = [];
  for (const role of roles) {
    t.mock.method(io.of(`/lumora/${role}`), "in", ((room: string) => ({
      socketsJoin: (conversationRoom: string) => joined.push(`${role}:${room}:${conversationRoom}`),
      emit: (event: string, payload: { conversationId: string }) =>
        notified.push(`${role}:${room}:${event}:${payload.conversationId}`),
    })) as never);
  }
  announceConversation("conversation-id", [student, mentor]);
  assert.deepEqual(joined, roles.flatMap((role) => [student, mentor].map((id) =>
    `${role}:user:${id}:conversation:conversation-id`)));
  assert.deepEqual(notified, roles.flatMap((role) => [student, mentor].map((id) =>
    `${role}:user:${id}:conversation:new:conversation-id`)));
  io.close();
});
