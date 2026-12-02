import { documentTypes, type DocumentType, type Role } from "@lumora/shared-types";
import { model, Schema, type Document as MongooseDocument, type Types } from "mongoose";

export interface StoredDocument extends MongooseDocument {
  ownerId: Types.ObjectId;
  ownerRole: Role;
  type: DocumentType;
  publicId: string;
  url: string;
  mimeType: string;
  originalName: string;
  sizeBytes: number;
  createdAt: Date;
  updatedAt: Date;
  relatedEntity?: { internshipId?: Types.ObjectId; allocationId?: Types.ObjectId };
}

const documentSchema = new Schema<StoredDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    ownerRole: { type: String, enum: ["student", "company", "mentor", "admin"], required: true },
    type: { type: String, enum: documentTypes, required: true, index: true },
    publicId: { type: String, required: true, unique: true },
    url: { type: String, required: true, select: false },
    mimeType: { type: String, required: true },
    originalName: { type: String, required: true, maxlength: 255 },
    sizeBytes: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
    relatedEntity: {
      internshipId: { type: Schema.Types.ObjectId, ref: "Internship" },
      allocationId: { type: Schema.Types.ObjectId, ref: "Allocation" },
    },
  },
  { timestamps: true },
);

documentSchema.index({ ownerId: 1, type: 1, createdAt: -1 });
export const Document = model<StoredDocument>("Document", documentSchema);
