export const isAdjustmentCountApproved = (adjustment) =>
  !adjustment.status || adjustment.status === "approved";

export const getAppliedAdjustmentCount = (adjustment) =>
  isAdjustmentCountApproved(adjustment)
    ? Number(adjustment.adjustmentCount) || 0
    : 0;
