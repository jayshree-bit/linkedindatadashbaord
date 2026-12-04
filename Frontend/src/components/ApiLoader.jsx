import { useSyncExternalStore } from "react";
import {
  isApiLoading,
  subscribeToApiLoading,
} from "../services/apiLoading";

export default function ApiLoader() {
  const isLoading = useSyncExternalStore(
    subscribeToApiLoading,
    isApiLoading,
    () => false,
  );

  if (!isLoading) return null;

  return (
    <div className="api-loader-overlay" role="status" aria-label="Loading">
      <span className="api-loader-spinner" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
