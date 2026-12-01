// annotations.mjs: GitHub Actions workflow-command output for the floor guard (#530): the
// escaping a `::warning` annotation needs, and GitHub's cap of 10 annotations per step. Shared by
// the change report and the spent-rows report.

export const MAX_ANNOTATIONS = 10; // GitHub Actions: 10 warning annotations per step (REST docs, check runs)
export const escapeData = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
export const escapeProp = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
