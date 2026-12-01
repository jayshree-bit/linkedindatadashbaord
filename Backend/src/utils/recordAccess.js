import mongoose from "mongoose";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const isManagerOrAdmin = (user) =>
  ["admin", "manager"].includes(String(user?.role?.name || "").toLowerCase());

export const restrictToUploader = (filter, user) => {
  if (isManagerOrAdmin(user)) return filter;

  const clauses = [];
  const userId = String(user?._id || user?.id || "");
  if (mongoose.isValidObjectId(userId)) {
    clauses.push({ uploadedBy: new mongoose.Types.ObjectId(userId) });
  }

  const names = [...new Set(
    [user?.name, user?.fullName, user?.employeeName, user?.username, user?.email]
      .map((value) => String(value || "").trim())
      .filter(Boolean),
  )];
  if (names.length) {
    clauses.push({
      uploadedBy: null,
      uploadedByName: {
        $in: names.map((name) => new RegExp(`^${escapeRegex(name)}$`, "i")),
      },
    });
  }

  const ownerFilter = clauses.length ? { $or: clauses } : { _id: { $exists: false } };
  return Object.keys(filter || {}).length
    ? { $and: [filter, ownerFilter] }
    : ownerFilter;
};
