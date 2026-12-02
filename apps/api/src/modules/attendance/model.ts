import { model, Schema, type Document, type Types } from "mongoose";

export interface AttendanceDocument extends Document {
  allocationId: Types.ObjectId;
  studentId: Types.ObjectId;
  date: Date;
  checkIn?: Date;
  checkOut?: Date;
  hoursWorked: number;
  status: "present" | "absent" | "leave" | "half-day";
}

const attendanceSchema = new Schema<AttendanceDocument>(
  {
    allocationId: { type: Schema.Types.ObjectId, ref: "Allocation", required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    date: { type: Date, required: true },
    checkIn: Date,
    checkOut: Date,
    hoursWorked: { type: Number, default: 0 },
    status: { type: String, enum: ["present", "absent", "leave", "half-day"], default: "present" },
  },
  { timestamps: true },
);

attendanceSchema.index({ allocationId: 1, date: 1 }, { unique: true });
export const Attendance = model<AttendanceDocument>("Attendance", attendanceSchema);
