import { Building2, Database, Users } from "lucide-react";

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
};

export const getNotificationPresentation = (type) =>
  presentations[type] || {
    title: "Data import",
    Icon: Database,
    countLabel: "Records imported",
  };

export const isDataUploadNotification = (notification) =>
  Boolean(getNotificationPresentation(notification?.type).dataUpload);
