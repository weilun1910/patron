/**
 * The actions client components call. Each one runs the server action of the same name and, if that
 * came back with a problem, throws it as an ordinary error so `useAct` can show its message.
 *
 * The extra step exists because a production build of Next.js replaces the message of an error thrown
 * on the server with a generic line. The server actions return the problem as a value instead.
 */
import { type Failed, isFailed } from "@/lib/action-result";
import * as server from "./server-actions";

function unwrap<A extends unknown[], T>(action: (...args: A) => Promise<T | Failed>) {
  return async (...args: A): Promise<T> => {
    const value = await action(...args);
    if (isFailed(value)) throw new Error(value.failed);
    return value;
  };
}

export const createStudentAction = unwrap(server.createStudentAction);
export const updateStudentAction = unwrap(server.updateStudentAction);
export const setStudentPhotoAction = unwrap(server.setStudentPhotoAction);
export const removeStudentPhotoAction = unwrap(server.removeStudentPhotoAction);
export const deleteStudentAction = unwrap(server.deleteStudentAction);
export const addSourceAction = unwrap(server.addSourceAction);
export const setSourceReadAllowedAction = unwrap(server.setSourceReadAllowedAction);
export const removeSourceAction = unwrap(server.removeSourceAction);
export const updateSourceAction = unwrap(server.updateSourceAction);
export const rereadSourceAction = unwrap(server.rereadSourceAction);
export const startProfileBuildAction = unwrap(server.startProfileBuildAction);
export const privateRepoStatusAction = unwrap(server.privateRepoStatusAction);
export const listPrivateReposAction = unwrap(server.listPrivateReposAction);
export const addPrivateRepoAction = unwrap(server.addPrivateRepoAction);
export const previewPrivateRepoFilesAction = unwrap(server.previewPrivateRepoFilesAction);
export const checkPrivateSourceAction = unwrap(server.checkPrivateSourceAction);
export const getPrivateFindingsAction = unwrap(server.getPrivateFindingsAction);
export const keepPrivateFindingsAction = unwrap(server.keepPrivateFindingsAction);
export const setEvidenceReviewAction = unwrap(server.setEvidenceReviewAction);
export const disconnectGithubAction = unwrap(server.disconnectGithubAction);
export const startRecheckAction = unwrap(server.startRecheckAction);
export const setNodeVisibleAction = unwrap(server.setNodeVisibleAction);
export const setNodePinnedAction = unwrap(server.setNodePinnedAction);
export const conversationGuideAction = unwrap(server.conversationGuideAction);
export const updateNodeAction = unwrap(server.updateNodeAction);
export const removeNodeAction = unwrap(server.removeNodeAction);
export const updatePreferencesAction = unwrap(server.updatePreferencesAction);
export const setPublishedAction = unwrap(server.setPublishedAction);
export const setAutoApplyAction = unwrap(server.setAutoApplyAction);
export const resolveSuggestionAction = unwrap(server.resolveSuggestionAction);
export const getEvidenceDetailAction = unwrap(server.getEvidenceDetailAction);
export const respondToIntroAction = unwrap(server.respondToIntroAction);
export const simulateSampleIntroAction = unwrap(server.simulateSampleIntroAction);
export const withdrawFromStartupAction = unwrap(server.withdrawFromStartupAction);
export const submitCheckInAction = unwrap(server.submitCheckInAction);
export const createStartupAction = unwrap(server.createStartupAction);
export const verifyStartupAction = unwrap(server.verifyStartupAction);
export const updateStartupAction = unwrap(server.updateStartupAction);
export const updateWorkStyleAction = unwrap(server.updateWorkStyleAction);
export const draftRoleAction = unwrap(server.draftRoleAction);
export const updateRoleAction = unwrap(server.updateRoleAction);
export const closeRoleAction = unwrap(server.closeRoleAction);
export const reopenRoleAction = unwrap(server.reopenRoleAction);
export const findPeopleAction = unwrap(server.findPeopleAction);
export const relaxRequirementAction = unwrap(server.relaxRequirementAction);
export const submitFeedbackAction = unwrap(server.submitFeedbackAction);
export const requestIntroAction = unwrap(server.requestIntroAction);
export const recordOutcomeAction = unwrap(server.recordOutcomeAction);
export const undoOutcomeAction = unwrap(server.undoOutcomeAction);
export const endIntroAction = unwrap(server.endIntroAction);
export const undoEndingAction = unwrap(server.undoEndingAction);
export const saveHireReasonAction = unwrap(server.saveHireReasonAction);
export const learnFromReasonAction = unwrap(server.learnFromReasonAction);
export const editNoteAction = unwrap(server.editNoteAction);
export const setNoteOnAction = unwrap(server.setNoteOnAction);
export const deleteNoteAction = unwrap(server.deleteNoteAction);
export const applySuggestionAction = unwrap(server.applySuggestionAction);
export const dismissSuggestionAction = unwrap(server.dismissSuggestionAction);
export const claimOwnershipAction = unwrap(server.claimOwnershipAction);
export const getOwnerLinkAction = unwrap(server.getOwnerLinkAction);
export const startOverAction = unwrap(server.startOverAction);
