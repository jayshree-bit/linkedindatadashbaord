import ImportNotification from "../models/ImportNotification.js";

export const emitAdjustmentNotification = async (
  io,
  { recipientId, type, employeeName, month, year, adjustmentCount, remark, managerName },
) => {
  const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleString(
    "en",
    { month: "long", timeZone: "UTC" },
  );
  const period = `${monthName} ${year}`;
  const messages = {
    "adjustment-request": `${employeeName} requested ${adjustmentCount} adjustment count${adjustmentCount === 1 ? "" : "s"} for ${period}. Remark: ${remark}`,
    "adjustment-approved": `Your adjustment request for ${period} was approved by ${managerName}. Approved count: ${adjustmentCount}.`,
    "adjustment-rejected": `Your adjustment request for ${period} was rejected by ${managerName}. The adjustment count was not added.`,
  };
  const notification = await ImportNotification.create({
    recipientId,
    type,
    uploaderName: employeeName,
    totalImported: adjustmentCount,
    status:
      type === "adjustment-approved"
        ? "success"
        : type === "adjustment-rejected"
          ? "failed"
          : "info",
    message: messages[type],
  });
  const payload = {
    ...notification.toObject(),
    id: notification._id.toString(),
  };
  if (io) {
    io.to(`user:${recipientId}`).emit("import:notification", payload);
  }
  return payload;
};
