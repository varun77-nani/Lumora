import { Types } from "mongoose";
import { Allocation } from "../allocations/model.js";
import { Application } from "../applications/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Internship } from "../internships/model.js";
import { User } from "../users/model.js";
import { approvedRolesFor } from "../users/roles.js";
import type { Role } from "@lumora/shared-types";
import { Conversation } from "./model.js";
import { AppError } from "../../utils/AppError.js";
import { privateDownloadUrl, uploadPrivateAsset, deletePrivateAsset } from "../../integrations/storage.js";
import { assertPdfOrDocx, MAX_PRIVATE_FILE_BYTES, sanitizeFileName } from "../../utils/privateFileValidation.js";

async function usersMayCommunicate(
  firstId: string,
  secondId: string,
  currentUserId: string,
  currentUserRole: string,
): Promise<boolean> {
  const [first, second] = await Promise.all([
    User.findById(firstId).select("role roles").lean(),
    User.findById(secondId).select("role roles").lean(),
  ]);
  if (!first || !second) return false;

  const firstRoles = firstId === currentUserId ? [currentUserRole] : approvedRolesFor(first);
  const secondRoles = secondId === currentUserId ? [currentUserRole] : approvedRolesFor(second);
  if (firstRoles.includes("admin") || secondRoles.includes("admin")) return true;

  for (const [studentId, studentRoles, otherId, otherRoles] of [
    [firstId, firstRoles, secondId, secondRoles],
    [secondId, secondRoles, firstId, firstRoles],
  ] as const) {
    if (studentRoles.includes("student") && otherRoles.includes("mentor")) {
      if (await Allocation.exists({ studentId, mentorId: otherId, status: "active" })) return true;
    }
  }

  for (const [studentId, studentRoles, companyUserId, companyRoles] of [
    [firstId, firstRoles, secondId, secondRoles],
    [secondId, secondRoles, firstId, firstRoles],
  ] as const) {
    if (studentRoles.includes("student") && companyRoles.includes("company")) {
      const company = await CompanyProfile.findOne({ userId: companyUserId }).select("_id").lean();
      if (!company) continue;
      const allocation = await Allocation.exists({
        studentId,
        companyId: company._id,
        status: "active",
      });
      if (allocation) return true;
      const internships = await Internship.find({ companyId: company._id }).select("_id").lean();
      if (await Application.exists({
        studentId,
        internshipId: { $in: internships.map((internship) => internship._id) },
      })) return true;
    }
  }

  for (const [mentorId, mentorRoles, companyUserId, companyRoles] of [
    [firstId, firstRoles, secondId, secondRoles],
    [secondId, secondRoles, firstId, firstRoles],
  ] as const) {
    if (mentorRoles.includes("mentor") && companyRoles.includes("company")) {
      const company = await CompanyProfile.findOne({ userId: companyUserId }).select("_id").lean();
      if (company && await Allocation.exists({
        mentorId,
        companyId: company._id,
        status: "active",
      })) return true;
    }
  }
  return false;
}

async function ensureParticipants(conversationId: string, userId: string, includeStorageIds = false) {
  const query = Conversation.findById(conversationId);
  if (includeStorageIds) query.select("+messages.attachments.storagePublicId");
  const conversation = await query;
  if (!conversation) throw new AppError(404, "Conversation not found");
  if (!conversation.participants.some((participant) => String(participant) === userId)) {
    throw new AppError(403, "You are not a participant in this conversation");
  }
  return conversation;
}

async function deletePrunedAttachments(
  messages: Array<{ attachments: Array<{ storagePublicId?: string }> }>,
): Promise<void> {
  const publicIds = messages.flatMap((message) =>
    message.attachments.map((attachment) => attachment.storagePublicId).filter(
      (publicId): publicId is string => Boolean(publicId),
    ),
  );
  await Promise.all(publicIds.map(async (publicId) => {
    try {
      await deletePrivateAsset(publicId);
    } catch (error) {
      console.error("Could not remove expired chat attachment", error);
    }
  }));
}

export async function createOrGet(
  currentUserId: string,
  currentUserRole: string,
  participantIds: string[],
  title?: string,
) {
  const allIds = [...new Set([currentUserId, ...participantIds])];
  if (allIds.length < 2 || allIds.length > 10) {
    throw new AppError(422, "A conversation must have between 2 and 10 participants");
  }
  if (!allIds.every((id) => Types.ObjectId.isValid(id))) {
    throw new AppError(422, "Invalid conversation participant");
  }

  for (let firstIndex = 0; firstIndex < allIds.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < allIds.length; secondIndex += 1) {
      if (!(await usersMayCommunicate(
        allIds[firstIndex],
        allIds[secondIndex],
        currentUserId,
        currentUserRole,
      ))) {
        throw new AppError(403, "Conversation participants must have an active Lumora relationship");
      }
    }
  }

  const objectIds = allIds.map((id) => new Types.ObjectId(id));
  const type = objectIds.length > 2 ? "group" : "oneToOne";
  const existing = await Conversation.findOne({
    type,
    participants: { $all: objectIds, $size: objectIds.length },
  });
  if (existing) return existing;
  return Conversation.create({ participants: objectIds, type, title });
}

export async function listContacts(userId: string, role: Role) {
  const candidateIds = new Set<string>();
  const addIds = (ids: Array<Types.ObjectId | undefined>) => {
    for (const id of ids) {
      if (id && String(id) !== userId) candidateIds.add(String(id));
    }
  };

  if (role === "admin") {
    const activeUsers = await User.find({ status: "active", _id: { $ne: userId } })
      .select("_id")
      .lean();
    addIds(activeUsers.map((user) => user._id));
  } else if (role === "student") {
    const [allocations, applications] = await Promise.all([
      Allocation.find({ studentId: userId, status: "active" }).select("mentorId companyId").lean(),
      Application.find({ studentId: userId }).select("internshipId").lean(),
    ]);
    addIds(allocations.map((allocation) => allocation.mentorId));
    const internships = await Internship.find({
      _id: { $in: applications.map((application) => application.internshipId) },
    }).select("companyId").lean();
    const companyIds = [
      ...new Set([
        ...allocations.map((allocation) => String(allocation.companyId)),
        ...internships.map((internship) => String(internship.companyId)),
      ]),
    ];
    const companies = await CompanyProfile.find({ _id: { $in: companyIds } })
      .select("userId")
      .lean();
    addIds(companies.map((company) => company.userId));
  } else if (role === "mentor") {
    const allocations = await Allocation.find({ mentorId: userId, status: "active" })
      .select("studentId companyId")
      .lean();
    addIds(allocations.map((allocation) => allocation.studentId));
    const companies = await CompanyProfile.find({
      _id: { $in: allocations.map((allocation) => allocation.companyId) },
    }).select("userId").lean();
    addIds(companies.map((company) => company.userId));
  } else {
    const company = await CompanyProfile.findOne({ userId }).select("_id").lean();
    if (company) {
      const [internships, allocations] = await Promise.all([
        Internship.find({ companyId: company._id }).select("_id").lean(),
        Allocation.find({ companyId: company._id, status: "active" })
          .select("studentId mentorId")
          .lean(),
      ]);
      const applications = await Application.find({
        internshipId: { $in: internships.map((internship) => internship._id) },
      }).select("studentId").lean();
      addIds([
        ...allocations.map((allocation) => allocation.studentId),
        ...applications.map((application) => application.studentId),
        ...allocations.map((allocation) => allocation.mentorId),
      ]);
    }
  }

  if (role !== "admin") {
    const admins = await User.find({
      status: "active",
      $or: [{ role: "admin" }, { roles: "admin" }],
    }).select("_id").lean();
    addIds(admins.map((admin) => admin._id));
  }

  const users = await User.find({
    _id: { $in: [...candidateIds] },
    status: "active",
  }).select("_id name role roles").sort({ name: 1 }).lean();
  return users.map((user) => ({
    _id: String(user._id),
    name: user.name,
    role: approvedRolesFor(user)[0] ?? user.role,
  }));
}

export async function listForUser(userId: string) {
  return Conversation.find({ participants: userId })
    .select("participants type title lastMessageAt")
    .populate("participants", "name role roles")
    .sort({ lastMessageAt: -1 })
    .lean();
}

export async function listMessages(conversationId: string, userId: string) {
  const conversation = await ensureParticipants(conversationId, userId);
  return conversation.messages.slice(-100);
}

export async function appendMessage(conversationId: string, senderId: string, content: string) {
  const conversation = await ensureParticipants(conversationId, senderId, true);
  const message = {
    senderId: new Types.ObjectId(senderId),
    content: content.trim(),
    readBy: [new Types.ObjectId(senderId)],
    createdAt: new Date(),
  };
  if (!message.content) throw new AppError(422, "Message cannot be empty");
  conversation.messages.push(message);
  const pruned = conversation.messages.length > 500
    ? conversation.messages.splice(0, conversation.messages.length - 500)
    : [];
  conversation.lastMessageAt = message.createdAt;
  await conversation.save();
  await deletePrunedAttachments(pruned);
  return conversation.messages[conversation.messages.length - 1];
}

export async function appendAttachmentMessage(
  conversationId: string,
  senderId: string,
  content: string,
  file: Express.Multer.File | undefined,
) {
  const conversation = await ensureParticipants(conversationId, senderId, true);
  if (!file) throw new AppError(422, "Choose a PDF or DOCX file to attach");
  if (file.size < 1 || file.size > MAX_PRIVATE_FILE_BYTES) {
    throw new AppError(413, "Chat files must be 10 MB or smaller");
  }
  assertPdfOrDocx(file);

  const attachmentId = new Types.ObjectId();
  const stored = await uploadPrivateAsset(
    file.buffer,
    String(attachmentId),
    `lumora/chat/${conversationId}`,
  );
  const createdAt = new Date();
  conversation.messages.push({
    senderId: new Types.ObjectId(senderId),
    content: content.trim(),
    readBy: [new Types.ObjectId(senderId)],
    createdAt,
    attachments: [{
      _id: attachmentId,
      originalName: sanitizeFileName(file.originalname),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storagePublicId: stored.publicId,
    }],
  });
  const pruned = conversation.messages.length > 500
    ? conversation.messages.splice(0, conversation.messages.length - 500)
    : [];
  conversation.lastMessageAt = createdAt;
  try {
    await conversation.save();
  } catch (error) {
    try {
      await deletePrivateAsset(stored.publicId);
    } catch (cleanupError) {
      console.error("Could not remove orphaned chat attachment", cleanupError);
    }
    throw error;
  }
  await deletePrunedAttachments(pruned);
  return conversation.messages[conversation.messages.length - 1];
}

export async function getAttachmentDownloadUrl(
  conversationId: string,
  messageId: string,
  attachmentId: string,
  userId: string,
) {
  const conversation = await ensureParticipants(conversationId, userId, true);
  const message = conversation.messages.id(messageId);
  const attachment = message?.attachments.id(attachmentId);
  if (!attachment) throw new AppError(404, "Chat attachment not found");
  return {
    url: privateDownloadUrl(attachment.storagePublicId, attachment.originalName),
    expiresInSeconds: 600,
  };
}

export async function markMessageRead(conversationId: string, messageId: string, userId: string) {
  const conversation = await ensureParticipants(conversationId, userId);
  const message = conversation.messages.id(messageId);
  if (!message) throw new AppError(404, "Message not found");
  if (!message.readBy.some((reader) => String(reader) === userId)) {
    message.readBy.push(new Types.ObjectId(userId));
    await conversation.save();
  }
  return message;
}
