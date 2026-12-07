/**
 * CI detection, ported from ci-info v4.4.0 (https://github.com/watson/ci-info).
 * Only `id` and `isCI` are kept; PR detection and vendor names are dropped.
 *
 * MIT License, Copyright (c) 2016 Thomas Watson Steen
 */

type Env = Record<string, string | undefined>;

// A single variable that must be set, all key/value pairs that must match,
// any one of several variables, or a variable that must contain a substring.
type EnvCheck =
  string | { any: string[] } | { env: string; includes: string } | Record<string, string>;

const VENDORS: ReadonlyArray<readonly [id: string, check: EnvCheck | EnvCheck[]]> = [
  ["AGOLA", "AGOLA_GIT_REF"],
  ["ALPIC", "ALPIC_HOST"],
  ["APPCIRCLE", "AC_APPCIRCLE"],
  ["APPVEYOR", "APPVEYOR"],
  ["CODEBUILD", "CODEBUILD_BUILD_ARN"],
  ["AZURE_PIPELINES", "TF_BUILD"],
  ["BAMBOO", "bamboo_planKey"],
  ["BITBUCKET", "BITBUCKET_COMMIT"],
  ["BITRISE", "BITRISE_IO"],
  ["BUDDY", "BUDDY_WORKSPACE_ID"],
  ["BUILDKITE", "BUILDKITE"],
  ["CIRCLE", "CIRCLECI"],
  ["CIRRUS", "CIRRUS_CI"],
  ["CLOUDFLARE_PAGES", "CF_PAGES"],
  ["CLOUDFLARE_WORKERS", "WORKERS_CI"],
  ["CODEFRESH", "CF_BUILD_ID"],
  ["CODEMAGIC", "CM_BUILD_ID"],
  ["CODESHIP", { CI_NAME: "codeship" }],
  ["DRONE", "DRONE"],
  ["DSARI", "DSARI"],
  ["EARTHLY", "EARTHLY_CI"],
  ["EAS", "EAS_BUILD"],
  ["GERRIT", "GERRIT_PROJECT"],
  ["GITEA_ACTIONS", "GITEA_ACTIONS"],
  ["GITHUB_ACTIONS", "GITHUB_ACTIONS"],
  ["GITLAB", "GITLAB_CI"],
  ["GOCD", "GO_PIPELINE_LABEL"],
  ["GOOGLE_CLOUD_BUILD", "BUILDER_OUTPUT"],
  ["HARNESS", "HARNESS_BUILD_ID"],
  ["HEROKU", { env: "NODE", includes: "/app/.heroku/node/bin/node" }],
  ["HUDSON", "HUDSON_URL"],
  ["JENKINS", ["JENKINS_URL", "BUILD_ID"]],
  ["LAYERCI", "LAYERCI"],
  ["MAGNUM", "MAGNUM"],
  ["NETLIFY", "NETLIFY"],
  ["NEVERCODE", "NEVERCODE"],
  ["PROW", "PROW_JOB_ID"],
  ["RELEASEHUB", "RELEASE_BUILD_ID"],
  ["RENDER", "RENDER"],
  ["SAIL", "SAILCI"],
  ["SCREWDRIVER", "SCREWDRIVER"],
  ["SEMAPHORE", "SEMAPHORE"],
  ["SOURCEHUT", { CI_NAME: "sourcehut" }],
  ["STRIDER", "STRIDER"],
  ["TASKCLUSTER", ["TASK_ID", "RUN_ID"]],
  ["TEAMCITY", "TEAMCITY_VERSION"],
  ["TRAVIS", "TRAVIS"],
  ["VELA", "VELA"],
  ["VERCEL", { any: ["NOW_BUILDER", "VERCEL"] }],
  ["APPCENTER", "APPCENTER_BUILD_ID"],
  ["WOODPECKER", { CI: "woodpecker" }],
  ["XCODE_CLOUD", "CI_XCODE_PROJECT"],
  ["XCODE_SERVER", "XCS"],
];

// Generic variables that mark a CI run even when the vendor is unknown.
const GENERIC_CI_VARS = [
  "BUILD_ID",
  "BUILD_NUMBER",
  "CI",
  "CI_APP_ID",
  "CI_BUILD_ID",
  "CI_BUILD_NUMBER",
  "CI_NAME",
  "CONTINUOUS_INTEGRATION",
  "RUN_ID",
];

function checkEnv(env: Env, check: EnvCheck): boolean {
  if (typeof check === "string") return !!env[check];
  if ("includes" in check && typeof check.env === "string") {
    return !!env[check.env]?.includes(check.includes);
  }
  if ("any" in check && Array.isArray(check.any)) return check.any.some((key) => !!env[key]);
  return Object.entries(check as Record<string, string>).every(
    ([key, value]) => env[key] === value,
  );
}

export function detectCI(env: Env): { id: string | null; isCI: boolean } {
  // CI=false turns off all detection.
  if (env["CI"] === "false") return { id: null, isCI: false };

  // Like ci-info, the last matching vendor wins.
  let id: string | null = null;
  for (const [vendorId, check] of VENDORS) {
    const checks = Array.isArray(check) ? check : [check];
    if (checks.every((c) => checkEnv(env, c))) id = vendorId;
  }

  return { id, isCI: id !== null || GENERIC_CI_VARS.some((key) => !!env[key]) };
}
