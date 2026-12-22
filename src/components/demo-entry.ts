/** Sign-in and the film both open Maya's demo. Each /sample account has a separate workspace. */
export const demoEntry = {
  walkthrough: "/demo",
  studentSetup: "/demo/student?tab=setup",
  work: "/demo/student?tab=work",
  startupSetup: "/demo/startup?tab=setup",
  shortlist: "/demo/startup?tab=role",
  ocs: "/demo/ocs",
} as const;
