/** Sign-in and the film both open Maya's demo. Each /sample account has a separate workspace. */
export const demoEntry = {
  walkthrough: "/demo",
  setup: "/demo/student?tab=setup",
  work: "/demo/student?tab=work",
  shortlist: "/demo/startup?tab=role",
  ocs: "/demo/ocs",
} as const;
