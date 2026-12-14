import { useParams } from "react-router-dom";
import QualityManagementWorkspace from "./QualityManagementWorkspace";

const QUALITY_TAB_IDS = new Set([
  "files",
  "newsletter",
  "assignments",
  "tasks",
  "issues",
  "feedback",
  "reports",
  "settings",
]);

export default function QualityManagementPage() {
  const { tab } = useParams();
  return (
    <QualityManagementWorkspace
      tab={QUALITY_TAB_IDS.has(tab) ? tab : "files"}
    />
  );
}
