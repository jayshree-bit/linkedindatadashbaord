import mongoose from "mongoose";

const productivityAttendanceRecordSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    status: {
      type: String,
      required: true,
      enum: [
        "Present",
        "Absent",
        "Week Off",
        "Leave",
        "Holiday",
        "Half Day",
        "Not Recorded",
      ],
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

productivityAttendanceRecordSchema.index(
  { employeeId: 1, date: 1 },
  { unique: true },
);

export default mongoose.model(
  "ProductivityAttendanceRecord",
  productivityAttendanceRecordSchema,
);
