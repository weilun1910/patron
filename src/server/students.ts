/**
 * Student service functions the UI calls (server only). Implementations live in src/profile/service.ts
 * so scripts can use them without the "server-only" guard.
 */
import "server-only";

export {
  listStudents,
  getProfile,
  createStudent,
  addSource,
  setSourceReadAllowed,
  removeSource,
  updateSource,
  rereadSource,
  startProfileBuild,
  setNodeVisible,
  setNodePinned,
  updateNode,
  removeNode,
  updatePreferences,
  setPublished,
  setAutoApply,
  getAnonymizedPreview,
  startRecheck,
  listSuggestions,
  resolveSuggestion,
  getEvidenceDetail,
  getStrengtheningTips,
  getLatestProfileRun,
} from "../profile/service";
export { eventsSince } from "./events";
