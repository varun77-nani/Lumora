import { Types } from "mongoose";
import { Allocation } from "../allocations/model.js";
import { Application } from "../applications/model.js";
import { CompanyProfile } from "../companies/model.js";
import { Internship } from "../internships/model.js";
import { User } from "../users/model.js";
import { approvedRolesFor } from "../users/roles.js";
import { Conversation } from "./model.js";
import { AppError } from "../../utils/AppError.js";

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

async function ensureParticipants(conversationId: string, userId: string) {
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new AppError(404, "Conversation not found");
  if (!conversation.participants.some((participant) => String(participant) === userId)) {
    throw new AppError(403, "You are not a participant in this conversation");
  }
  return conversation;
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
  const conversation = await ensureParticipants(conversationId, senderId);
  const message = {
    senderId: new Types.ObjectId(senderId),
    content: content.trim(),
    readBy: [new Types.ObjectId(senderId)],
    createdAt: new Date(),
  };
  if (!message.content) throw new AppError(422, "Message cannot be empty");
  conversation.messages.push(message);
  if (conversation.messages.length > 500) {
    conversation.messages.splice(0, conversation.messages.length - 500);
  }
  conversation.lastMessageAt = message.createdAt;
  await conversation.save();
  return conversation.messages[conversation.messages.length - 1];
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
