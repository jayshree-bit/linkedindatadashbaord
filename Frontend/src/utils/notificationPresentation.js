import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Database,
  Users,
  XCircle,
} from "lucide-react";

const presentations = {
  prospect: {
    title: "Prospect import",
    Icon: Users,
    countLabel: "Records imported",
  },
  company: {
    title: "Company import",
    Icon: Building2,
    countLabel: "Companies imported",
  },
  cdqa: {
    title: "CDQA upload",
    Icon: Database,
    countLabel: "Records uploaded",
    dataUpload: true,
  },
  cd: {
    title: "CD upload",
    Icon: Database,
    countLabel: "Records uploaded",
    dataUpload: true,
  },
  abm: {
    title: "ABM upload",
    Icon: Database,
    countLabel: "Records uploaded",
    dataUpload: true,
  },
  "adjustment-request": {
    title: "Adjustment count request",
    Icon: ClipboardList,
    countLabel: "Adjustment count",
    adjustment: true,
  },
  "adjustment-approved": {
    title: "Adjustment request approved",
    Icon: CheckCircle2,
    countLabel: "Approved count",
    adjustment: true,
  },
  "adjustment-rejected": {
    title: "Adjustment request rejected",
    Icon: XCircle,
    countLabel: "Requested count",
    adjustment: true,
  },
};

export const getNotificationPresentation = (type) =>
  presentations[type] || {
    title: "Data import",
    Icon: Database,
    countLabel: "Records imported",
  };

export const isDataUploadNotification = (notification) =>
  Boolean(getNotificationPresentation(notification?.type).dataUpload);

export const isAdjustmentNotification = (notification) =>
  Boolean(getNotificationPresentation(notification?.type).adjustment);
